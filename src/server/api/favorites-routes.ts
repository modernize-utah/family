import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import { ValidationError } from "@/server/tenancy/errors";
import type { FavoriteInput } from "@/lib/favorites";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

async function readObject(c: Ctx): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("invalid request");
  }
  return body as Record<string, unknown>;
}

export function registerFavoritesRoutes(app: Hono<Env>, favorites: FavoritesService | undefined) {
  const handle =
    (run: (service: FavoritesService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!favorites) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(favorites, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const id = (c: Ctx) => c.req.param("id") ?? "";
  const itemId = (c: Ctx) => c.req.param("itemId") ?? "";

  app.get(
    "/profile/favorites",
    handle(async (service, actor, c) => c.json({ favorites: await service.list(actor) })),
  );

  app.post(
    "/profile/favorites",
    handle(async (service, actor, c) =>
      c.json({ favorite: await service.create(actor, (await readObject(c)) as FavoriteInput) }, 201),
    ),
  );

  app.put(
    "/profile/favorites/:id",
    handle(async (service, actor, c) => {
      const body = await readObject(c);
      if (typeof body.title !== "string" || !Array.isArray(body.likes) || !Array.isArray(body.dislikes)) {
        throw new ValidationError("invalid request");
      }
      return c.json({ favorite: await service.update(actor, id(c), body as Partial<FavoriteInput>) });
    }),
  );

  app.patch(
    "/profile/favorites/:id",
    handle(async (service, actor, c) => {
      const { retired } = await readObject(c);
      if (typeof retired !== "boolean") {
        throw new ValidationError("invalid request");
      }
      return c.json({ favorite: await service.setRetired(actor, id(c), retired) });
    }),
  );

  app.delete(
    "/profile/favorites/:id",
    handle(async (service, actor, c) => {
      await service.remove(actor, id(c));
      return c.body(null, 204);
    }),
  );

  app.post(
    "/profile/favorites/:id/items/:itemId/image",
    handle(async (service, actor, c) => {
      const body = await c.req.parseBody().catch(() => null);
      const file = body?.file;
      if (!(file instanceof File)) {
        throw new ValidationError("invalid request");
      }
      return c.json({ favorite: await service.setImage(actor, id(c), itemId(c), { file }) });
    }),
  );

  app.delete(
    "/profile/favorites/:id/items/:itemId/image",
    handle(async (service, actor, c) =>
      c.json({ favorite: await service.removeImage(actor, id(c), itemId(c)) }),
    ),
  );
}
