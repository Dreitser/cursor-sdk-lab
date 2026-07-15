import { formatAgentError, openCloudAgent } from "@/lib/cursor";
import type { ClientEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

type Body = {
  prompt?: string;
  agentId?: string | null;
};

function encode(event: ClientEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export async function POST(request: Request) {
  let body: Body;

  try {
    body = (await request.json()) as Body;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const prompt = body.prompt?.trim();
  if (!prompt) {
    return Response.json({ error: "Prompt is required." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ClientEvent) => {
        controller.enqueue(encoder.encode(encode(event)));
      };

      let disposed = false;
      const dispose = async (agent: Awaited<ReturnType<typeof openCloudAgent>>) => {
        if (disposed) return;
        disposed = true;
        try {
          await agent[Symbol.asyncDispose]();
        } catch {
          // ignore dispose races on aborted connections
        }
      };

      try {
        const agent = await openCloudAgent(body.agentId);
        send({ type: "agent", agentId: agent.agentId });

        const run = await agent.send(prompt);
        let assistantText = "";

        for await (const event of run.stream()) {
          if (request.signal.aborted) {
            if (run.supports("cancel")) {
              await run.cancel();
            }
            break;
          }

          switch (event.type) {
            case "status":
              send({ type: "status", status: String(event.status) });
              break;
            case "assistant":
              for (const block of event.message.content) {
                if (block.type === "text" && block.text) {
                  assistantText += block.text;
                  send({ type: "delta", text: block.text });
                }
              }
              break;
            case "tool_call":
              send({
                type: "tool",
                name: event.name ?? "tool",
                status: String(event.status ?? "running"),
              });
              break;
            default:
              break;
          }
        }

        const result = await run.wait();
        const finalText = result.result?.trim() || assistantText.trim();

        send({
          type: "done",
          result: finalText,
          status: result.status,
          durationMs: result.durationMs,
        });

        await dispose(agent);
      } catch (err) {
        const formatted = formatAgentError(err);
        send({
          type: "error",
          message: formatted.message,
          retryable: formatted.retryable,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
