import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { MAX_PALETTE_BYTES } from "@/lib/palette";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { PaletteService } from "@/server/palette/palette-service";
import { ValidationError } from "@/server/tenancy/errors";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

const limit = bodyLimit({
  maxSize: MAX_PALETTE_BYTES,
  onError: (c) => c.json({ error: "This palette is too large" }, 413),
});

const readBody = (c: Ctx): Promise<unknown> =>
  c.req.json().catch(() => {
    throw new ValidationError("invalid request");
  });

export function registerPaletteRoutes(app: Hono<Env>, palette: PaletteService | undefined) {
  const handle =
    (run: (service: PaletteService, actor: Actor, c: Ctx) => Promise<unknown>) =>
    async (c: Ctx) => {
      if (!palette) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return c.json(await run(palette, c.get("actor"), c));
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };

  app.get("/profile/palette", handle((service, actor) => service.get(actor)));
  app.patch("/profile/palette", limit, handle(async (service, actor, c) => service.update(actor, await readBody(c))));
  app.post(
    "/profile/palette/suggestions",
    limit,
    handle(async (service, actor, c) => service.suggest(actor, await readBody(c))),
  );
}
