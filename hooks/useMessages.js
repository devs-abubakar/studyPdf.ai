import { supabase } from "@/app/lib/supabase/client";
import { useState, useEffect } from "react";
import { useChatStore } from "@/store/chat-store";

export function useMessages(activeChatId) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const setHistoricalMessages = useChatStore((s) => s.setHistoricalMessages);
  const isPersisted = useChatStore((s) =>
    Boolean(s.chats.find((c) => c.sessionId === activeChatId)?.persisted)
  );
  const hasMessages = useChatStore((s) => {
    const chat = s.chats.find((c) => c.sessionId === activeChatId);
    return Boolean(chat && chat.messages && chat.messages.length > 0);
  });

  useEffect(() => {
    if (!activeChatId || !isPersisted || hasMessages) {
      return;
    }

    let cancelled = false;

    async function loadMessages() {
      setLoading(true);
      setError(null);

      try {
        const { data, error: queryError } = await supabase
          .from("chat_messages")
          .select("id, role, content, created_at")
          .eq("session_id", activeChatId)
          .order("created_at", { ascending: true })
          .range(0, 99);

        if (cancelled) return;

        if (queryError) {
          setError(queryError);
        } else if (data) {
          setHistoricalMessages(activeChatId, data);
        }
      } catch (err) {
        if (!cancelled) setError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadMessages();

    return () => {
      cancelled = true;
    };
  }, [activeChatId, isPersisted, hasMessages, setHistoricalMessages]);

  return { loading, error };
}