# Cursor Lab

A compact Next.js demo of the [Cursor TypeScript SDK](https://cursor.com/docs/sdk/typescript) running on **Cursor Hosted** (cloud agents), ready for Vercel.

- Single composer input (keyboard + Web Speech voice on mobile browsers)
- Streaming status / tool / assistant deltas over SSE
- Multi-turn follow-ups via `Agent.resume` on the same cloud agent id
- Elegant, motion-aware UI focused on one conversation surface

## Setup

```bash
cp .env.example .env.local
# paste your CURSOR_API_KEY
npm install
npm run dev
```

Get an API key from [Cursor Dashboard → Integrations](https://cursor.com/dashboard/integrations).

| Variable | Required | Notes |
| --- | --- | --- |
| `CURSOR_API_KEY` | yes | User or service-account key |
| `CURSOR_REPO_URL` | no | Defaults to this repo |
| `CURSOR_REPO_REF` | no | Defaults to `main` |
| `CURSOR_MODEL` | no | Defaults to `composer-2.5` |

Cloud agents need a GitHub repo the Cursor account can clone. Point `CURSOR_REPO_URL` at any repo your key can access.

## Deploy on Vercel

1. Import `Dreitser/cursor-sdk-lab` in Vercel
2. Set the same env vars (at least `CURSOR_API_KEY`)
3. Use Node.js **22.x** (SDK requirement)
4. Deploy

Cloud runs can take longer than a short serverless window while the VM boots (`CREATING` → `RUNNING`). This app sets `maxDuration = 300` on the route — use a Vercel plan that allows that duration for reliable demos.

## How it works

```ts
await using agent = await Agent.create({
  apiKey: process.env.CURSOR_API_KEY!,
  model: { id: "composer-2.5" },
  cloud: {
    repos: [{ url: process.env.CURSOR_REPO_URL!, startingRef: "main" }],
  },
});

const run = await agent.send(prompt);
for await (const event of run.stream()) { /* SSE to the browser */ }
await run.wait();
```

Follow-ups send the previous `agentId` so the API calls `Agent.resume` instead of creating a new cloud session.

## Voice

The mic button uses the browser **Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`). It works well in Chrome (desktop + Android) and Safari on iOS. Unsupported browsers hide the control automatically.
