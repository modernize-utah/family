import { apiError } from "@/server/api/errors";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { hasDatabase } from "@/server/db/client";
import { playerCookie, readPlayerToken, requestIp } from "@/server/games/cookies";
import { createFitwordService } from "@/server/games/fitword-service";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const COOKIE_PREFIX = "fw";

type Context = { params: Promise<{ code: string }> };

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (!raw) {
    return {};
  }
  if (raw.length > 10_000) {
    throw new Error("invalid request");
  }
  const body: unknown = JSON.parse(raw);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("invalid request");
  }
  return body as Record<string, unknown>;
}

function json(body: object, status = 200, cookie?: string) {
  const headers = new Headers(HEADERS);
  if (cookie) {
    headers.set("Set-Cookie", cookie);
  }
  return Response.json(body, { status, headers });
}

async function respond(run: () => Promise<Response>) {
  if (!hasDatabase()) {
    return json({ error: "database is not configured" }, 503);
  }
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message === "invalid request") {
      return json({ error: "invalid request" }, 400);
    }
    const mapped = apiError(error);
    if (!mapped) {
      throw error;
    }
    return json(mapped.body, mapped.status);
  }
}

export async function GET(request: Request, context: Context) {
  const { code } = await context.params;
  return respond(async () => {
    const games = createFitwordService();
    const state = await games.publicState(code, readPlayerToken(request, code, COOKIE_PREFIX));
    return json({ state });
  });
}

export async function POST(request: Request, context: Context) {
  const { code } = await context.params;
  return respond(async () => {
    const games = createFitwordService();
    const body = await readBody(request);
    const action = typeof body.action === "string" ? body.action : "";
    const token = readPlayerToken(request, code, COOKIE_PREFIX);
    const actor = await authenticateSessionActor(request);

    if (action === "join") {
      const joined = await games.join(code, {
        displayName: typeof body.displayName === "string" ? body.displayName : "",
        token,
        actor,
        ip: requestIp(request),
      });
      return json({ state: joined.state }, 200, playerCookie(code, joined.token, COOKIE_PREFIX));
    }
    if (action === "settings") {
      const state = await games.updateSettings(code, token, {
        writeSeconds: typeof body.writeSeconds === "number" ? body.writeSeconds : undefined,
        voteSeconds: typeof body.voteSeconds === "number" ? body.voteSeconds : undefined,
        round3Variant: typeof body.round3Variant === "string" ? body.round3Variant : undefined,
      });
      return json({ state });
    }
    if (action === "start") {
      return json({ state: await games.start(code, token) });
    }
    if (action === "write") {
      const state = await games.submitWrite(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        word: typeof body.word === "string" ? body.word : undefined,
        adjective1: typeof body.adjective1 === "string" ? body.adjective1 : undefined,
        adjective2: typeof body.adjective2 === "string" ? body.adjective2 : undefined,
        adjective3: typeof body.adjective3 === "string" ? body.adjective3 : undefined,
      });
      return json({ state });
    }
    if (action === "answer") {
      const state = await games.submitAnswer(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        word: typeof body.word === "string" ? body.word : "",
      });
      return json({ state });
    }
    if (action === "vote") {
      const state = await games.submitVote(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        answerId: typeof body.answerId === "string" ? body.answerId : "",
      });
      return json({ state });
    }
    if (action === "identify") {
      const state = await games.submitIdentify(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        answerId: typeof body.answerId === "string" ? body.answerId : "",
        pickedPlayerId: typeof body.pickedPlayerId === "string" ? body.pickedPlayerId : "",
      });
      return json({ state });
    }
    if (action === "advance") {
      return json({ state: await games.advance(code, token) });
    }
    if (action === "stop") {
      return json(await games.stop(code, token));
    }
    if (action === "rematch") {
      const created = await games.rematch(code, token, actor);
      return json(
        { code: created.code, path: created.path, url: created.url, state: created.state },
        200,
        playerCookie(created.code, created.token, COOKIE_PREFIX),
      );
    }
    return json({ error: "invalid request" }, 400);
  });
}
