import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

export interface Start {
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
}
export const SESSION = "https://claude.ai/code/session_stand_in";

/** Stands in for the address that starts a scheduled task. Nobody starts a real one from a test. */
export async function fakeClaudeTasks(status: () => number = () => 200) {
  const starts: Start[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    starts.push({ path: req.url ?? "", headers: req.headers, body });
    const code = status();
    res.writeHead(code, { "content-type": "application/json" });
    res.end(
      JSON.stringify(
        code === 200
          ? { type: "routine_fire", claude_code_session_id: "x", claude_code_session_url: SESSION }
          : { type: "error", error: { type: "error", message: "no" } },
      ),
    );
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    starts,
    stop: () => new Promise((done) => server.close(done)),
  };
}
