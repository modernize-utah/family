import type { Context, Hono } from "hono";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TOO_LARGE } from "@/lib/agent-attachments";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { NotesService } from "@/server/notes/notes-service";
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

function noteInput(body: Record<string, unknown>) {
  return {
    title: typeof body.title === "string" ? body.title : "",
    body: typeof body.body === "string" ? body.body : "",
  };
}

export function registerNotesRoutes(app: Hono<Env>, notes: NotesService) {
  const handle =
    (run: (service: NotesService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      try {
        return await run(notes, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const id = (c: Ctx) => c.req.param("id") ?? "";
  const imageId = (c: Ctx) => c.req.param("imageId") ?? "";

  app.get(
    "/notes",
    handle(async (service, actor, c) => c.json({ notes: await service.list(actor) })),
  );

  app.post(
    "/notes",
    handle(async (service, actor, c) => c.json({ note: await service.create(actor, noteInput(await readObject(c))) }, 201)),
  );

  app.get(
    "/notes/:id",
    handle(async (service, actor, c) => c.json({ note: await service.get(actor, id(c)) })),
  );

  app.put(
    "/notes/:id",
    handle(async (service, actor, c) => c.json({ note: await service.update(actor, id(c), noteInput(await readObject(c))) })),
  );

  app.delete(
    "/notes/:id",
    handle(async (service, actor, c) => {
      await service.remove(actor, id(c));
      return c.body(null, 204);
    }),
  );

  app.post(
    "/notes/:id/images",
    handle(async (service, actor, c) => {
      if (Number(c.req.header("content-length") ?? 0) > ATTACHMENT_MAX_BYTES + 64 * 1024) {
        return c.json({ error: ATTACHMENT_TOO_LARGE }, 413);
      }
      const file = (await c.req.parseBody().catch(() => null))?.file;
      if (!(file instanceof File)) {
        throw new ValidationError("Choose an image to add.");
      }
      return c.json({ image: await service.addImage(actor, id(c), file) }, 201);
    }),
  );

  app.get(
    "/notes/:id/images/:imageId",
    handle((service, actor, c) => service.readImage(actor, id(c), imageId(c))),
  );

  app.delete(
    "/notes/:id/images/:imageId",
    handle(async (service, actor, c) => {
      await service.removeImage(actor, id(c), imageId(c));
      return c.body(null, 204);
    }),
  );
}
