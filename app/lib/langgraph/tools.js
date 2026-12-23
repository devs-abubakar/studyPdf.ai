import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getChatContext } from "@/app/lib/rag/getChatContext";
import { searchTool } from "../tools/searchInternet";
import { PdfSchema } from "../pdf/pdf-schema";

export function createDocumentSearchTool(supabase, sessionId) {
  return tool(
    async function* ({ query }) {
      const trimmedQuery = typeof query === "string" ? query.trim() : "";
      if (!trimmedQuery) {
        return JSON.stringify({
          found: false,
          message: "Query is empty.",
          chunks: [],
        });
      }

      yield { status: "Searching uploaded documents" };

      const result = await getChatContext({
        sessionId,
        query: trimmedQuery,
        supabase,
        hasFiles: true,
      });

      if (!result?.ok) {
        return JSON.stringify({
          found: false,
          message: result?.message || "Failed to search documents.",
          chunks: [],
        });
      }

      if (!Array.isArray(result.chunks) || result.chunks.length === 0) {
        yield { status: "No matching sections found" };
        return JSON.stringify({
          found: false,
          message: result.message || "No relevant content found in uploaded documents.",
          chunks: [],
        });
      }

      const compactChunks = result.chunks.map((chunk) => ({
        content: chunk.content,
        metadata: chunk.metadata || {},
      }));

      return JSON.stringify({
        found: true,
        count: compactChunks.length,
        chunks: compactChunks,
      });
    },
    {
      name: "searchUserDocuments",
      description: `Search through the user's uploaded PDF documents for relevant information.

Use this tool whenever:
- User asks about content in their uploaded PDF, notes, or file (including "summarize this", "explain this", "what does it say", "quiz me on this")
- User wants to find specific facts, definitions, sections, or formulas in their documents

Do NOT use for:
- Simple greetings unrelated to any document`,
      schema: z.object({
        query: z.string().describe("The search query to look for in user's documents"),
      }),
    }
  );
}

export function createPdfTool(supabase, userId) {
  return tool(
    async (input) => {
      try {
        const { generatePdfBufferAndUpload } = await import("@/app/lib/pdf/generate-pdf");
        const result = await generatePdfBufferAndUpload({
          input,
          supabase,
          userId,
        });

        if (!result?.success || !result?.pdfData) {
          return JSON.stringify({
            status: "error",
            message: result?.error || "Failed to generate PDF.",
          });
        }

        return JSON.stringify({
          status: "success",
          pdfData: result.pdfData,
        });
      } catch (err) {
        console.error("[Tool] create_pdf failed:", err?.message || err);
        return JSON.stringify({
          status: "error",
          message: err?.message || "PDF generation failed.",
        });
      }
    },
    {
      name: "create_pdf",
      description:
        "Generate a downloadable PDF study guide. Use ONLY when the user explicitly asks to create or download a PDF.",
      schema: PdfSchema,
    }
  );
}

export function createAgentTools(supabase, sessionId, { hasFiles = true, userId = null } = {}) {
  const tools = [];

  if (hasFiles) {
    tools.push(createDocumentSearchTool(supabase, sessionId));
  }

  tools.push(searchTool);

  if (userId) {
    tools.push(createPdfTool(supabase, userId));
  }

  return tools;
}
