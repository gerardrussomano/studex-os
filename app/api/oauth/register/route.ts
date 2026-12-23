import { z } from "zod";
import { isRedirectUri } from "@/lib/assistants/constants";
import { registerClient } from "@/lib/assistants/service";
import { clientIp } from "@/lib/http-client-ip";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  client_name: z.string().trim().max(200).optional(),
  redirect_uris: z.array(z.string().refine(isRedirectUri)).min(1).max(10),
});
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** An app introduces itself (RFC 7591). This gives no access: a founder has to approve it. */
export async function POST(req: Request) {
  if (!(await rateLimit(`oauth:register:${await clientIp()}`, 30, 3600)))
    return fail("slow_down", 429);
  const body = await req.text();
  if (body.length > 20_000) return fail("invalid_client_metadata");
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return fail("invalid_client_metadata");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success)
    return fail(
      parsed.error.issues.some((i) => i.path[0] === "redirect_uris")
        ? "invalid_redirect_uri"
        : "invalid_client_metadata",
    );
  // Letters, digits and simple punctuation: the name is shown to the founders.
  const name = (parsed.data.client_name ?? "").replace(/[^\p{L}\p{N} .,&()'-]/gu, "").slice(0, 60);
  const client = await registerClient({
    name: name.trim() || "?",
    redirectUris: parsed.data.redirect_uris,
  });
  return Response.json(
    {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
