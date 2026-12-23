import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { messagesStateReducer, Annotation } from "@langchain/langgraph";

export function convertToLangChainMessages(
  messages,
  { allowSystem = false, allowTool = false } = {}
) {
  if (!Array.isArray(messages)) return [];

  return messages
    .map((msg) => {
      if (!msg || !msg.role) {
        return null;
      }

      switch (msg.role) {
        case "user":
          return new HumanMessage(msg.content);

        case "system":
          if (!allowSystem) {
            return null;
          }
          return new SystemMessage(msg.content);

        case "assistant":
          return new AIMessage({
            content: msg.content,
            tool_calls: Array.isArray(msg.tool_calls) ? msg.tool_calls : [],
            invalid_tool_calls: Array.isArray(msg.invalid_tool_calls)
              ? msg.invalid_tool_calls
              : [],
          });

        case "tool":
          if (!allowTool) {
            return null;
          }
          if (!msg.tool_call_id) {
            return null;
          }
          return new ToolMessage({
            content: msg.content,
            tool_call_id: msg.tool_call_id,
            name: msg.name || "unknown_tool",
          });

        default:
          return null;
      }
    })
    .filter(Boolean);
}

export function convertFromLangChainMessages(messages) {
  if (!Array.isArray(messages)) return [];

  const roleMap = {
    human: "user",
    ai: "assistant",
    system: "system",
    tool: "tool",
  };

  return messages.map((msg) => {
    const type = msg._getType?.();
    const serializedMsg = {
      role: roleMap[type] ?? "user",
      content: msg.content,
    };

    if (msg.tool_calls && msg.tool_calls.length > 0) {
      serializedMsg.tool_calls = msg.tool_calls;
    }
    if (msg.tool_call_id) {
      serializedMsg.tool_call_id = msg.tool_call_id;
    }
    if (msg.name) {
      serializedMsg.name = msg.name;
    }

    return serializedMsg;
  });
}

export const GraphState = Annotation.Root({
  messages: Annotation({
    reducer: messagesStateReducer,
    default: () => [],
  }),
});
