export async function UploadChatSessionDetails({
  id,
  userId,
  title,
  supabase,
  persisted,
}) {
  try {
    const { data, error } = await supabase
      .from("chat_sessions")
      .insert({ id, user_id: userId, title, persisted })
      .select()
      .single()

    if (error) {
      console.error("UploadChatSessionDetails failed:", error.message)
      return { success: false, error: "Failed to create chat session" }
    }

    return { success: true, session: data, message: data.persisted }
  } catch (e) {
    console.error("UploadChatSessionDetails error:", e?.message || e)
    return { success: false, error: "Failed to create chat session" }
  }
}

export async function UpdateChatSessionDetails({
  id,
  userId,
  title,
  supabase,
}) {
  try {
    const { data, error } = await supabase
      .from("chat_sessions")
      .update({ title })
      .eq("id", id)
      .eq("user_id", userId)
      .select()

    if (error) {
      console.error("UpdateChatSessionDetails failed:", error.message)
      return { success: false, error: "Failed to update chat session" }
    }

    return { success: true, updated: (data?.length ?? 0) > 0, data }
  } catch (err) {
    console.error("UpdateChatSessionDetails error:", err?.message || err)
    return { success: false, error: "Failed to update chat session" }
  }
}

export async function deleteChatSession({ id, supabase, userId }) {
  try {
    const { data, error } = await supabase
      .from("chat_sessions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .select("id")

    if (error) {
      console.error("deleteChatSession failed:", error.message)
      throw new Error("Failed to delete chat session")
    }

    return { success: true, deleted: (data?.length ?? 0) > 0, data }
  } catch (err) {
    console.error("deleteChatSession error:", err?.message || err)
    throw err
  }
}

export async function updateTitle({ id, title, supabase, userId }) {
  try {
    const { data, error } = await supabase
      .from("chat_sessions")
      .update({ title })
      .eq("id", id)
      .eq("user_id", userId)
      .select()

    if (error) {
      console.error("updateTitle failed:", error.message)
      throw new Error("Failed to update chat title")
    }

    return { success: true, updated: (data?.length ?? 0) > 0, data }
  } catch (err) {
    console.error("updateTitle error:", err?.message || err)
    throw err
  }
}
