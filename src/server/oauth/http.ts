import { getOAuthServer } from "@/server/composition";
import { OAuthError, type OAuthServer } from "@/server/oauth/server";

/** These endpoints never read cookies, so any origin may call them. */
export const OAUTH_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

export const preflight = () => new Response(null, { status: 204, headers: OAUTH_CORS });

const headers = { ...OAUTH_CORS, "Cache-Control": "no-store" };

export async function oauthEndpoint(run: (server: OAuthServer) => Promise<unknown>, status = 200) {
  const server = getOAuthServer();
  if (!server) {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers });
  }
  try {
    return Response.json((await run(server)) ?? {}, { status, headers });
  } catch (error) {
    if (error instanceof OAuthError) {
      return Response.json({ error: error.code, error_description: error.message }, { status: error.status, headers });
    }
    console.error("OAuth endpoint failed", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "server_error" }, { status: 500, headers });
  }
}

export async function formParams(request: Request) {
  const text = await request.text();
  if (text.length > 20_000) {
    throw new OAuthError("invalid_request", "Request is too large");
  }
  return new URLSearchParams(text);
}
