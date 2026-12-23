import { issuer, mcpUrl } from "@/lib/assistants/service";

export const dynamic = "force-dynamic";
/** Tells an assistant's app who gives access to /api/mcp (RFC 9728). */
export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const path = (await params).path?.join("/");
  if (path && path !== "api/mcp") return new Response(null, { status: 404 });
  return Response.json({
    resource: mcpUrl(),
    resource_name: "Studex OS",
    authorization_servers: [issuer()],
    bearer_methods_supported: ["header"],
  });
}
