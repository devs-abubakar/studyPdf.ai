import { create } from "zustand";

function createLocalMessageId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const DEFAULT_AGENT_STATE = {
  agentAction: null,
  actionProgress: null,
};

export const useChatStore = create((set) => ({
  username: "",
  setUsername: (username) => set({ username }),

  query: "",
  setQuery: (newQuery) => set({ query: newQuery }),

  searchQuery: "",
  setSearchQuery: (searchQuery) => set({ searchQuery }),

  chats: [],
  activeChat: null,

  agentStatesByChat: {},
  isStreamingByChat: {},

  updateAgentStates: (updates, sessionId) =>
    set((state) => {
      const targetId = sessionId ?? state.activeChat;
      if (!targetId) return state;

      const prev = state.agentStatesByChat[targetId] ?? DEFAULT_AGENT_STATE;
      return {
        agentStatesByChat: {
          ...state.agentStatesByChat,
          [targetId]: {
            ...prev,
            ...updates,
          },
        },
      };
    }),

  clearAgentStates: (sessionId) =>
    set((state) => {
      const targetId = sessionId ?? state.activeChat;
      if (!targetId || !(targetId in state.agentStatesByChat)) return state;

      const next = { ...state.agentStatesByChat };
      delete next[targetId];
      return { agentStatesByChat: next };
    }),

  setStreaming: (sessionId, isStreaming) =>
    set((state) => {
      if (!sessionId) return state;
      const next = { ...state.isStreamingByChat };
      if (isStreaming) {
        next[sessionId] = true;
      } else {
        delete next[sessionId];
      }
      return { isStreamingByChat: next };
    }),

  updateLastMessage: (payload, sessionId) =>
    set((state) => {
      const targetId = sessionId ?? state.activeChat;
      if (!targetId) return state;

      const chatExists = state.chats.some((c) => c.sessionId === targetId);
      if (!chatExists) return state;

      return {
        chats: state.chats.map((chat) => {
          if (chat.sessionId !== targetId || chat.messages.length === 0) {
            return chat;
          }

          const lastIndex = chat.messages.length - 1;
          const messages = chat.messages.map((msg, i) =>
            i === lastIndex ? { ...msg, ...payload } : msg
          );

          return { ...chat, messages };
        }),
      };
    }),

  setChats: (chats) => set({ chats }),

  mergeChats: (incomingChats) =>
    set((state) => {
      const incomingIds = new Set(incomingChats.map((c) => c.sessionId));
      const existingById = new Map(state.chats.map((c) => [c.sessionId, c]));

      const unsavedLocal = state.chats.filter(
        (chat) => !incomingIds.has(chat.sessionId) && !chat.persisted
      );

      const mergedIncoming = incomingChats.map((incoming) => {
        const existing = existingById.get(incoming.sessionId);
        if (!existing) return incoming;
        return {
          ...incoming,
          messages:
            existing.messages && existing.messages.length > 0
              ? existing.messages
              : incoming.messages ?? [],
          persisted: Boolean(existing.persisted || incoming.persisted),
        };
      });

      return { chats: [...unsavedLocal, ...mergedIncoming] };
    }),

  setActiveChat: (chatId) => set({ activeChat: chatId }),

  removeChat: (sessionId) =>
    set((state) => {
      const nextAgentStates = { ...state.agentStatesByChat };
      delete nextAgentStates[sessionId];

      const nextStreaming = { ...state.isStreamingByChat };
      delete nextStreaming[sessionId];

      return {
        chats: state.chats.filter((chat) => chat.sessionId !== sessionId),
        activeChat: state.activeChat === sessionId ? null : state.activeChat,
        agentStatesByChat: nextAgentStates,
        isStreamingByChat: nextStreaming,
      };
    }),

  setHistoricalMessages: (sessionId, messages) =>
    set((state) => ({
      chats: state.chats.map((chat) =>
        chat.sessionId === sessionId
          ? {
              ...chat,
              messages: (messages ?? []).map((msg) => ({
                ...msg,
                id: msg.id ?? createLocalMessageId(),
              })),
            }
          : chat
      ),
    })),

  createNewChat: (sessionId, title) => {
    const newChat = {
      sessionId,
      title: title ?? "Untitled Chat",
      messages: [],
      persisted: false,
    };

    set((state) => ({
      chats: [newChat, ...state.chats.filter((c) => c.sessionId !== sessionId)],
      activeChat: newChat.sessionId,
    }));
  },

  updateChatTitle: (sessionId, title) =>
    set((state) => ({
      chats: state.chats.map((chat) =>
        chat.sessionId === sessionId ? { ...chat, title } : chat
      ),
    })),

  updateChatPersisted: (sessionId, persisted) =>
    set((state) => ({
      chats: state.chats.map((chat) =>
        chat.sessionId === sessionId ? { ...chat, persisted } : chat
      ),
    })),

  addMessage: (role, content, sessionId, extra = null) =>
    set((state) => {
      const targetId = sessionId ?? state.activeChat;
      if (!targetId) return state;

      return {
        chats: state.chats.map((chat) =>
          chat.sessionId === targetId
            ? {
                ...chat,
                messages: [
                  ...chat.messages,
                  {
                    id: createLocalMessageId(),
                    role,
                    content: String(content ?? ""),
                    ...(extra && typeof extra === "object" ? extra : {}),
                  },
                ],
              }
            : chat
        ),
      };
    }),

  appendToLastMessage: (chunk, sessionId) =>
    set((state) => {
      const targetId = sessionId ?? state.activeChat;
      if (!targetId || !chunk) return state;

      return {
        chats: state.chats.map((chat) => {
          if (chat.sessionId !== targetId || chat.messages.length === 0) {
            return chat;
          }

          const lastIndex = chat.messages.length - 1;
          const messages = chat.messages.map((msg, i) =>
            i === lastIndex
              ? { ...msg, content: (msg.content || "") + chunk }
              : msg
          );

          return { ...chat, messages };
        }),
      };
    }),
}));