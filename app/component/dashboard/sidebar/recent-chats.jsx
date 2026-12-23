"use client"

import { ChatItem } from "./chat-item"
import { useChatStore } from "@/store/chat-store"
import { useShallow } from "zustand/react/shallow"
import { useEffect, useState, useMemo } from "react"
import { supabase } from "@/app/lib/supabase/client"

export function RecentChats({ collapsed }) {
  const activeChat = useChatStore((s) => s.activeChat)
  const setActiveChat = useChatStore((s) => s.setActiveChat)
  const mergeChats = useChatStore((s) => s.mergeChats)
  const setQuery = useChatStore((s) => s.setQuery)
  const searchQuery = useChatStore((s) => s.searchQuery)

  // Select parallel primitive arrays so streaming tokens never re-render the sidebar
  const sessionIds = useChatStore(
    useShallow((s) => s.chats.map((c) => c.sessionId))
  )
  const titles = useChatStore(useShallow((s) => s.chats.map((c) => c.title)))
  const persistedFlags = useChatStore(
    useShallow((s) => s.chats.map((c) => Boolean(c.persisted)))
  )

  const [fetchError, setFetchError] = useState("")

  const chats = useMemo(
    () =>
      sessionIds.map((sessionId, idx) => ({
        sessionId,
        title: titles[idx],
        persisted: persistedFlags[idx],
      })),
    [sessionIds, titles, persistedFlags]
  )

  function handleClick(id) {
    setQuery("")
    setActiveChat(id)
  }

  const filteredChats = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase()
    if (!trimmed) return chats
    return chats.filter((chat) =>
      chat.title?.toLowerCase().includes(trimmed)
    )
  }, [chats, searchQuery])

  useEffect(() => {
    let cancelled = false

    async function loadChats() {
      try {
        const { data, error } = await supabase
          .from("chat_sessions")
          .select("id,title,created_at,persisted")
          .order("created_at", { ascending: false })
          .range(0, 49)

        if (cancelled) return

        if (error) {
          setFetchError("Unable to load recent chats.")
          return
        }

        if (!data) return

        setFetchError("")
        const formattedChats = data.map((chat) => ({
          sessionId: chat.id,
          title: chat.title,
          messages: [],
          persisted: Boolean(chat.persisted),
        }))
        mergeChats(formattedChats)
      } catch {
        if (!cancelled) {
          setFetchError("Unable to load recent chats.")
        }
      }
    }

    loadChats()

    return () => {
      cancelled = true
    }
  }, [mergeChats])

  if (collapsed) return null

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-muted-foreground">
        Recent Chats
      </h3>

      {fetchError && (
        <p className="px-2 text-xs text-destructive" role="alert">
          {fetchError}
        </p>
      )}

      <div className="space-y-1">
        {filteredChats.map((chat) => (
          <ChatItem
            key={chat.sessionId}
            title={chat.title}
            onClick={() => handleClick(chat.sessionId)}
            active={activeChat === chat.sessionId}
            sessionId={chat.sessionId}
          />
        ))}
      </div>
    </div>
  )
}