import { ChatGroq } from "@langchain/groq";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { StateGraph, START } from "@langchain/langgraph";
import { createAgentTools } from "./tools";
import { GraphState } from "./state";
import { createAgentNode, createToolsNode, shouldContinue } from "./nodes";

const GEMINI_BASE_CONFIG = {
  model: "gemini-2.5-flash",
  temperature: 0.3,
  streaming: true,
  maxRetries: 0,
  maxOutputTokens: 2048,
  thinkingConfig: { thinkingBudget: 0 },
};

const GROQ_BASE_CONFIG = {
  model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  temperature: 0.3,
  streaming: true,
  maxRetries: 0,
  maxTokens: 2048,
  reasoningEffort: "low",
};

let cachedModels = null;

function getLLMClients() {
  if (cachedModels) return cachedModels;

  const preferredProvider = (process.env.LLM_PROVIDER || "").toLowerCase();
  const primaryGeminiKey =
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GEMINI_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const secondaryGeminiKey = process.env.GOOGLE_GEMINI_KEY_2;
  const groqKey = process.env.GROQ_API_KEY;

  let primaryLLM = null;
  let fallbackLLM = null;
  let modelInfo = { provider: "unknown", model: "unknown" };

  const preferGroq =
    preferredProvider === "groq" || (!preferredProvider && Boolean(groqKey));

  if (preferGroq && groqKey) {
    primaryLLM = new ChatGroq({
      apiKey: groqKey,
      ...GROQ_BASE_CONFIG,
    });
    modelInfo = { provider: "groq", model: GROQ_BASE_CONFIG.model };

    if (primaryGeminiKey) {
      fallbackLLM = new ChatGoogleGenerativeAI({
        apiKey: primaryGeminiKey,
        ...GEMINI_BASE_CONFIG,
      });
    }
  } else if (primaryGeminiKey) {
    primaryLLM = new ChatGoogleGenerativeAI({
      apiKey: primaryGeminiKey,
      ...GEMINI_BASE_CONFIG,
    });
    modelInfo = { provider: "gemini", model: GEMINI_BASE_CONFIG.model };

    if (groqKey) {
      fallbackLLM = new ChatGroq({
        apiKey: groqKey,
        ...GROQ_BASE_CONFIG,
      });
    } else if (secondaryGeminiKey && secondaryGeminiKey !== primaryGeminiKey) {
      fallbackLLM = new ChatGoogleGenerativeAI({
        apiKey: secondaryGeminiKey,
        ...GEMINI_BASE_CONFIG,
      });
    }
  } else if (groqKey) {
    primaryLLM = new ChatGroq({
      apiKey: groqKey,
      ...GROQ_BASE_CONFIG,
    });
    modelInfo = { provider: "groq", model: GROQ_BASE_CONFIG.model };
  } else {
    throw new Error(
      "No LLM API key configured (set GOOGLE_API_KEY, GOOGLE_GEMINI_KEY, GOOGLE_GENERATIVE_AI_API_KEY, or GROQ_API_KEY)"
    );
  }

  cachedModels = { primaryLLM, fallbackLLM, modelInfo };
  return cachedModels;
}

function extractTextContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .filter(
      (block) =>
        block &&
        typeof block === "object" &&
        block.type === "text" &&
        typeof block.text === "string"
    )
    .map((block) => block.text)
    .join("");
}

export async function createDocumentAgent(
  supabase,
  sessionId,
  { hasFiles = true, fileNames = [], userId = null } = {}
) {
  const { primaryLLM, fallbackLLM, modelInfo } = getLLMClients();
  const tools = createAgentTools(supabase, sessionId, { hasFiles, userId });

  const primaryWithTools = tools.length > 0 ? primaryLLM.bindTools(tools) : primaryLLM;
  const fallbackWithTools = fallbackLLM
    ? tools.length > 0
      ? fallbackLLM.bindTools(tools)
      : fallbackLLM
    : null;

  const agentNode = createAgentNode(primaryWithTools, fallbackWithTools, { fileNames });
  const toolsNode = createToolsNode(tools);

  const workflow = new StateGraph(GraphState)
    .addNode("agent", agentNode)
    .addNode("tools", toolsNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      __end__: "__end__",
    })
    .addEdge("tools", "agent");

  const compiled = workflow.compile();
  compiled.__modelInfo = modelInfo;
  return compiled;
}

export async function* streamAgentResponse(agent, messages) {
  const stream = await agent.stream(
    { messages },
    {
      streamMode: ["messages", "tools"],
      recursionLimit: 6,
    }
  );

  for await (const [mode, data] of stream) {
    if (mode === "messages") {
      const [message, metadata] = Array.isArray(data) ? data : [data, null];
      if (!message) continue;
      if (metadata?.langgraph_node && metadata.langgraph_node !== "agent") continue;
      if (message._getType?.() !== "ai") continue;

      const text = extractTextContent(message.content);
      if (text) {
        yield {
          type: "token",
          content: text,
        };
      }
      continue;
    }

    if (mode === "tools" && data) {
      if (data.event === "on_tool_start") {
        yield {
          type: "tool_start",
          toolName: data.name,
        };
      } else if (data.event === "on_tool_event") {
        yield {
          type: "tool_progress",
          toolName: data.name,
          progress: data.data,
        };
      } else if (data.event === "on_tool_end") {
        const rawOutput = data.output ?? data.data?.output;
        const rawContent =
          rawOutput && typeof rawOutput === "object" && rawOutput.content !== undefined
            ? rawOutput.content
            : rawOutput;

        if (data.name === "create_pdf" && rawContent) {
          let parsed = null;
          if (typeof rawContent === "string") {
            try {
              parsed = JSON.parse(rawContent);
            } catch {
              parsed = null;
            }
          } else if (typeof rawContent === "object") {
            parsed = rawContent;
          }

          if (parsed) {
            yield {
              type: "tool_result",
              name: data.name,
              result: parsed,
            };
          }
        }

        yield {
          type: "tool_end",
          toolName: data.name,
        };
      } else if (data.event === "on_tool_error") {
        yield {
          type: "tool_error",
          toolName: data.name,
          error: data.error,
        };
      }
    }
  }

  yield { type: "done" };
}
