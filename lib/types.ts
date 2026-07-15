export type ChatRole = "user" | "assistant" | "status";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  meta?: string;
};

export type ClientEvent =
  | { type: "agent"; agentId: string }
  | { type: "status"; status: string }
  | { type: "tool"; name: string; status: string }
  | { type: "delta"; text: string }
  | { type: "done"; result: string; status: string; durationMs?: number }
  | { type: "error"; message: string; retryable?: boolean };
