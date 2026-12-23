export default function toLLMMessages(messages) {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter((msg) => msg && typeof msg.role === "string")
    .map((msg) => {
      const cleaned = {
        role: msg.role,
        content: msg.content,
      };
      if (msg.tool_calls !== undefined) {
        cleaned.tool_calls = msg.tool_calls;
      }
      return cleaned;
    });
}
