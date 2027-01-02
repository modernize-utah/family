import { apiError } from "@/server/api/errors";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { hasDatabase } from "@/server/db/client";
import { playerCookie, readPlayerToken, requestIp } from "@/server/games/cookies";
import { createGamesService } from "@/server/games/games-service";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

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
    const games = createGamesService();
    const state = await games.publicState(code, readPlayerToken(request, code));
    return json({ state });
  });
}

export async function POST(request: Request, context: Context) {
  const { code } = await context.params;
  return respond(async () => {
    const games = createGamesService();
    const body = await readBody(request);
    const action = typeof body.action === "string" ? body.action : "";
    const token = readPlayerToken(request, code);
    const actor = await authenticateSessionActor(request);

    if (action === "join") {
      const joined = await games.join(code, {
        displayName: typeof body.displayName === "string" ? body.displayName : "",
        token,
        actor,
        ip: requestIp(request),
      });
      return json({ state: joined.state }, 200, playerCookie(code, joined.token));
    }
    if (action === "settings") {
      const state = await games.updateSettings(code, token, {
        clueSeconds: typeof body.clueSeconds === "number" ? body.clueSeconds : undefined,
        guessSeconds: typeof body.guessSeconds === "number" ? body.guessSeconds : undefined,
        hostControlsReveal: typeof body.hostControlsReveal === "boolean" ? body.hostControlsReveal : undefined,
      });
      return json({ state });
    }
    if (action === "start") {
      return json({ state: await games.start(code, token) });
    }
    if (action === "clue") {
      const state = await games.submitClue(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        clue: typeof body.clue === "string" ? body.clue : "",
        leftLabel: typeof body.leftLabel === "string" ? body.leftLabel : undefined,
        rightLabel: typeof body.rightLabel === "string" ? body.rightLabel : undefined,
        targetCenter: typeof body.targetCenter === "number" ? body.targetCenter : undefined,
      });
      return json({ state });
    }
    if (action === "guess") {
      const state = await games.submitGuess(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        center: typeof body.center === "number" ? body.center : 50,
        lock: body.lock === true,
      });
      return json({ state });
    }
    if (action === "reveal") {
      return json({
        state: await games.setRevealIndex(code, token, typeof body.index === "number" ? body.index : -1),
      });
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
        playerCookie(created.code, created.token),
      );
    }
    return json({ error: "invalid request" }, 400);
  });
}
