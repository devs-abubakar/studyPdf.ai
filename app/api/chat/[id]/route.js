import { NextResponse, after } from "next/server";
import { z } from "zod";
import {
  UpdateChatSessionDetails,
  UploadChatSessionDetails,
  deleteChatSession,
  updateTitle,
} from "@/app/lib/services/chat-session-service";
import { UploadChatMessageDetails } from "@/app/lib/services/chat-message-service";
import { createClient } from "@/app/lib/supabase/server";
import { getCachedSupabaseJwks } from "@/app/lib/supabase/jwks-cache";
import { createServiceClient } from "@/app/lib/supabase/service";
import { TitleGenerator } from "@/app/lib/ai/titleGenerator";
import { createDocumentAgent } from "@/app/lib/langgraph/agent";
import { convertToLangChainMessages } from "@/app/lib/langgraph/state";
import { buildAgentStream } from "@/app/lib/langgraph/stream";
import { getChatContext } from "@/app/lib/auth/chat-context";
import { checkRateLimit } from "@/app/lib/utils/rate-limit";
import {
  getCachedSessionMeta,
  setCachedSessionMeta,
  invalidateSessionMeta,
} from "@/app/lib/utils/session-meta-cache";

export const runtime = "nodejs";
export const maxDuration = 60;

const HISTORY_WINDOW_SIZE = 20;

const sessionIdSchema = z.string().uuid();

const chatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(20000),
      })
    )
    .min(1)
    .max(100),
  attachedFileNames: z.array(z.string().trim().min(1).max(255)).max(10).optional(),
});

const updateTitleSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

function getStatusFromContextError(error) {
  const code = error?.code || error?.message;
  if (code === "UNAUTHORIZED" || error?.status === 401) {
    return { status: 401, error: "Unauthorized" };
  }
  if (code === "FORBIDDEN" || error?.status === 403) {
    return { status: 403, error: "Forbidden" };
  }
  if (code === "CHAT_NOT_FOUND" || error?.status === 404) {
    return { status: 404, error: "Chat session not found" };
  }
  if (code === "INVALID_SESSION_ID" || error?.status === 400) {
    return { status: 400, error: "Invalid session ID" };
  }
  return { status: 500, error: "Internal server error" };
}

export async function POST(req, { params }) {
  const reqStart = Date.now();
  const resolvedParams = await params;
  const parsedSessionId = sessionIdSchema.safeParse(resolvedParams?.id);

  if (!parsedSessionId.success) {
    return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
  }

  const sessionId = parsedSessionId.data;

  try {
    const supabase = await createClient();
    const rawBodyResult = await req.json().catch(() => null);
    const hasAttachedFiles =
      Array.isArray(rawBodyResult?.attachedFileNames) &&
      rawBodyResult.attachedFileNames.length > 0;
    const cachedMeta = hasAttachedFiles ? null : getCachedSessionMeta(sessionId);

    const tAuth = Date.now();
    const authPromise = (
      typeof supabase.auth.getClaims === "function"
        ? getCachedSupabaseJwks().then((jwks) =>
            supabase.auth.getClaims(undefined, jwks ? { jwks } : {})
          )
        : supabase.auth.getUser().then(({ data, error }) => ({
            data: data?.user ? { claims: { sub: data.user.id } } : null,
            error,
          }))
    ).then((res) => ({ res, ms: Date.now() - tAuth }));

    const tDb = Date.now();
    const dbPromise = cachedMeta
      ? Promise.resolve({ skipped: true, ms: 0 })
      : Promise.all([
          supabase
            .from("chat_sessions")
            .select("id, user_id, persisted")
            .eq("id", sessionId)
            .maybeSingle(),
          supabase
            .from("session_files")
            .select("file_id, files:file_id ( file_name )")
            .eq("session_id", sessionId)
            .limit(10),
        ]).then(([sessionLookup, filesLookup]) => ({
          skipped: false,
          sessionLookup,
          filesLookup,
          ms: Date.now() - tDb,
        }));

    const [authOut, dbOut] = await Promise.all([authPromise, dbPromise]);

    const claimsResult = authOut.res;
    const authMs = authOut.ms;
    const dbMs = dbOut.ms;
    const dbCacheHit = dbOut.skipped;

    const userId = claimsResult?.data?.claims?.sub;
    if (claimsResult?.error || !userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimit = checkRateLimit({
      key: `chat:${userId}`,
      limit: 30,
      windowMs: 60_000,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(1, Math.ceil(rateLimit.retryAfterMs / 1000))),
          },
        }
      );
    }

    if (rawBodyResult === null) {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsedBody = chatBodySchema.safeParse(rawBodyResult);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Invalid messages payload" },
        { status: 400 }
      );
    }

    const { messages, attachedFileNames = [] } = parsedBody.data;
    const latestMessage = messages[messages.length - 1];
    const isNew = messages.length === 1;

    let existingSession = null;
    let hasFiles = false;
    let fileNames = [];

    if (dbCacheHit) {
      if (cachedMeta.userId !== userId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      existingSession = {
        id: sessionId,
        user_id: cachedMeta.userId,
        persisted: cachedMeta.persisted,
      };
      hasFiles = cachedMeta.hasFiles;
      fileNames = cachedMeta.fileNames ?? [];
    } else {
      const { sessionLookup, filesLookup } = dbOut;

      if (sessionLookup.error) {
        console.error("[Chat] Session lookup failed:", sessionLookup.error.message);
        return NextResponse.json({ error: "Failed to verify session" }, { status: 500 });
      }

      if (filesLookup.error) {
        console.error("[Chat] Session files lookup failed:", filesLookup.error.message);
      }

      existingSession = sessionLookup.data;
      hasFiles = Array.isArray(filesLookup.data) && filesLookup.data.length > 0;
      fileNames = Array.isArray(filesLookup.data)
        ? filesLookup.data
            .map((row) => row?.files?.file_name)
            .filter(Boolean)
        : [];
    }

    let persisted = false;
    let sessionCreatePromise = null;

    if (isNew) {
      if (existingSession) {
        if (existingSession.user_id !== userId) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        persisted = Boolean(existingSession.persisted);
        setCachedSessionMeta(sessionId, { userId, hasFiles, fileNames, persisted });
      } else {
        // Start session insert concurrently with LLM streaming instead of blocking TTFT.
        sessionCreatePromise = UploadChatSessionDetails({
          id: sessionId,
          userId,
          title: "New Chat",
          supabase,
          persisted: true,
        }).then((result) => {
          if (result?.success) {
            setCachedSessionMeta(sessionId, {
              userId,
              hasFiles: false,
              fileNames: [],
              persisted: true,
            });
          }
          return result;
        });
      }
    } else {
      if (!existingSession) {
        return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
      }
      if (existingSession.user_id !== userId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      persisted = Boolean(existingSession.persisted);
      if (!dbCacheHit) {
        setCachedSessionMeta(sessionId, { userId, hasFiles, fileNames, persisted });
      }
    }

    const titlePromise = isNew ? TitleGenerator(latestMessage.content) : null;

    after(async () => {
      try {
        const serviceSupabase = createServiceClient();

        // Ensure new chat_sessions row exists before inserting chat_messages (FK order).
        if (sessionCreatePromise) {
          const created = await sessionCreatePromise;
          if (!created?.success) {
            const { data: rechecked } = await serviceSupabase
              .from("chat_sessions")
              .select("user_id")
              .eq("id", sessionId)
              .maybeSingle();

            if (!rechecked || rechecked.user_id !== userId) {
              console.error("[Chat] Session creation aborted or forbidden");
              return;
            }
          }
        }

        const tasks = [
          UploadChatMessageDetails({
            sessionId,
            message: latestMessage.content,
            role: "user",
            supabase: serviceSupabase,
          }),
        ];

        if (isNew && titlePromise) {
          tasks.push(
            titlePromise
              .then((generatedTitle) => {
                if (!generatedTitle) return null;
                return UpdateChatSessionDetails({
                  id: sessionId,
                  userId,
                  title: generatedTitle,
                  supabase: serviceSupabase,
                });
              })
              .catch((err) => {
                console.error("[Chat] Title update failed:", err?.message || err);
              })
          );
        }

        const [userMsgResult] = await Promise.all(tasks);
        if (!userMsgResult?.success) {
          console.error("[Chat] User message save failed:", userMsgResult?.error);
        }
      } catch (err) {
        console.error("[Chat] Background persistence failed:", err?.message || err);
      }
    });

    const windowedMessages = messages.slice(-HISTORY_WINDOW_SIZE);
    // Give the LLM an explicit per-turn hint when PDFs were attached to this message
    // (without mutating the saved DB user message content).
    const llmInputMessages =
      attachedFileNames.length > 0 && hasFiles
        ? windowedMessages.map((msg, idx) =>
            idx === windowedMessages.length - 1 && msg.role === "user"
              ? {
                  ...msg,
                  content: `[Attached PDF(s): ${attachedFileNames.join(", ")} — search them with searchUserDocuments before answering]\n\n${msg.content}`,
                }
              : msg
          )
        : windowedMessages;

    const langChainMessages = convertToLangChainMessages(llmInputMessages, {
      allowSystem: false,
      allowTool: false,
    });

    const agent = await createDocumentAgent(supabase, sessionId, {
      hasFiles,
      fileNames,
      userId,
    });

    const preStreamMs = Date.now() - reqStart;

    return buildAgentStream({
      agent,
      sessionId,
      messages: langChainMessages,
      titlePromise,
      sessionCreatePromise,
      isNew,
      persisted,
      signal: req.signal,
      timing: {
        reqStart,
        authMs,
        dbMs,
        dbCacheHit,
        preStreamMs,
        isNew,
        hasFiles,
        provider: agent.__modelInfo?.provider,
        model: agent.__modelInfo?.model,
      },
      responseHeaders: isNew
        ? {
            "x-chat-persisted": persisted ? "true" : "false",
            "x-chat-status": "success",
          }
        : {},
    });
  } catch (error) {
    console.error("[Chat] Error:", error?.message || error);

    const errorMessage =
      "I'm having trouble processing your request. Please try again in a moment.";
    const encoder = new TextEncoder();
    const errorStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "error", message: errorMessage })}\n\n`
          )
        );
        controller.close();
      },
    });

    return new Response(errorStream, {
      status: 500,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { supabase, userId, sessionId } = await getChatContext(params);
    if (!sessionIdSchema.safeParse(sessionId).success) {
      return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
    }

    const result = await deleteChatSession({ id: sessionId, supabase, userId });
    if (!result?.deleted) {
      return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    }

    invalidateSessionMeta(sessionId);

    return NextResponse.json({ message: "Chat session deleted" }, { status: 200 });
  } catch (error) {
    const { status, error: message } = getStatusFromContextError(error);
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(request, { params }) {
  try {
    const { supabase, userId, sessionId } = await getChatContext(params);
    if (!sessionIdSchema.safeParse(sessionId).success) {
      return NextResponse.json({ error: "Invalid session ID" }, { status: 400 });
    }

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsedBody = updateTitleSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json({ error: "Invalid title" }, { status: 400 });
    }

    const result = await updateTitle({
      id: sessionId,
      userId,
      title: parsedBody.data.title,
      supabase,
    });

    if (!result?.updated) {
      return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Title updated", data: result.data }, { status: 200 });
  } catch (error) {
    const { status, error: message } = getStatusFromContextError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
