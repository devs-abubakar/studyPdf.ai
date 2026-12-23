import { after } from "next/server";
import { streamAgentResponse } from "./agent";
import { createServiceClient } from "@/app/lib/supabase/service";
import { UploadChatMessageDetails } from "../services/chat-message-service";

export function buildAgentStream({
  agent,
  messages,
  sessionId,
  responseHeaders = {},
  titlePromise = null,
  sessionCreatePromise = null,
  isNew = false,
  persisted = false,
  signal = null,
  timing = null,
}) {
  const encoder = new TextEncoder();
  let fullResponse = "";
  let closed = false;
  let titleSent = false;
  let persistedSent = false;
  let firstTokenMs = null;
  let tokenChunks = 0;
  let toolCount = 0;

  const stream = new ReadableStream({
    async start(controller) {
      const closeSafely = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream may already be closed/errored on client abort
        }
      };

      const send = (payload) => {
        if (closed || signal?.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const onAbort = () => closeSafely();
      signal?.addEventListener("abort", onAbort, { once: true });

      try {
        if (isNew && persisted) {
          persistedSent = true;
          send({ type: "chat_persisted", sessionId, persisted: true });
        } else if (sessionCreatePromise) {
          sessionCreatePromise
            .then((created) => {
              if (created?.success && !persistedSent && !closed) {
                persistedSent = true;
                send({ type: "chat_persisted", sessionId, persisted: true });
              }
            })
            .catch(() => {});
        }

        if (titlePromise) {
          titlePromise
            .then((title) => {
              if (title && !titleSent && !closed) {
                titleSent = true;
                send({ type: "chat_title", title });
              }
            })
            .catch(() => {});
        }

        for await (const event of streamAgentResponse(agent, messages)) {
          if (closed || signal?.aborted) break;

          if (event.type === "token") {
            if (firstTokenMs === null && timing?.reqStart) {
              firstTokenMs = Date.now() - timing.reqStart;
            }
            tokenChunks += 1;
            fullResponse += event.content;
            send({ type: "token", content: event.content });
          } else if (event.type === "tool_start") {
            toolCount += 1;
            send({ type: "tool_start", toolName: event.toolName });
          } else if (event.type === "tool_progress") {
            const status = event.progress?.status;
            if (status) {
              send({
                type: "tool_progress",
                toolName: event.toolName,
                progress_status: status,
              });
            }
          } else if (event.type === "tool_result") {
            send({
              type: "tool_result",
              name: event.name,
              result: event.result,
            });
          } else if (event.type === "tool_end") {
            send({ type: "tool_end", toolName: event.toolName });
          } else if (event.type === "tool_error") {
            console.error("[Stream] Tool error:", event.toolName, event.error?.message || event.error);
            send({
              type: "tool_error",
              toolName: event.toolName,
              message: "Tool execution failed",
            });
          } else if (event.type === "done") {
            if (titlePromise && !titleSent && !closed) {
              try {
                const title = await titlePromise;
                if (title && !titleSent && !closed) {
                  titleSent = true;
                  send({ type: "chat_title", title });
                }
              } catch {
                // Title generation is best-effort
              }
            }
            send({ type: "done" });
            break;
          }
        }
      } catch (e) {
        console.error("[Stream] Error:", e?.message || e);
        send({ type: "error", message: "Streaming lifecycle failure" });
      } finally {
        if (timing?.reqStart) {
          const totalMs = Date.now() - timing.reqStart;
          console.log(
            `[ChatTiming] provider=${timing.provider ?? "?"} model=${timing.model ?? "?"} isNew=${timing.isNew} hasFiles=${timing.hasFiles} auth=${timing.authMs}ms db=${timing.dbMs}ms dbCache=${timing.dbCacheHit ? "hit" : "miss"} preStream=${timing.preStreamMs}ms ttft=${firstTokenMs ?? "none"}ms chunks=${tokenChunks} tools=${toolCount} total=${totalMs}ms`
          );
        }
        signal?.removeEventListener("abort", onAbort);
        closeSafely();
      }
    },
    cancel() {
      closed = true;
    },
  });

  after(async () => {
    if (!fullResponse.trim()) return;
    try {
      const serviceSupabase = createServiceClient();
      if (sessionCreatePromise) {
        const created = await sessionCreatePromise;
        if (!created?.success) {
          const { data: rechecked } = await serviceSupabase
            .from("chat_sessions")
            .select("id")
            .eq("id", sessionId)
            .maybeSingle();
          if (!rechecked) return;
        }
      }
      const result = await UploadChatMessageDetails({
        sessionId,
        message: fullResponse,
        role: "assistant",
        supabase: serviceSupabase,
      });
      if (!result?.success) {
        console.error("[Stream] Assistant message save failed:", result?.error);
      }
    } catch (err) {
      console.error("[Stream] Assistant message save exception:", err?.message || err);
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...responseHeaders,
    },
  });
}
