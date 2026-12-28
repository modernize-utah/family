import { NextResponse } from "next/server";
import { createTasksService } from "@/server/tasks/tasks-service";
import { GOOGLE_TASKS_OAUTH_COOKIE } from "@/server/tasks/constants";
import {
  googleTasksOAuthCookie,
  readCookieValue,
  readGoogleTasksOAuthCookie,
} from "@/server/tasks/google-oauth";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { runWithActingContext } from "@/server/auth/acting-context";
import { appOrigin } from "@/server/auth/origin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const settings = new URL("/settings/integrations", appOrigin());
  const fail = (reason: string) => {
    settings.searchParams.set("tasksError", reason);
    const response = NextResponse.redirect(settings);
    response.headers.append("Set-Cookie", googleTasksOAuthCookie(null));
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
  const cookie = readGoogleTasksOAuthCookie(readCookieValue(request.headers.get("cookie"), GOOGLE_TASKS_OAUTH_COOKIE));
  if (!code || !state || !cookie) {
    return fail("state");
  }
  if (cookie.userId !== (actor.signedInUserId ?? actor.userId) && cookie.userId !== actor.userId) {
    return fail("session");
  }

  try {
    await runWithActingContext(actor, () =>
      createTasksService().finishConnect({
        code,
        state,
        cookieState: cookie,
      }),
    );
    settings.searchParams.set("tasksConnected", "1");
    const response = NextResponse.redirect(settings);
    response.headers.append("Set-Cookie", googleTasksOAuthCookie(null));
    return response;
  } catch {
    return fail("connect");
  }
}
