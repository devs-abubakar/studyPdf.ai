import { createClient } from "@/app/lib/supabase/server"

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function createContextError(message, status) {
  const err = new Error(message)
  err.status = status
  return err
}

export async function getChatContext(params) {
  const supabase = await createClient()

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    throw createContextError("UNAUTHORIZED", 401)
  }

  const resolvedParams = await params
  const sessionId = resolvedParams?.id

  if (!sessionId || typeof sessionId !== "string" || !UUID_REGEX.test(sessionId)) {
    throw createContextError("INVALID_SESSION_ID", 400)
  }

  const { data: session, error: sessionError } = await supabase
    .from("chat_sessions")
    .select("id, user_id")
    .eq("id", sessionId)
    .maybeSingle()

  if (sessionError) {
    console.error("getChatContext session lookup failed:", sessionError.message)
    throw createContextError("INTERNAL_SERVER_ERROR", 500)
  }

  if (!session) {
    throw createContextError("CHAT_NOT_FOUND", 404)
  }

  if (session.user_id !== user.id) {
    throw createContextError("FORBIDDEN", 403)
  }

  return {
    supabase,
    user,
    userId: user.id,
    sessionId,
    session,
  }
}
