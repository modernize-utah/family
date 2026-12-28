import { NextResponse } from "next/server";
import { createCalendarService } from "@/server/calendar/calendar-service";
import { GOOGLE_OAUTH_COOKIE } from "@/server/calendar/constants";
import { googleOAuthCookie, readCookieValue, readGoogleOAuthCookie } from "@/server/calendar/google-oauth";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { runWithActingContext } from "@/server/auth/acting-context";
import { appOrigin } from "@/server/auth/origin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const settings = new URL("/settings/integrations", appOrigin());
  const fail = (reason: string) => {
    settings.searchParams.set("error", reason);
    const response = NextResponse.redirect(settings);
    response.headers.append("Set-Cookie", googleOAuthCookie(null));
    return response;
  };

  const actor = await authenticateSessionActor(request);
  if (!actor) {
    return fail("signin");
  }
  const error = url.searchParams.get("error");
  if (error) {
    return fail("denied");
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = readGoogleOAuthCookie(readCookieValue(request.headers.get("cookie"), GOOGLE_OAUTH_COOKIE));
  if (!code || !state || !cookie) {
    return fail("state");
  }
  if (cookie.userId !== (actor.signedInUserId ?? actor.userId) && cookie.userId !== actor.userId) {
    return fail("session");
  }

  try {
    await runWithActingContext(actor, () =>
      createCalendarService().finishConnect({
        code,
        state,
        cookieState: cookie,
      }),
    );
    settings.searchParams.set("connected", "1");
    const response = NextResponse.redirect(settings);
    response.headers.append("Set-Cookie", googleOAuthCookie(null));
    return response;
  } catch {
    return fail("connect");
  }
}
