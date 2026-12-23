import { tool } from "@langchain/core/tools";
import { z } from "zod";

function formatCurrentTimestamp() {
  return new Date().toISOString();
}

function formatSearchResults(results) {
  return results
    .slice(0, 5)
    .map((item, idx) => {
      const title = item?.title || "Untitled";
      const url = item?.url || "";
      const published = item?.published_date ?? "unknown";
      const snippet = (item?.content || "").replace(/\s+/g, " ").trim().slice(0, 400);
      return `[${idx + 1}] ${title} (${url}) | Published: ${published}\n${snippet}`;
    })
    .join("\n\n");
}

export const searchTool = tool(
  async function* ({ query }) {
    if (!query || query.trim().length === 0) {
      return "Search query was empty.";
    }

    if (!process.env.TAVILY_API_KEY) {
      return "Internet search is not configured.";
    }

    try {
      yield { status: "Searching the internet" };

      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: process.env.TAVILY_API_KEY,
          query: query.trim(),
          max_results: 5,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        console.error("[Tool] Tavily search returned status:", response.status);
        return "The internet search engine failed to retrieve results.";
      }

      yield { status: "Formatting data" };

      const data = await response.json();
      const results = Array.isArray(data?.results) ? data.results : [];

      if (results.length === 0) {
        return `No search results found as of ${formatCurrentTimestamp()}.`;
      }

      return `Search results as of ${formatCurrentTimestamp()}:\n\n${formatSearchResults(results)}`;
    } catch (error) {
      console.error("[Tool] Tavily search failed:", error?.message || error);
      return "The internet search engine failed to retrieve results.";
    }
  },
  {
    name: "searchInternet",
    description:
      "Search the internet for current information, real-time data, or recent events. Use ONLY when the answer is not in uploaded documents or requires up-to-date information.",
    schema: z.object({
      query: z.string().describe("The specific search query to look up on the internet"),
    }),
  }
);
