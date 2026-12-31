import { z } from "zod";
import { cookieMutationAllowed } from "@/server/auth/origin";
import { actingPersonCookie } from "@/server/auth/proxy-cookie";
import { createWebSession, WEB_SESSION_SECONDS } from "@/server/db/mobile-auth-records";
import { mobileEndpoint, NO_STORE } from "@/server/mobile/http";
import { sessionTokenFromCookie } from "@/server/push/route";

const schema = z.object({
  code: z.string().max(200),
  verifier: z.string().max(200),
  redirectUri: z.string().max(500),
});

/** Exchanges a one-time code for a web session cookie inside the wrapper's web view. */
export function POST(request: Request) {
  if (!request.headers.get("origin") || !cookieMutationAllowed(request)) {
    return Response.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  return mobileEndpoint(async (server) => {
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
    }
    const { code, verifier, redirectUri } = parsed.data;
    const userId = await server.exchangeForWebSession(code, verifier, redirectUri);
    const token = await createWebSession(userId, sessionTokenFromCookie(request.headers.get("cookie")));
    const secure = process.env.NODE_ENV === "production";
    const headers = new Headers(NO_STORE);
    headers.append(
      "Set-Cookie",
      `${secure ? "__Secure-" : ""}authjs.session-token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${WEB_SESSION_SECONDS}${secure ? "; Secure" : ""}`,
    );
    headers.append("Set-Cookie", actingPersonCookie(null));
    return new Response(null, { status: 204, headers });
  });
}
