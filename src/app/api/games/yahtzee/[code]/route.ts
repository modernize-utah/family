import { apiError } from "@/server/api/errors";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { hasDatabase } from "@/server/db/client";
import { playerCookie, readPlayerToken, requestIp } from "@/server/games/cookies";
import { createYahtzeeService } from "@/server/games/yahtzee-service";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const COOKIE_PREFIX = "yz";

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
    const games = createYahtzeeService();
    const state = await games.publicState(code, readPlayerToken(request, code, COOKIE_PREFIX));
    return json({ state });
  });
}

export async function POST(request: Request, context: Context) {
  const { code } = await context.params;
  return respond(async () => {
    const games = createYahtzeeService();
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
      return json(
        { state: joined.state },
        200,
        joined.token ? playerCookie(code, joined.token, COOKIE_PREFIX) : undefined,
      );
    }
    if (action === "add-member") {
      const state = await games.addMember(code, token, {
        personId: typeof body.personId === "string" ? body.personId : undefined,
        displayName: typeof body.displayName === "string" ? body.displayName : undefined,
      });
      return json({ state });
    }
    if (action === "remove-player") {
      const state = await games.removePlayer(code, token, typeof body.playerId === "string" ? body.playerId : "");
      return json({ state });
    }
    if (action === "rename") {
      const state = await games.renamePlayer(
        code,
        token,
        typeof body.playerId === "string" ? body.playerId : "",
        typeof body.displayName === "string" ? body.displayName : "",
      );
      return json({ state });
    }
    if (action === "reorder") {
      const playerIds = Array.isArray(body.playerIds)
        ? body.playerIds.filter((id): id is string => typeof id === "string")
        : [];
      const state = await games.reorderPlayers(code, token, playerIds);
      return json({ state });
    }
    if (action === "score") {
      const value = body.value === null ? null : typeof body.value === "number" ? body.value : Number.NaN;
      const state = await games.setScore(code, token, {
        playerId: typeof body.playerId === "string" ? body.playerId : "",
        category: typeof body.category === "string" ? body.category : "",
        value,
      });
      return json({ state });
    }
    if (action === "stop") {
      return json(await games.stop(code, token));
    }
    if (action === "finish") {
      return json({ state: await games.finish(code, token) });
    }
    return json({ error: "invalid request" }, 400);
  });
}
