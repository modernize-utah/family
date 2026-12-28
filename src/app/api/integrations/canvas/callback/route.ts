import { NextResponse } from "next/server";
import { createCanvasService } from "@/server/canvas/canvas-service";
import { CANVAS_OAUTH_COOKIE } from "@/server/canvas/constants";
import { canvasOAuthCookie, readCanvasOAuthCookie, readCookieValue } from "@/server/canvas/oauth";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { runWithActingContext } from "@/server/auth/acting-context";
import { appOrigin } from "@/server/auth/origin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const settings = new URL("/settings/integrations", appOrigin());
  const fail = (reason: string) => {
    settings.searchParams.set("canvasError", reason);
    const response = NextResponse.redirect(settings);
    response.headers.append("Set-Cookie", canvasOAuthCookie(null));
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
  const cookie = readCanvasOAuthCookie(readCookieValue(request.headers.get("cookie"), CANVAS_OAUTH_COOKIE));
  if (!code || !state || !cookie) {
    return fail("state");
  }
  if (cookie.userId !== (actor.signedInUserId ?? actor.userId) && cookie.userId !== actor.userId) {
    return fail("session");
  }

  try {
    await runWithActingContext(actor, () =>
      createCanvasService().finishConnect({
        code,
        state,
        cookieState: cookie,
      }),
    );
    settings.searchParams.set("canvasConnected", "1");
    const response = NextResponse.redirect(settings);
    response.headers.append("Set-Cookie", canvasOAuthCookie(null));
    return response;
  } catch {
    return fail("connect");
  }
}
