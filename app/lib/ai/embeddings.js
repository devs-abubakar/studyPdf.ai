import { embeddings } from "./geminiEmbedding";
import { createClient } from "@/app/lib/supabase/server";

const EMBEDDING_BATCH_SIZE = 50;

export async function embedChunk(chunks, fileId, userId) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return { status: false, message: "No chunks to embed" };
  }

  try {
    const supabase = await createClient();
    const texts = chunks.map((c) => c.pageContent ?? "");
    const vectors = [];

    for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
      const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
      const batchVectors = await embeddings.embedDocuments(batch);
      vectors.push(...batchVectors);
    }

    if (vectors.length !== chunks.length) {
      return {
        status: false,
        message: `Embedding count mismatch: expected ${chunks.length}, got ${vectors.length}`,
      };
    }

    const rows = chunks.map((chunk, i) => ({
      content: chunk.pageContent,
      metadata: {
        ...(chunk.metadata || {}),
        chunkId: i,
      },
      embedding: vectors[i],
      user_id: userId,
      file_id: fileId,
    }));

    const { error } = await supabase.from("documents").insert(rows);
    if (error) {
      console.error("[Embeddings] Supabase insert failed:", error.message);
      return { status: false, message: error.message || "Database insert failed" };
    }

    return { status: true, message: "success" };
  } catch (e) {
    console.error("[Embeddings] Failed to embed chunks:", e?.message || e);
    return { status: false, message: e?.message || "Failed to embed chunks" };
  }
}
