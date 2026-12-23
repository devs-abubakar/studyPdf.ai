import { embeddings } from "../ai/geminiEmbedding";
import { rerankChunks } from "./rerank";

export async function getChatContext({ sessionId, query, supabase, hasFiles }) {
  try {
    if (hasFiles === false) {
      return { ok: true, chunks: [], message: "no relevant chunks" };
    }

    if (typeof query !== "string" || query.trim().length === 0) {
      return { ok: true, chunks: [], message: "empty query" };
    }

    const { data: sessionFiles, error } = await supabase
      .from("session_files")
      .select("file_id")
      .eq("session_id", sessionId);

    if (error) {
      console.error("[RAG] Failed to fetch session files:", error.message);
      return { ok: false, chunks: [], message: error.message };
    }

    const fileIds = (sessionFiles || []).map((file) => file.file_id).filter(Boolean);
    if (fileIds.length === 0) {
      return { ok: true, chunks: [], message: "no relevant chunks" };
    }

    const embeddedQuery = await embeddings.embedQuery(query);

    const { data, error: vectorDbError } = await supabase.rpc("match_documents", {
      query_embedding: embeddedQuery,
      file_ids: fileIds,
      match_count: 8,
    });

    if (vectorDbError) {
      console.error("[RAG] Vector search failed:", vectorDbError.message);
      return { ok: false, chunks: [], message: "vector search failed" };
    }

    const rawChunks = Array.isArray(data) ? data : [];
    const chunks = rawChunks.length > 5 ? await rerankChunks(query, rawChunks, 5) : rawChunks;

    return { ok: true, chunks };
  } catch (err) {
    console.error("[RAG] Failed to read context:", err?.message || err);
    return { ok: false, chunks: [], message: "failed to read data" };
  }
}
