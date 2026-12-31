import { getMobileAuthServer } from "@/server/mobile/auth";
import type { MobileAuthServer } from "@/server/mobile/server";
import { OAuthError } from "@/server/oauth/server";

export const NO_STORE = { "Cache-Control": "no-store" };

export async function mobileEndpoint(run: (server: MobileAuthServer) => Promise<unknown>): Promise<Response> {
  const server = getMobileAuthServer();
  if (!server) {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers: NO_STORE });
  }
  try {
    const result = await run(server);
    return result instanceof Response ? result : Response.json(result ?? {}, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof OAuthError) {
      return Response.json({ error: error.code, error_description: error.message }, { status: error.status, headers: NO_STORE });
    }
    console.error("Mobile auth endpoint failed", error instanceof Error ? error.name : "unknown error");
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
