import { jsonError, readBody, withAgentSession } from "@/server/ai/route";
import { getOAuthServer } from "@/server/composition";
import { consentEligibility } from "@/server/oauth/consent";

export function POST(request: Request) {
  // Consent must come from this site's own page.
  if (!request.headers.get("origin")) {
    return jsonError("forbidden", 403);
  }
  return withAgentSession(request, async (actor) => {
    const server = getOAuthServer();
    if (!server) {
      return jsonError("unavailable", 503);
    }
    const body = (await readBody(request)) as { query?: unknown; approve?: unknown } | null;
    const check = await server.check(new URLSearchParams(typeof body?.query === "string" ? body.query : ""));
    if (!check.ok) {
      return jsonError(check.error, 400);
    }
    if (body?.approve !== true) {
      return { redirect: server.deny(check.request) };
    }
    const eligible = await consentEligibility(actor);
    if (!eligible.ok) {
      return jsonError(eligible.reason, 403);
    }
    return { redirect: await server.approve(check.request, eligible.userId) };
  });
}
