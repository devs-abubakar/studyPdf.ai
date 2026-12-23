import { smallLLM } from "./small_model";
import { generateText } from "ai";

const FALLBACK_TITLES = [
  "New Chat",
  "Study Session",
  "Quick Question",
  "Untitled Chat",
  "Topic Review",
  "Learning Notes",
];

const SYSTEM_PROMPT = `You are a title generation engine. Summarize the user's prompt into a concise, meaningful chat title of 2 to 4 words.
Rules:
- Use ONLY the user's message.
- Maximum 4 words.
- No quotes, periods, or markdown formatting.
- No filler like "Title:" or "Here is".
- Return only the title text.`;

function pickFallbackTitle() {
  return FALLBACK_TITLES[Math.floor(Math.random() * FALLBACK_TITLES.length)];
}

function sanitizeTitle(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\r\n]+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/["'`]/g, "")
    .replace(/^(?:title:\s*)/i, "")
    .replace(/[.!?,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
}

export async function TitleGenerator(userPrompt, onFinish) {
  if (typeof userPrompt !== "string" || userPrompt.trim().length === 0) {
    return pickFallbackTitle();
  }

  try {
    const result = await generateText({
      model: smallLLM("openai/gpt-oss-120b"),
      prompt: userPrompt.slice(0, 500),
      system: SYSTEM_PROMPT,
      maxOutputTokens: 40,
      maxRetries: 0,
      providerOptions: {
        groq: { reasoningEffort: "low" },
      },
      abortSignal: AbortSignal.timeout(4000),
      onFinish,
    });

    const cleaned = sanitizeTitle(result.text);
    return cleaned || pickFallbackTitle();
  } catch (err) {
    console.error("[TitleGenerator] Failed:", err?.message || err);
    return pickFallbackTitle();
  }
}
