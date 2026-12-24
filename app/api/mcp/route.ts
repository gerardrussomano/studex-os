import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { isKnownOrigin } from "@/lib/assistants/constants";
import { RULES } from "@/lib/assistants/instructions";
import { authenticate, issuer } from "@/lib/assistants/service";
import { callTool, TOOLS } from "@/lib/assistants/tools";
import { clientIp } from "@/lib/http-client-ip";
import { doTool } from "@/lib/office/service";
import { OFFICE_TOOLS } from "@/lib/office/tools";
import { rateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

const INSTRUCTIONS = `${RULES}
After saving, give the link you get back.`;

const json = (body: object, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** The door for AI assistants (Model Context Protocol, streamable HTTP, no sessions). */
async function handle(req: Request) {
  if (!(await rateLimit(`mcp:ip:${await clientIp()}`, 600, 600)))
    return json({ error: "slow_down" }, 429, { "Retry-After": "600" });
  // Programs don't send an Origin; a page of someone else's website would.
  const origin = req.headers.get("origin");
  if (origin && origin !== issuer() && !isKnownOrigin(origin))
    return json({ error: "forbidden" }, 403);
  const me = await authenticate(req.headers.get("authorization"));
  if (!me)
    return json({ error: "unauthorized" }, 401, {
      "WWW-Authenticate": `Bearer resource_metadata="${issuer()}/.well-known/oauth-protected-resource/api/mcp"`,
    });

  const handler = createMcpHandler(
    () => {
      const server = new McpServer(
        { name: "studex-os", title: "Studex OS", version: "1.0.0" },
        { instructions: INSTRUCTIONS },
      );
      const own = me.kind === "claude" ? OFFICE_TOOLS : [];
      for (const t of [...TOOLS, ...own]) {
        if (t.write && !me.canWrite) continue;
        const forOffice = own.includes(t);
        server.registerTool(
          t.name,
          {
            title: t.title,
            description: t.description,
            inputSchema: t.input,
            annotations: {
              readOnlyHint: !t.write && !forOffice,
              destructiveHint: false,
              idempotentHint: !t.write && !forOffice,
              openWorldHint: false,
            },
          },
          async (args: unknown) => {
            const res = await (forOffice ? callTool : doTool)(t, args, me);
            return res.ok
              ? { content: [{ type: "text" as const, text: JSON.stringify(res.data) }] }
              : { isError: true, content: [{ type: "text" as const, text: res.error }] };
          },
        );
      }
      return server;
    },
    { onerror: () => {} },
  );
  return handler.fetch(req);
}
export { handle as DELETE, handle as GET, handle as POST };
