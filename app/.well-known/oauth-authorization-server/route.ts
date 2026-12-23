import { issuer } from "@/lib/assistants/service";

export const dynamic = "force-dynamic";
/** How an assistant's app asks for access (RFC 8414). */
export const GET = () =>
  Response.json({
    issuer: issuer(),
    authorization_endpoint: `${issuer()}/connect`,
    token_endpoint: `${issuer()}/api/oauth/token`,
    registration_endpoint: `${issuer()}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
  });
