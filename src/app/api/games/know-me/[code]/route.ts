import { apiError } from "@/server/api/errors";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { hasDatabase } from "@/server/db/client";
import { playerCookie, readPlayerToken, requestIp } from "@/server/games/cookies";
import { createKnowMeService } from "@/server/games/know-me-service";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const COOKIE_PREFIX = "km";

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
    const games = createKnowMeService();
    const state = await games.publicState(code, readPlayerToken(request, code, COOKIE_PREFIX));
    return json({ state });
  });
}

export async function POST(request: Request, context: Context) {
  const { code } = await context.params;
  return respond(async () => {
    const games = createKnowMeService();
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
        answerSeconds: typeof body.answerSeconds === "number" ? body.answerSeconds : undefined,
        guessSeconds: typeof body.guessSeconds === "number" ? body.guessSeconds : undefined,
        round2Format: typeof body.round2Format === "string" ? body.round2Format : undefined,
        decoySource: typeof body.decoySource === "string" ? body.decoySource : undefined,
      });
      return json({ state });
    }
    if (action === "start") {
      return json({ state: await games.start(code, token) });
    }
    if (action === "answer" || action === "answers") {
      const rawAnswers = Array.isArray(body.answers) ? body.answers : [body];
      const answers = rawAnswers.map((item) => {
        const row = item && typeof item === "object" && !Array.isArray(item) ? (item as Record<string, unknown>) : {};
        return {
          promptId: typeof row.promptId === "string" ? row.promptId : "",
          text: typeof row.text === "string" ? row.text : undefined,
          decoys: Array.isArray(row.decoys) ? row.decoys.filter((decoy): decoy is string => typeof decoy === "string") : undefined,
          scaleValue: typeof row.scaleValue === "number" ? row.scaleValue : undefined,
          pickedPlayerId: typeof row.pickedPlayerId === "string" ? row.pickedPlayerId : undefined,
        };
      });
      const state = await games.submitAnswers(code, token, answers);
      return json({ state });
    }
    if (action === "guess") {
      const state = await games.submitGuess(code, token, {
        promptId: typeof body.promptId === "string" ? body.promptId : "",
        choiceText: typeof body.choiceText === "string" ? body.choiceText : undefined,
        pickedPlayerId: typeof body.pickedPlayerId === "string" ? body.pickedPlayerId : undefined,
        targetPlayerId: typeof body.targetPlayerId === "string" ? body.targetPlayerId : undefined,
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
