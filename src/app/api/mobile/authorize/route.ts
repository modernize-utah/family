import { jsonError, readBody, withAgentSession } from "@/server/ai/route";
import { signedInUserId } from "@/server/auth/actor";
import { mobileEndpoint } from "@/server/mobile/http";

export function POST(request: Request) {
  // Approval must come from this site's own page, in a browser session.
  if (!request.headers.get("origin")) {
    return jsonError("forbidden", 403);
  }
  return withAgentSession(request, async (actor) =>
    mobileEndpoint(async (server) => {
      const body = (await readBody(request)) as { query?: unknown; approve?: unknown } | null;
      const check = server.check(new URLSearchParams(typeof body?.query === "string" ? body.query : ""));
      if (!check.ok) {
        return jsonError(check.error, 400);
      }
      // The app always signs in as the account owner, even if the browser is switched to another member.
      const userId = signedInUserId(actor);
      return {
        redirect: body?.approve === true && userId ? await server.approve(check.request, userId) : server.deny(check.request),
      };
    }),
  );
}
