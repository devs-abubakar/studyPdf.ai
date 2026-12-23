export async function rerankChunks(query, chunks, topN = 5) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return [];
  }

  if (chunks.length <= topN || !process.env.JINA_API_KEY) {
    return chunks.slice(0, topN);
  }

  try {
    const response = await fetch("https://api.jina.ai/v1/rerank", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.JINA_API_KEY}`,
      },
      body: JSON.stringify({
        model: "jina-reranker-v2-base-multilingual",
        query,
        documents: chunks.map((c) => ({ text: c.content, id: c.id })),
        top_n: topN,
      }),
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      console.error("[Rerank] Jina request failed with status:", response.status);
      return chunks.slice(0, topN);
    }

    const data = await response.json();
    if (!Array.isArray(data?.results) || data.results.length === 0) {
      return chunks.slice(0, topN);
    }

    const byId = new Map(
      chunks.filter((c) => c?.id !== undefined && c?.id !== null).map((c) => [c.id, c])
    );

    const reranked = data.results
      .map((r) => {
        if (typeof r?.index === "number" && chunks[r.index]) {
          return chunks[r.index];
        }
        if (r?.document?.id !== undefined && byId.has(r.document.id)) {
          return byId.get(r.document.id);
        }
        return null;
      })
      .filter(Boolean);

    return reranked.length > 0 ? reranked.slice(0, topN) : chunks.slice(0, topN);
  } catch (err) {
    console.error("[Rerank] Jina rerank error:", err?.message || err);
    return chunks.slice(0, topN);
  }
}
