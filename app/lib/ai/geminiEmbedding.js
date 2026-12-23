import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

let cachedEmbeddings = null;

export function getEmbeddings() {
  if (!cachedEmbeddings) {
    const apiKey =
      process.env.GOOGLE_API_KEY ||
      process.env.GOOGLE_GEMINI_KEY ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    if (!apiKey) {
      throw new Error(
        "Missing Gemini API key (set GOOGLE_API_KEY, GOOGLE_GEMINI_KEY, or GOOGLE_GENERATIVE_AI_API_KEY)"
      );
    }

    cachedEmbeddings = new GoogleGenerativeAIEmbeddings({
      model: "gemini-embedding-001",
      apiKey,
    });
  }

  return cachedEmbeddings;
}

export const embeddings = {
  embedQuery: (text) => getEmbeddings().embedQuery(text),
  embedDocuments: (documents) => getEmbeddings().embedDocuments(documents),
};
