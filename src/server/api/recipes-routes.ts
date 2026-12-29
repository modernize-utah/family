import type { Context, Hono } from "hono";
import type { RecipeInput } from "@/lib/recipes";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { RecipesService } from "@/server/recipes/recipes-service";
import { ValidationError } from "@/server/tenancy/errors";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

async function readObject(c: Ctx): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("invalid request");
  }
  return body as Record<string, unknown>;
}

async function readFile(c: Ctx) {
  const body = await c.req.parseBody().catch(() => null);
  const file = body?.file;
  if (!(file instanceof File)) {
    throw new ValidationError("invalid request");
  }
  return { file };
}

export function registerRecipesRoutes(app: Hono<Env>, recipes: RecipesService | undefined) {
  const handle =
    (run: (service: RecipesService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!recipes) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(recipes, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const id = (c: Ctx) => c.req.param("id") ?? "";
  const uploadId = (c: Ctx) => c.req.param("uploadId") ?? "";

  app.get(
    "/recipes",
    handle(async (service, actor, c) => {
      const scope = c.req.query("scope");
      return c.json(
        await service.list(actor, {
          scope: scope === "family" || scope === "shared" ? scope : "all",
          query: c.req.query("query") ?? "",
        }),
      );
    }),
  );

  app.post(
    "/recipes",
    handle(async (service, actor, c) =>
      c.json({ recipe: await service.create(actor, (await readObject(c)) as RecipeInput) }, 201),
    ),
  );

  app.post(
    "/recipes/import/photos",
    handle(async (service, actor, c) => c.json(await service.stagePhoto(actor, await readFile(c)), 201)),
  );

  app.post(
    "/recipes/import/preview",
    handle(async (service, actor, c) => {
      const { url, photoTokens } = await readObject(c);
      if (typeof url === "string" && photoTokens === undefined) {
        return c.json({ preview: await service.preview(actor, { url }) });
      }
      if (Array.isArray(photoTokens) && url === undefined) {
        return c.json({ preview: await service.preview(actor, { photoTokens: photoTokens as string[] }) });
      }
      throw new ValidationError("Provide a recipe URL or photos");
    }),
  );

  app.get(
    "/recipes/import/uploads/:uploadId",
    handle(async (service, actor, c) => c.json({ photos: await service.listUploadPhotos(actor, uploadId(c)) })),
  );
  app.post(
    "/recipes/import/uploads/:uploadId",
    handle(async (service, actor, c) =>
      c.json({ photos: await service.addUploadPhoto(actor, uploadId(c), await readFile(c)) }, 201),
    ),
  );
  app.delete(
    "/recipes/import/uploads/:uploadId",
    handle(async (service, actor, c) => {
      await service.clearUploadPhotos(actor, uploadId(c));
      return c.body(null, 204);
    }),
  );

  app.get(
    "/recipes/:id",
    handle(async (service, actor, c) => c.json({ recipe: await service.get(actor, id(c)) })),
  );
  app.put(
    "/recipes/:id",
    handle(async (service, actor, c) =>
      c.json({ recipe: await service.update(actor, id(c), (await readObject(c)) as RecipeInput) }),
    ),
  );
  app.patch(
    "/recipes/:id",
    handle(async (service, actor, c) =>
      c.json({ recipe: await service.setVisibility(actor, id(c), (await readObject(c)).visibility) }),
    ),
  );
  app.delete(
    "/recipes/:id",
    handle(async (service, actor, c) => {
      await service.remove(actor, id(c));
      return c.body(null, 204);
    }),
  );
  app.post(
    "/recipes/:id/image",
    handle(async (service, actor, c) => c.json({ recipe: await service.setImage(actor, id(c), await readFile(c)) })),
  );
  app.delete(
    "/recipes/:id/image",
    handle(async (service, actor, c) => c.json({ recipe: await service.removeImage(actor, id(c)) })),
  );
}
