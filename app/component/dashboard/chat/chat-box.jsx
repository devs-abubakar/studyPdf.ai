"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, FileText } from 'lucide-react';
import { ChatInput } from './chat-input';
import { useChatStore } from '@/store/chat-store';
import WelcomeScreen from './chat-welcome';
import markdownit from 'markdown-it';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import sql from 'highlight.js/lib/languages/sql';
import java from 'highlight.js/lib/languages/java';
import cpp from 'highlight.js/lib/languages/cpp';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import plaintext from 'highlight.js/lib/languages/plaintext';
import 'highlight.js/styles/github-dark.css';
import { useMessages } from '@/hooks/useMessages';
import { Skeleton } from '@/components/ui/skeleton';
import ScrollToBottom from './scroll-to-bottom';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('java', java);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('plaintext', plaintext);

const md = new markdownit({
  html: false, // XSS safe
  breaks: true,
  linkify: true,
  typographer: true,
});

// Open links in a new tab safely
const defaultLinkRender =
  md.renderer.rules.link_open ||
  function (tokens, idx, options, _env, self) {
    return self.renderToken(tokens, idx, options);
  };
md.renderer.rules.link_open = function (tokens, idx, options, env, self) {
  tokens[idx].attrSet('target', '_blank');
  tokens[idx].attrSet('rel', 'noopener noreferrer');
  return defaultLinkRender(tokens, idx, options, env, self);
};

// Custom fence renderer with header + copy button (handled via delegated click listener)
md.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx];
  const info = token.info ? md.utils.unescapeAll(token.info).trim() : '';
  const langName = info.split(/\s+/g)[0] || '';
  const rawCode = token.content;
  const escapedCode = md.utils.escapeHtml(rawCode);
  const langLabel = langName ? md.utils.escapeHtml(langName) : 'code';

  let highlighted = escapedCode;
  if (langName && hljs.getLanguage(langName)) {
    try {
      highlighted = hljs.highlight(rawCode, {
        language: langName,
        ignoreIllegals: true,
      }).value;
    } catch {
      highlighted = escapedCode;
    }
  }

  const langClass = langName ? ` language-${md.utils.escapeHtml(langName)}` : '';
  return `<div class="code-block-wrapper"><div class="code-block-header"><span class="code-lang">${langLabel}</span><button type="button" class="copy-btn" aria-label="Copy code">Copy</button></div><pre><code class="hljs${langClass}">${highlighted}</code></pre></div>`;
};

const EMPTY_MESSAGES = [];

const ACTION_LABELS = {
  InternetSearch: "Searching the web",
  DocSearch: "Reading docs",
  PDFSearch: "Reading your PDF",
  Thinking: "Thinking",
  create_pdf: "Generating PDF",
};

const ACTION_DOTS = new Set(["Thinking"]);

function AgentActionPill({ action, progress }) {
  const label = ACTION_LABELS[action] ?? action;
  const useDots = ACTION_DOTS.has(action);

  return (
    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-brand-pink/30 bg-muted/60 py-1.5 pl-2 pr-3 text-foreground">
      {useDots ? (
        <span className="flex h-3.5 items-center gap-0.5">
          {[0, 0.2, 0.4].map((delay, i) => (
            <span
              key={i}
              className="h-1 w-1 animate-pulse rounded-full bg-foreground"
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </span>
      ) : (
        <svg
          width="14"
          height="14"
          viewBox="0 0 18 18"
          fill="none"
          className="shrink-0 animate-spin"
          aria-hidden="true"
        >
          <circle
            cx="9"
            cy="9"
            r="7.5"
            stroke="rgba(255,112,191,0.3)"
            strokeWidth="1.5"
          />
          <path
            d="M9 1.5A7.5 7.5 0 0 1 16.5 9"
            stroke="#D552A3"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}

      <span className="text-xs font-medium text-foreground">{label}</span>

      {progress && (
        <>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground">{progress}</span>
        </>
      )}
    </div>
  );
}

const MessageItem = React.memo(function MessageItem({
  role,
  content,
  attachments,
  pdfData,
  isLastAssistant,
  agentAction,
  actionProgress,
}) {
  const isUser = role === "user";

  const renderedHtml = useMemo(() => {
    if (isUser) return "";
    return md.render(content ?? "");
  }, [isUser, content]);

  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`min-w-0 rounded-2xl px-4 py-3 ${
          isUser
            ? "max-w-[80%] rounded-br-md bg-secondary"
            : "max-w-full rounded-bl-md bg-transparent text-foreground"
        }`}
      >
        {isUser ? (
          <div className="flex flex-col gap-2">
            {Array.isArray(attachments) && attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((file, fIdx) => (
                  <span
                    key={file.id ?? `att-${fIdx}`}
                    className="inline-flex max-w-56 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground"
                  >
                    <FileText className="size-3.5 shrink-0 text-red-500" />
                    <span className="truncate">{file.file_name || "Document.pdf"}</span>
                  </span>
                ))}
              </div>
            )}
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
              {content}
            </p>
          </div>
        ) : (
          <>
            {isLastAssistant && !!(agentAction || actionProgress) && (
              <AgentActionPill action={agentAction} progress={actionProgress} />
            )}
            <div
              className="ai-message-content"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
            {pdfData?.downloadUrl && (
              <a
                href={pdfData.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                <FileDown className="size-4 shrink-0 text-brand-pink-dark" />
                <span className="truncate">
                  {pdfData.title || pdfData.filename || "Download PDF"}
                </span>
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
});

export function ChatBox() {
  const activeChat = useChatStore((s) => s.activeChat);
  const messages = useChatStore(
    (s) =>
      s.chats.find((c) => c.sessionId === s.activeChat)?.messages ??
      EMPTY_MESSAGES
  );
  const agentAction = useChatStore((s) =>
    s.activeChat ? s.agentStatesByChat[s.activeChat]?.agentAction ?? null : null
  );
  const actionProgress = useChatStore((s) =>
    s.activeChat
      ? s.agentStatesByChat[s.activeChat]?.actionProgress ?? null
      : null
  );

  const [showBtn, setShowBtn] = useState(false);
  const chatRef = useRef(null);
  const bottomRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const { loading, error } = useMessages(activeChat);

  let lastAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "assistant") {
      lastAssistantIndex = i;
      break;
    }
  }

  const handleScroll = useCallback(() => {
    const el = chatRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
    setShowBtn(distanceFromBottom > 200);
  }, []);

  const handleToBottom = useCallback(() => {
    isNearBottomRef.current = true;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  // Auto-scroll instantly only when the user is already near the bottom
  useEffect(() => {
    if (!isNearBottomRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
  }, [messages, agentAction, actionProgress]);

  // Reset scroll tracking when switching chats
  useEffect(() => {
    isNearBottomRef.current = true;
  }, [activeChat]);

  // Delegated copy-to-clipboard handler (no DOM mutation inside rendered HTML)
  const handleContainerClick = useCallback((e) => {
    const btn = e.target.closest?.('.copy-btn');
    if (!btn) return;

    const codeText =
      btn.closest('.code-block-wrapper')?.querySelector('pre code')
        ?.textContent ?? '';
    if (!navigator?.clipboard?.writeText) return;

    navigator.clipboard.writeText(codeText).then(
      () => {
        btn.textContent = 'Copied!';
        btn.classList.add('copied');
        window.setTimeout(() => {
          btn.textContent = 'Copy';
          btn.classList.remove('copied');
        }, 2000);
      },
      () => {
        btn.textContent = 'Failed';
        window.setTimeout(() => {
          btn.textContent = 'Copy';
        }, 2000);
      }
    );
  }, []);

  return (
    <div className="relative flex min-h-0 flex-1 w-full flex-row-reverse">
      {!activeChat ? (
        <WelcomeScreen />
      ) : (
        <div
          ref={chatRef}
          onScroll={handleScroll}
          onClick={handleContainerClick}
          className="absolute inset-0 flex-1 overflow-y-auto px-4 pb-36"
        >
          <div className="mx-auto max-w-3xl space-y-4 py-4">
            {messages.map((msg, idx) => {
              const isLastAssistant = idx === lastAssistantIndex;
              return (
                <MessageItem
                  key={msg.id ?? `msg-${idx}`}
                  role={msg.role}
                  content={msg.content}
                  attachments={msg.attachments}
                  pdfData={msg.pdfData}
                  isLastAssistant={isLastAssistant}
                  agentAction={isLastAssistant ? agentAction : null}
                  actionProgress={isLastAssistant ? actionProgress : null}
                />
              );
            })}

            {loading && (
              <div className="space-y-3 py-2" aria-label="Loading chat history">
                <Skeleton className="ml-auto h-10 w-2/5 rounded-2xl" />
                <Skeleton className="h-16 w-3/4 rounded-2xl" />
                <Skeleton className="h-10 w-1/2 rounded-2xl" />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                Failed to load message history. Please refresh and try again.
              </div>
            )}
          </div>

          <div ref={bottomRef} />
        </div>
      )}

      <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-36 bg-gradient-to-t from-background via-background/80 to-transparent" />
      <div className="absolute bottom-0 left-0 right-0 px-4 pb-4 pt-2">
        {showBtn && <ScrollToBottom onClick={handleToBottom} />}
        <ChatInput />
      </div>
    </div>
  );
}