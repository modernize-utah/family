import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { GamesService } from "@/server/games/games-service";
import type { KnowMeService } from "@/server/games/know-me-service";
import type { FitwordService } from "@/server/games/fitword-service";
import type { YahtzeeService } from "@/server/games/yahtzee-service";
import { playerCookie } from "@/server/games/cookies";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

export function registerGamesRoutes(
  app: Hono<Env>,
  games: GamesService | undefined,
  knowMe?: KnowMeService,
  fitword?: FitwordService,
  yahtzee?: YahtzeeService,
) {
  const handle =
    (run: (service: GamesService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!games) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(games, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };

  app.post(
    "/games/mindreader",
    handle(async (service, actor, c) => {
      const created = await service.createMindreader(actor);
      c.header("Set-Cookie", playerCookie(created.code, created.token));
      return c.json({ code: created.code, path: created.path, url: created.url, state: created.state }, 201);
    }),
  );

  app.get(
    "/games/open",
    handle(async (service, actor, c) => c.json(await service.listOpen(actor))),
  );

  app.post(
    "/games/:gameId/stop",
    handle(async (service, actor, c) => c.json(await service.stopOpen(actor, c.req.param("gameId") ?? ""))),
  );

  app.get(
    "/games/mindreader/scores",
    handle(async (service, actor, c) => c.json(await service.scores(actor))),
  );

  const knowMeHandle =
    (run: (service: KnowMeService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!knowMe) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(knowMe, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };

  app.post(
    "/games/know-me",
    knowMeHandle(async (service, actor, c) => {
      const created = await service.createKnowMe(actor);
      c.header("Set-Cookie", playerCookie(created.code, created.token, "km"));
      return c.json({ code: created.code, path: created.path, url: created.url, state: created.state }, 201);
    }),
  );

  app.get(
    "/games/know-me/scores",
    knowMeHandle(async (service, actor, c) => c.json(await service.scores(actor))),
  );

  const fitwordHandle =
    (run: (service: FitwordService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!fitword) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(fitword, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };

  app.post(
    "/games/fitword",
    fitwordHandle(async (service, actor, c) => {
      const created = await service.createFitword(actor);
      c.header("Set-Cookie", playerCookie(created.code, created.token, "fw"));
      return c.json({ code: created.code, path: created.path, url: created.url, state: created.state }, 201);
    }),
  );

  app.get(
    "/games/fitword/scores",
    fitwordHandle(async (service, actor, c) => c.json(await service.scores(actor))),
  );

  const yahtzeeHandle =
    (run: (service: YahtzeeService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!yahtzee) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(yahtzee, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };

  app.post(
    "/games/yahtzee",
    yahtzeeHandle(async (service, actor, c) => {
      const body = (await c.req.json().catch(() => ({}))) as { mode?: unknown };
      const created = await service.createYahtzee(actor, typeof body.mode === "string" ? body.mode : "");
      c.header("Set-Cookie", playerCookie(created.code, created.token, "yz"));
      return c.json({ code: created.code, path: created.path, url: created.url, state: created.state }, 201);
    }),
  );

  app.get(
    "/games/yahtzee/scores",
    yahtzeeHandle(async (service, actor, c) => c.json(await service.scores(actor))),
  );
}
