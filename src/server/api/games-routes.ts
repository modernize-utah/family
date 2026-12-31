import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { GamesService } from "@/server/games/games-service";
import { playerCookie } from "@/server/games/cookies";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

export function registerGamesRoutes(app: Hono<Env>, games: GamesService | undefined) {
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
    "/games/mindreader/scores",
    handle(async (service, actor, c) => c.json(await service.scores(actor))),
  );
}
