"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSpeech } from "@/hooks/use-speech";
import type { ChatMessage, ClientEvent } from "@/lib/types";

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatDuration(ms?: number) {
  if (!ms && ms !== 0) return null;
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function ChatLab() {
  const reduceMotion = useReducedMotion();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [agentId, setAgentId] = useState<string | null>(null);
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const appendSpeech = (text: string) => {
    setInput((prev) => (prev ? `${prev.trim()} ${text}` : text));
  };

  const speech = useSpeech(appendSpeech);

  const empty = messages.length === 0 && !busy;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages, statusLine, busy, reduceMotion]);

  useEffect(() => {
    if (speech.interim) {
      // keep focus feel without mutating committed input
    }
  }, [speech.interim]);

  const liveHint = useMemo(() => {
    if (speech.listening && speech.interim) return speech.interim;
    if (statusLine) return statusLine;
    return null;
  }, [speech.interim, speech.listening, statusLine]);

  async function runPrompt(prompt: string) {
    const trimmed = prompt.trim();
    if (!trimmed || busy) return;

    setBusy(true);
    setError(null);
    setStatusLine("Connecting to Cursor Hosted…");
    setInput("");
    speech.stop();

    const userMessage: ChatMessage = {
      id: uid(),
      role: "user",
      content: trimmed,
    };
    const assistantId = uid();

    setMessages((prev) => [
      ...prev,
      userMessage,
      { id: assistantId, role: "assistant", content: "", meta: "Streaming" },
    ]);

    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed, agentId }),
      });

      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assembled = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk
            .split("\n")
            .find((entry) => entry.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6)) as ClientEvent;

          if (event.type === "agent") {
            setAgentId(event.agentId);
            setStatusLine(`Agent ${event.agentId.slice(0, 10)}…`);
          } else if (event.type === "status") {
            setStatusLine(event.status.replaceAll("_", " ").toLowerCase());
          } else if (event.type === "tool") {
            setStatusLine(`${event.name} · ${event.status}`);
          } else if (event.type === "delta") {
            assembled += event.text;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: assembled, meta: "Streaming" }
                  : m,
              ),
            );
          } else if (event.type === "done") {
            const finalText = event.result || assembled || "(No text returned.)";
            const duration = formatDuration(event.durationMs);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: finalText,
                      meta: [event.status, duration].filter(Boolean).join(" · "),
                    }
                  : m,
              ),
            );
            setStatusLine(null);
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        }
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Something went wrong.";
      setError(message);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: m.content || "The run did not finish.",
                meta: "Error",
              }
            : m,
        ),
      );
      setStatusLine(null);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void runPrompt(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void runPrompt(input);
    }
  }

  return (
    <div className="relative flex min-h-full flex-1 flex-col">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="atmosphere" />
        <div className="grain" />
      </div>

      <header className="relative z-10 mx-auto flex w-full max-w-3xl items-center justify-between px-5 pb-2 pt-6 sm:px-8 sm:pt-10">
        <div className="flex items-baseline gap-3">
          <span className="brand-mark">Cursor Lab</span>
          <span className="hidden text-xs tracking-[0.18em] text-[var(--muted)] uppercase sm:inline">
            Hosted SDK
          </span>
        </div>
        {agentId ? (
          <span className="truncated rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1 font-mono text-[11px] text-[var(--muted)]">
            {agentId}
          </span>
        ) : (
          <span className="text-[11px] tracking-[0.14em] text-[var(--muted)] uppercase">
            Cloud agent
          </span>
        )}
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-4 sm:px-8">
        <AnimatePresence mode="popLayout">
          {empty ? (
            <motion.section
              key="hero"
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -12 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-1 flex-col justify-center pb-10 pt-8"
            >
              <p className="eyebrow">Cursor Hosted · Next.js · Vercel</p>
              <h1 className="hero-title">
                Ask a cloud agent.
                <br />
                Watch it think in place.
              </h1>
              <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[var(--soft)]">
                One field. Streamed replies. Follow-ups stay on the same hosted
                agent so context survives the round-trip.
              </p>
            </motion.section>
          ) : (
            <motion.section
              key="thread"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex-1 overflow-y-auto py-4"
            >
              <ul className="space-y-5">
                {messages.map((message) => (
                  <motion.li
                    key={message.id}
                    layout={!reduceMotion}
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    className={
                      message.role === "user" ? "text-right" : "text-left"
                    }
                  >
                    <div
                      className={
                        message.role === "user"
                          ? "ml-auto inline-block max-w-[92%] rounded-[22px] bg-[var(--user)] px-4 py-3 text-left text-[15px] leading-relaxed text-[var(--ink)]"
                          : "inline-block max-w-[94%] text-left"
                      }
                    >
                      {message.role === "assistant" && (
                        <div className="mb-2 flex items-center gap-2 text-[11px] tracking-[0.16em] text-[var(--muted)] uppercase">
                          <span className="assistant-dot" />
                          Agent
                          {message.meta ? (
                            <span className="normal-case tracking-normal text-[var(--faint)]">
                              · {message.meta}
                            </span>
                          ) : null}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--ink)]">
                        {message.content || (busy ? "…" : "")}
                      </p>
                    </div>
                  </motion.li>
                ))}
              </ul>
              <div ref={bottomRef} />
            </motion.section>
          )}
        </AnimatePresence>

        <form onSubmit={onSubmit} className="sticky bottom-0 z-20 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
          <motion.div
            layout={!reduceMotion}
            className="composer"
            animate={
              busy && !reduceMotion
                ? { boxShadow: ["0 0 0 1px var(--line)", "0 0 0 1px var(--accent-soft)", "0 0 0 1px var(--line)"] }
                : undefined
            }
            transition={busy ? { duration: 2.4, repeat: Infinity, ease: "easeInOut" } : undefined}
          >
            <div className="flex items-start gap-3 px-4 pt-3.5">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                rows={1}
                disabled={busy}
                placeholder={
                  empty
                    ? "Ask the hosted agent anything about this repo…"
                    : "Continue the conversation…"
                }
                className="max-h-40 min-h-[52px] flex-1 resize-none bg-transparent text-[16px] leading-relaxed text-[var(--ink)] outline-none placeholder:text-[var(--faint)] disabled:opacity-60"
              />
            </div>

            <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
              <div className="min-h-5 flex-1 truncate px-1 text-[12px] text-[var(--muted)]">
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="loader" aria-hidden />
                    {liveHint || "Working on Cursor Hosted…"}
                  </span>
                ) : liveHint ? (
                  <span className="text-[var(--accent)]">{liveHint}</span>
                ) : speech.supported ? (
                  <span>Voice works in Chrome / Safari on mobile</span>
                ) : (
                  <span>Type a prompt, Enter to send</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {speech.supported ? (
                  <button
                    type="button"
                    onClick={speech.toggle}
                    disabled={busy}
                    aria-pressed={speech.listening}
                    aria-label={speech.listening ? "Stop listening" : "Start voice input"}
                    className={`voice-btn ${speech.listening ? "is-live" : ""}`}
                  >
                    <MicIcon />
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  className="send-btn"
                >
                  {busy ? "Running" : "Send"}
                </button>
              </div>
            </div>
          </motion.div>

          {error ? (
            <p className="mt-3 px-1 text-[13px] text-[#d9796b]" role="alert">
              {error}
            </p>
          ) : (
            <p className="mt-3 px-1 text-[12px] text-[var(--faint)]">
              Requires <code className="text-[var(--muted)]">CURSOR_API_KEY</code>{" "}
              · Cloud agent clones{" "}
              <code className="text-[var(--muted)]">CURSOR_REPO_URL</code>
            </p>
          )}
        </form>
      </main>
    </div>
  );
}

function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3a3 3 0 0 0-3 3v6a3 3 0 1 0 6 0V6a3 3 0 0 0-3-3Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
