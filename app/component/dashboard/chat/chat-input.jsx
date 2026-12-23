"use client"

import { useRef, useState, useEffect, useCallback } from 'react'
import { ArrowUp, FileText, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useChatStore } from '@/store/chat-store'
import { UploadDropdown } from './input/option-drawer'
import FilePill from './input/file-pill'
import toLLMMessages from '@/app/lib/chat/serializer'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { supabase } from "@/app/lib/supabase/client"
import { Kbd, KbdGroup } from "@/components/ui/kbd"

function safeDecodeTitle(raw) {
    try {
        return decodeURIComponent(raw)
    } catch {
        return raw
    }
}

export function ChatInput() {
    const [uploadingFile, setUploadingFile] = useState(false)
    const [isReady, setIsReady] = useState(false)
    const [selectedFile, setSelectedFile] = useState(null)
    const [filename, setFilename] = useState("")
    const [uploadedMeta, setUploadedMeta] = useState(null)
    const [uploadError, setUploadError] = useState("")
    const [sessionFilesByChat, setSessionFilesByChat] = useState({})

    const fileRef = useRef(null)
    const streamControllersRef = useRef(new Map())
    const uploadControllerRef = useRef(null)
    const pendingTokensRef = useRef(new Map())
    const rafIdRef = useRef(new Map())

    // Zustand State Store (no subscription to full `chats` array)
    const activeChat = useChatStore((state) => state.activeChat)
    const query = useChatStore((state) => state.query)
    const setQuery = useChatStore((state) => state.setQuery)
    const isStreaming = useChatStore((state) =>
        state.activeChat ? Boolean(state.isStreamingByChat[state.activeChat]) : false
    )
    const createNewChat = useChatStore((state) => state.createNewChat)
    const addMessage = useChatStore((state) => state.addMessage)
    const appendToLastMessage = useChatStore((state) => state.appendToLastMessage)
    const updateLastMessage = useChatStore((state) => state.updateLastMessage)
    const updateChatTitle = useChatStore((state) => state.updateChatTitle)
    const updateChatPersisted = useChatStore((state) => state.updateChatPersisted)
    const updateAgentStates = useChatStore((state) => state.updateAgentStates)
    const clearAgentStates = useChatStore((state) => state.clearAgentStates)
    const setStreaming = useChatStore((state) => state.setStreaming)

    const sessionFiles = activeChat ? (sessionFilesByChat[activeChat] ?? []) : []

    const flushTokens = useCallback(
        (sessionId) => {
            const rafId = rafIdRef.current.get(sessionId)
            if (rafId != null) {
                cancelAnimationFrame(rafId)
                rafIdRef.current.delete(sessionId)
            }

            const pending = pendingTokensRef.current.get(sessionId)
            if (pending) {
                pendingTokensRef.current.delete(sessionId)
                appendToLastMessage(pending, sessionId)
            }
        },
        [appendToLastMessage]
    )

    const scheduleTokenFlush = useCallback(
        (sessionId, delta) => {
            if (!delta) return
            const prev = pendingTokensRef.current.get(sessionId) ?? ""
            pendingTokensRef.current.set(sessionId, prev + delta)

            if (!rafIdRef.current.has(sessionId)) {
                const id = requestAnimationFrame(() => flushTokens(sessionId))
                rafIdRef.current.set(sessionId, id)
            }
        },
        [flushTokens]
    )

    useEffect(() => {
        const controllers = streamControllersRef.current
        const rafIds = rafIdRef.current
        const pendingTokens = pendingTokensRef.current

        return () => {
            uploadControllerRef.current?.abort()
            uploadControllerRef.current = null

            controllers.forEach((controller) => controller.abort())
            controllers.clear()

            rafIds.forEach((id) => cancelAnimationFrame(id))
            rafIds.clear()
            pendingTokens.clear()
        }
    }, [])

    useEffect(() => {
        if (!activeChat) return

        let cancelled = false

        async function fetchSessionFiles() {
            try {
                const { data, error } = await supabase
                    .from('session_files')
                    .select(`
                        file_id,
                        files:file_id (
                            id,
                            file_name
                        )
                    `)
                    .eq('session_id', activeChat)

                if (cancelled || error) return

                const fetchedFiles = data?.map((item) => item.files).filter(Boolean) || []
                setSessionFilesByChat((prev) => {
                    const existing = prev[activeChat] ?? []
                    const merged = new Map(fetchedFiles.map((f) => [f.id, f]))
                    for (const file of existing) {
                        if (!merged.has(file.id)) merged.set(file.id, file)
                    }
                    return {
                        ...prev,
                        [activeChat]: Array.from(merged.values()),
                    }
                })
            } catch {
                // Keep UI functional if session file lookup fails
            }
        }

        fetchSessionFiles()

        return () => {
            cancelled = true
        }
    }, [activeChat])

    function handleKeyDown(e) {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault()
            if (uploadingFile || isStreaming) return
            handleSubmit()
        }
    }

    async function handleFileChange(e) {
        const file = e.target.files?.[0]
        if (!file) return

        uploadControllerRef.current?.abort()
        const controller = new AbortController()
        uploadControllerRef.current = controller

        let targetSessionId = useChatStore.getState().activeChat
        if (!targetSessionId) {
            targetSessionId = crypto.randomUUID()
            createNewChat(targetSessionId, "Untitled Document")
        }

        setFilename(file.name)
        setSelectedFile(file)
        setUploadedMeta(null)
        setIsReady(false)
        setUploadError("")
        setUploadingFile(true)

        const formData = new FormData()
        formData.append("sessionId", targetSessionId)
        formData.append("file", file)

        try {
            const response = await fetch("/api/files", {
                method: "POST",
                body: formData,
                signal: controller.signal,
            })

            let data = null
            try {
                data = await response.json()
            } catch {
                data = null
            }

            if (!response.ok || data?.status !== true) {
                const message =
                    data?.message || "Failed to upload PDF. Please try again."
                setIsReady(false)
                setUploadError(message)
                return
            }

            setIsReady(true)
            setUploadError("")

            const uploadedFile = {
                id: data?.file?.id ?? data?.fileId ?? data?.id ?? crypto.randomUUID(),
                file_name: data?.file?.file_name ?? data?.fileName ?? file.name,
                size: file.size,
            }
            setUploadedMeta(uploadedFile)

            setSessionFilesByChat((prev) => {
                const existing = prev[targetSessionId] ?? []
                if (existing.some((f) => f.id === uploadedFile.id)) return prev
                return {
                    ...prev,
                    [targetSessionId]: [...existing, uploadedFile],
                }
            })
        } catch (err) {
            if (err?.name === "AbortError") return
            setIsReady(false)
            setUploadError("Network error while uploading PDF. Please try again.")
        } finally {
            if (uploadControllerRef.current === controller) {
                uploadControllerRef.current = null
                setUploadingFile(false)
            }
        }
    }

    function handleRemoveFile() {
        uploadControllerRef.current?.abort()
        uploadControllerRef.current = null
        setIsReady(false)
        setUploadingFile(false)
        setSelectedFile(null)
        setFilename("")
        setUploadedMeta(null)
        setUploadError("")
        if (fileRef.current) fileRef.current.value = ""
    }

    function handleStop() {
        const targetSessionId = useChatStore.getState().activeChat
        if (!targetSessionId) return

        const controller = streamControllersRef.current.get(targetSessionId)
        if (controller) {
            controller.abort()
            streamControllersRef.current.delete(targetSessionId)
        }
        flushTokens(targetSessionId)
        clearAgentStates(targetSessionId)
        setStreaming(targetSessionId, false)
    }

    function reportStreamError(targetSessionId, message) {
        const state = useChatStore.getState()
        const chat = state.chats.find((c) => c.sessionId === targetSessionId)
        const lastMsg = chat?.messages?.[chat.messages.length - 1]
        const existingContent = lastMsg?.content?.trim() ?? ""

        if (!existingContent) {
            updateLastMessage({ content: message }, targetSessionId)
        } else {
            appendToLastMessage(`\n\n> Error: ${message}`, targetSessionId)
        }
    }

    async function getResponse(currentMessages, targetSessionId, attachedFileNames = []) {
        if (streamControllersRef.current.has(targetSessionId)) return

        const controller = new AbortController()
        streamControllersRef.current.set(targetSessionId, controller)

        setSelectedFile(null)
        setFilename("")
        setUploadedMeta(null)
        setIsReady(false)
        setUploadError("")
        if (fileRef.current) fileRef.current.value = ""

        setStreaming(targetSessionId, true)
        updateAgentStates({ agentAction: "Thinking", actionProgress: null }, targetSessionId)
        addMessage("assistant", "", targetSessionId)

        try {
            const response = await fetch(`/api/chat/${targetSessionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    messages: currentMessages,
                    sessionId: targetSessionId,
                    ...(attachedFileNames.length > 0 ? { attachedFileNames } : {}),
                }),
                signal: controller.signal,
            })

            if (!response.ok) {
                let errMsg = "Failed to get a response. Please try again."
                try {
                    const errBody = await response.json()
                    if (errBody?.message) errMsg = errBody.message
                    else if (errBody?.error) errMsg = errBody.error
                } catch {
                    // Use default message
                }
                clearAgentStates(targetSessionId)
                reportStreamError(targetSessionId, errMsg)
                return
            }

            // Optional metadata headers
            const rawChatTitle = response.headers.get("x-chat-title")
            const persistedHeader = response.headers.get("x-chat-persisted")

            if (persistedHeader === "true") {
                updateChatPersisted(targetSessionId, true)
            }
            if (rawChatTitle) {
                updateChatTitle(targetSessionId, safeDecodeTitle(rawChatTitle))
            }

            const reader = response.body?.getReader()
            if (!reader) return

            const decoder = new TextDecoder()
            let buffer = ""

            const processLine = (rawLine) => {
                const trimmedLine = rawLine.trim()
                if (!trimmedLine.startsWith("data:")) return

                const jsonStr = trimmedLine.slice(5).trim()
                if (!jsonStr || jsonStr.toLowerCase() === "[done]") return

                let parsed
                try {
                    parsed = JSON.parse(jsonStr)
                } catch {
                    return
                }

                switch (parsed.type) {
                    case "token": {
                        if (parsed.content) {
                            const agentState =
                                useChatStore.getState().agentStatesByChat[targetSessionId]
                            if (agentState?.agentAction || agentState?.actionProgress) {
                                clearAgentStates(targetSessionId)
                            }
                            scheduleTokenFlush(targetSessionId, parsed.content)
                        }
                        break
                    }
                    case "chat_title": {
                        if (parsed.title) {
                            updateChatTitle(targetSessionId, parsed.title)
                        }
                        break
                    }
                    case "chat_persisted": {
                        updateChatPersisted(
                            parsed.sessionId || targetSessionId,
                            Boolean(parsed.persisted)
                        )
                        break
                    }
                    case "tool_start": {
                        flushTokens(targetSessionId)
                        updateAgentStates(
                            {
                                agentAction: parsed.toolName || "Working",
                                actionProgress: null,
                            },
                            targetSessionId
                        )
                        break
                    }
                    case "tool_progress": {
                        updateAgentStates(
                            { actionProgress: parsed.progress_status ?? null },
                            targetSessionId
                        )
                        break
                    }
                    case "tool_end": {
                        clearAgentStates(targetSessionId)
                        break
                    }
                    case "tool_result": {
                        flushTokens(targetSessionId)
                        if (
                            parsed.name === "create_pdf" &&
                            parsed.result?.pdfData
                        ) {
                            updateLastMessage(
                                { pdfData: parsed.result.pdfData },
                                targetSessionId
                            )
                        }
                        break
                    }
                    case "tool_error": {
                        flushTokens(targetSessionId)
                        clearAgentStates(targetSessionId)
                        const toolLabel = parsed.toolName || "tool"
                        const toolMsg = parsed.message || "Tool execution failed."
                        appendToLastMessage(
                            `\n\n> ${toolLabel} error: ${toolMsg}`,
                            targetSessionId
                        )
                        break
                    }
                    case "error": {
                        flushTokens(targetSessionId)
                        clearAgentStates(targetSessionId)
                        reportStreamError(
                            targetSessionId,
                            parsed.message || "Something went wrong."
                        )
                        break
                    }
                    case "done": {
                        flushTokens(targetSessionId)
                        clearAgentStates(targetSessionId)
                        break
                    }
                    default:
                        break
                }
            }

            while (true) {
                const { value, done } = await reader.read()
                if (done) break

                buffer += decoder.decode(value, { stream: true })
                const lines = buffer.split("\n")
                buffer = lines.pop() ?? ""

                for (const line of lines) {
                    processLine(line)
                }
            }

            buffer += decoder.decode()
            if (buffer.trim()) {
                processLine(buffer)
            }
        } catch (err) {
            if (err?.name !== "AbortError") {
                flushTokens(targetSessionId)
                clearAgentStates(targetSessionId)
                reportStreamError(
                    targetSessionId,
                    "Connection interrupted. Please try again."
                )
            }
        } finally {
            flushTokens(targetSessionId)
            if (streamControllersRef.current.get(targetSessionId) === controller) {
                streamControllersRef.current.delete(targetSessionId)
            }
            clearAgentStates(targetSessionId)
            setStreaming(targetSessionId, false)
        }
    }

    function handleSelectItem(type) {
        if (type === "pdf" && fileRef.current) {
            fileRef.current.click()
        }
    }

    async function handleSubmit() {
        if (uploadingFile || isStreaming) return
        const trimmed = query.trim()
        if (!trimmed) return

        const state = useChatStore.getState()
        let currentSessionId = state.activeChat

        if (!currentSessionId) {
            currentSessionId = crypto.randomUUID()
            createNewChat(currentSessionId, "Untitled Document")
        }

        const existingMessages =
            useChatStore
                .getState()
                .chats.find((c) => c.sessionId === currentSessionId)?.messages ?? []

        const userMessage = { role: "user", content: trimmed }
        const messageAttachments =
            uploadedMeta && isReady ? [uploadedMeta] : null
        addMessage(
            "user",
            trimmed,
            currentSessionId,
            messageAttachments ? { attachments: messageAttachments } : null
        )
        setQuery("")

        const cleanedMessages = toLLMMessages(existingMessages)
        const currentMessages = [...(cleanedMessages || []), userMessage]
        const attachedFileNames = messageAttachments
            ? messageAttachments.map((f) => f.file_name).filter(Boolean)
            : []
        await getResponse(currentMessages, currentSessionId, attachedFileNames)
    }

    return (
        <div className="mx-auto max-w-3xl w-full">
            <div className="rounded-2xl border bg-secondary shadow-sm">
                <div className="flex flex-col items-start gap-2 rounded-2xl bg-background pb-2 px-2">
                    {(selectedFile || uploadError) && (
                        <div className="flex flex-col gap-1 px-1 pt-1">
                            {selectedFile && (
                                <FilePill
                                    fileName={filename}
                                    fileSize={selectedFile?.size}
                                    onClick={handleRemoveFile}
                                    isReady={isReady}
                                    uploadingFile={uploadingFile}
                                    error={Boolean(uploadError)}
                                />
                            )}
                            {uploadError && (
                                <p className="px-2 text-xs text-destructive" role="alert">
                                    {uploadError}
                                </p>
                            )}
                        </div>
                    )}

                    <Textarea
                        aria-label="Chat message"
                        placeholder="Ask anything..."
                        onChange={(e) => setQuery(e.target.value)}
                        value={query}
                        onKeyDown={handleKeyDown}
                        className="min-h-10 max-h-40 pt-2 px-1 resize-none border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 w-full"
                    />

                    <div className="flex w-full justify-between items-center">
                        <div className="flex items-center gap-2">
                            <UploadDropdown onSelect={handleSelectItem} />
                            {sessionFiles.length > 0 && (
                                <Dialog>
                                    <DialogTrigger asChild>
                                        <Button variant="outline" size="sm" className="gap-1.5">
                                            <FileText className="size-3.5 text-red-500" />
                                            <span>Resources ({sessionFiles.length})</span>
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent>
                                        <DialogHeader>
                                            <DialogTitle>Your Uploaded Documents</DialogTitle>
                                            <DialogDescription>
                                                These documents were uploaded in this chat session.
                                            </DialogDescription>
                                        </DialogHeader>
                                        <div className="flex flex-wrap gap-2">
                                            {sessionFiles.map((file) => (
                                                <Button key={file.id} variant="secondary">
                                                    {file.file_name}
                                                </Button>
                                            ))}
                                        </div>
                                    </DialogContent>
                                </Dialog>
                            )}
                        </div>
                        <input
                            ref={fileRef}
                            type="file"
                            accept=".pdf"
                            className="hidden"
                            onChange={handleFileChange}
                        />
                        {isStreaming ? (
                            <Button
                                type="button"
                                size="icon"
                                variant="destructive"
                                aria-label="Stop generating"
                                className="size-10 rounded-full shrink-0"
                                onClick={handleStop}
                            >
                                <Square className="size-4 fill-current" />
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                disabled={uploadingFile || !query.trim()}
                                size="icon"
                                aria-label="Send message"
                                className="size-10 rounded-full shrink-0"
                                onClick={handleSubmit}
                            >
                                <ArrowUp className="size-5" />
                            </Button>
                        )}
                    </div>
                </div>
                <div className="mx-2 my-1 flex justify-center items-center text-sm">
                    <KbdGroup>
                        <Kbd className="bg-background">Shift</Kbd>
                        <span>+</span>
                        <Kbd className="bg-background">Enter</Kbd>
                        <span>to add new line</span>
                    </KbdGroup>
                </div>
            </div>
        </div>
    )
}