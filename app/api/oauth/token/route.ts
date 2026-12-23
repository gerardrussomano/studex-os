import { exchangeCode, isClient, mcpUrl, refresh } from "@/lib/assistants/service";
import { clientIp } from "@/lib/http-client-ip";
import { rateLimit } from "@/lib/rate-limit";

const answer = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });

/** Swaps an approval, or the previous refresh token, for new tokens. */
export async function POST(req: Request) {
  if (!(await rateLimit(`oauth:token:${await clientIp()}`, 300, 600)))
    return answer({ error: "slow_down" }, 429);
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/x-www-form-urlencoded"))
    return answer({ error: "invalid_request" }, 400);
  const body = await req.text();
  if (body.length > 20_000) return answer({ error: "invalid_request" }, 400);
  const p = new URLSearchParams(body);
  const get = (k: string) => p.get(k) ?? "";
  const clientId = get("client_id");
  // An app that is told so registers again.
  if (!(await isClient(clientId))) return answer({ error: "invalid_client" }, 401);
  if (get("resource") && get("resource").replace(/\/$/, "") !== mcpUrl())
    return answer({ error: "invalid_target" }, 400);
  const grant = get("grant_type");
  if (grant !== "authorization_code" && grant !== "refresh_token")
    return answer({ error: "unsupported_grant_type" }, 400);
  const tokens =
    grant === "refresh_token"
      ? await refresh({ token: get("refresh_token"), clientId })
      : await exchangeCode({
          code: get("code"),
          clientId,
          redirectUri: get("redirect_uri"),
          verifier: get("code_verifier"),
        });
  return tokens ? answer(tokens) : answer({ error: "invalid_grant" }, 400);
}
