export async function UploadChatMessageDetails({
  message,
  role,
  sessionId,
  supabase,
}) {
  try {
    const { data, error } = await supabase
      .from("chat_messages")
      .insert({ session_id: sessionId, content: message, role })
      .select("id, session_id, role, content, created_at")
      .single()

    if (error) {
      console.error("UploadChatMessageDetails failed:", error.message)
      return { success: false, error: "Failed to save message" }
    }

    return { success: true, message: data }
  } catch (e) {
    console.error("UploadChatMessageDetails error:", e?.message || e)
    return { success: false, error: "Failed to save message" }
  }
}
