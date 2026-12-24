import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

interface Block {
  type: string;
  text?: string;
  name?: string;
  input?: unknown;
  content?: unknown;
  is_error?: boolean;
}
export interface ClaudeRequest {
  headers: IncomingHttpHeaders;
  path: string;
  body: {
    model: string;
    system: string;
    tools: { name: string }[];
    messages: { role: string; content: string | Block[] }[];
  };
}
export interface ClaudeAnswer {
  status?: number;
  body: object;
}

const message = (content: object[], stop_reason: string): ClaudeAnswer => ({
  body: {
    id: `msg_${Math.random().toString(36).slice(2)}`,
    type: "message",
    role: "assistant",
    model: "stand-in",
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  },
});
export const says = (text: string) => message([{ type: "text", text }], "end_turn");
export const stopsWith = (reason: string) => message([], reason);
export const uses = (name: string, input: object) =>
  message(
    [{ type: "tool_use", id: `toolu_${Math.random().toString(36).slice(2)}`, name, input }],
    "tool_use",
  );
export const fails = (status: number, extra: object = {}): ClaudeAnswer => ({
  status,
  body: { type: "error", error: { type: "error", message: "no" }, ...extra },
});

/** A server that speaks the Messages API, so tests run the real SDK without calling Claude. */
export async function startFakeClaude(
  respond: (r: ClaudeRequest) => ClaudeAnswer | Promise<ClaudeAnswer>,
  port = 0,
) {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    const answer = await respond({ headers: req.headers, path: req.url ?? "", body });
    res.writeHead(answer.status ?? 200, { "content-type": "application/json" });
    res.end(JSON.stringify(answer.body));
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stop: () => new Promise((done) => server.close(done)),
  };
}

const later = (ms: number) => new Promise((done) => setTimeout(done, ms));
/**
 * A stand-in with a script, for the browser tests: asked for "tarea: X" it adds
 * the task X, slowly enough to see it work; anything else it answers.
 */
export async function scriptedClaude({ body }: ClaudeRequest): Promise<ClaudeAnswer> {
  const last = body.messages.at(-1)!.content;
  const [, founder] = /founder id ([0-9a-f-]{36})/.exec(body.system)!;
  if (Array.isArray(last) && last.some((b) => b.type === "tool_result")) {
    await later(3_500);
    return says("Hecho. La tarea está en tu lista.");
  }
  const title = /tarea: (.+)$/m.exec(JSON.stringify(last).replace(/"|\]|\}/g, ""))?.[1];
  await later(1_500);
  return title
    ? uses("create_task", {
        title,
        assigneeId: founder,
        dueDate: new Date().toISOString().slice(0, 10),
      })
    : says("Aquí estoy.");
}
