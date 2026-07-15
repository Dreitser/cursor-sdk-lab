import { Agent, CursorAgentError } from "@cursor/sdk";

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing ${name}. Add it to .env.local (local) or Vercel env vars.`);
  }
  return value;
}

export function getCloudConfig() {
  const apiKey = requireEnv("CURSOR_API_KEY");
  const repoUrl =
    process.env.CURSOR_REPO_URL?.trim() ||
    "https://github.com/Dreitser/cursor-sdk-lab";
  const startingRef = process.env.CURSOR_REPO_REF?.trim() || "main";
  const modelId = process.env.CURSOR_MODEL?.trim() || "composer-2.5";

  return {
    apiKey,
    modelId,
    repoUrl,
    startingRef,
  };
}

export async function openCloudAgent(agentId?: string | null) {
  const { apiKey, modelId, repoUrl, startingRef } = getCloudConfig();

  if (agentId) {
    return Agent.resume(agentId, { apiKey });
  }

  return Agent.create({
    apiKey,
    model: { id: modelId },
    cloud: {
      repos: [{ url: repoUrl, startingRef }],
    },
  });
}

export function formatAgentError(err: unknown): {
  message: string;
  retryable?: boolean;
} {
  if (err instanceof CursorAgentError) {
    return { message: err.message, retryable: err.isRetryable };
  }
  if (err instanceof Error) {
    return { message: err.message };
  }
  return { message: "Unexpected error talking to Cursor Hosted." };
}
