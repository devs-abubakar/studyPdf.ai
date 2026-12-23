import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { chunkDoc } from "@/app/lib/rag/chunking"
import { embedChunk } from "@/app/lib/ai/embeddings"
import { parsePdf } from "@/app/lib/pdf/pdf-parser"
import { createClient } from "@/app/lib/supabase/server"
import { storeFile } from "@/app/lib/pdf/file-storing"
import { UploadChatSessionDetails } from "@/app/lib/services/chat-session-service"
import { checkRateLimit } from "@/app/lib/utils/rate-limit"
import { invalidateSessionMeta } from "@/app/lib/utils/session-meta-cache"

const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024
const STORAGE_BUCKET = "studyPdfFiles"
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function cleanupStoredFile({ supabase, userId, fileId }) {
  const storagePath = `${userId}/${fileId}.pdf`

  await supabase.from("session_files").delete().eq("file_id", fileId)
  await supabase
    .from("files")
    .delete()
    .eq("id", fileId)
    .eq("user_id", userId)
  await supabase.storage.from(STORAGE_BUCKET).remove([storagePath])
}

export async function POST(req) {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { status: false, message: "Unauthorized" },
      { status: 401 }
    )
  }

  const userId = user.id

  const rateLimit = checkRateLimit({
    key: `upload:${userId}`,
    limit: 10,
    windowMs: 60_000,
  })

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { status: false, message: "Too many uploads. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.ceil(rateLimit.retryAfterMs / 1000)),
        },
      }
    )
  }

  let data
  try {
    data = await req.formData()
  } catch {
    return NextResponse.json(
      { status: false, message: "Invalid form data" },
      { status: 400 }
    )
  }

  const file = data.get("file")
  const sessionId = data.get("sessionId")

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { status: false, message: "A PDF file is required" },
      { status: 400 }
    )
  }

  if (file.size <= 0) {
    return NextResponse.json(
      { status: false, message: "Uploaded file is empty" },
      { status: 400 }
    )
  }

  if (file.size > MAX_PDF_SIZE_BYTES) {
    return NextResponse.json(
      { status: false, message: "File exceeds maximum size of 15 MB" },
      { status: 400 }
    )
  }

  const fileName = file.name.toLowerCase()
  const isPdfMime = file.type === "application/pdf"
  const isPdfExt = fileName.endsWith(".pdf")

  if (!isPdfMime && !isPdfExt) {
    return NextResponse.json(
      { status: false, message: "Only PDF files are supported" },
      { status: 400 }
    )
  }

  const headerBytes = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  if (Buffer.from(headerBytes).toString("ascii") !== "%PDF-") {
    return NextResponse.json(
      { status: false, message: "File is not a valid PDF" },
      { status: 400 }
    )
  }

  if (
    !sessionId ||
    typeof sessionId !== "string" ||
    !UUID_REGEX.test(sessionId)
  ) {
    return NextResponse.json(
      { status: false, message: "Valid sessionId is required" },
      { status: 400 }
    )
  }

  const { data: session, error: sessionError } = await supabase
    .from("chat_sessions")
    .select("id, user_id")
    .eq("id", sessionId)
    .maybeSingle()

  if (sessionError) {
    console.error("Failed to verify session ownership:", sessionError.message)
    return NextResponse.json(
      { status: false, message: "Failed to verify chat session" },
      { status: 500 }
    )
  }

  if (!session) {
    // Allow uploading a PDF before the first chat message is sent by creating the session row now.
    const created = await UploadChatSessionDetails({
      id: sessionId,
      userId,
      title: "New Chat",
      supabase,
      persisted: true,
    })

    if (!created?.success) {
      const { data: rechecked } = await supabase
        .from("chat_sessions")
        .select("id, user_id")
        .eq("id", sessionId)
        .maybeSingle()

      if (rechecked && rechecked.user_id !== userId) {
        return NextResponse.json(
          { status: false, message: "Forbidden" },
          { status: 403 }
        )
      }

      if (!rechecked) {
        return NextResponse.json(
          { status: false, message: "Failed to initialize chat session" },
          { status: 500 }
        )
      }
    }
  } else if (session.user_id !== userId) {
    return NextResponse.json(
      { status: false, message: "Forbidden" },
      { status: 403 }
    )
  }

  const fileId = randomUUID()
  let storedFile

  try {
    storedFile = await storeFile({
      file,
      userId,
      fileId,
      sessionId,
      supabase,
    })
  } catch (e) {
    console.error("storeFile threw unexpected error:", e?.message || e)
    return NextResponse.json(
      { status: false, message: "Failed to store file" },
      { status: 500 }
    )
  }

  if (!storedFile?.success) {
    return NextResponse.json(
      { status: false, message: storedFile?.error || "Failed to store file" },
      { status: 500 }
    )
  }

  try {
    const docs = await parsePdf(file)
    const chunkedDocs = await chunkDoc(docs)
    const embeddedChunks = await embedChunk(chunkedDocs, fileId, userId)

    if (!embeddedChunks?.status) {
      const embedMsg = String(embeddedChunks?.message || "")
      const isAuthErr = /401|API key not valid|UNAUTHENTICATED/i.test(embedMsg)
      const err = new Error(
        isAuthErr
          ? "Embedding API key is invalid or unauthorized. Update GOOGLE_GEMINI_KEY / GOOGLE_API_KEY in .env."
          : "Embedding failed"
      )
      err.userMessage = isAuthErr ? err.message : undefined
      throw err
    }

    invalidateSessionMeta(sessionId)

    return NextResponse.json(
      {
        status: true,
        message: "success",
        file: storedFile.file ?? { id: fileId, file_name: file.name },
      },
      { status: 200 }
    )
  } catch (e) {
    console.error("PDF processing pipeline failed:", e?.message || e)
    try {
      await cleanupStoredFile({ supabase, userId, fileId })
    } catch (cleanupError) {
      console.error(
        "Failed to clean up stored file after error:",
        cleanupError?.message || cleanupError
      )
    }

    return NextResponse.json(
      {
        status: false,
        message: e?.userMessage || "Failed to process PDF file",
      },
      { status: 500 }
    )
  }
}
