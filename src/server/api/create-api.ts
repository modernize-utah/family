import { Hono } from "hono";
import { z } from "zod";
import type { Actor } from "@/server/auth/actor";
import type { NotesService } from "@/server/notes/notes-service";
import { ValidationError } from "@/server/tenancy/errors";

type ApiEnv = {
  Variables: {
    actor: Actor;
  };
};

const noteInput = z.object({
  title: z.string(),
  body: z.string().default(""),
});

export function createApi(deps: {
  authenticate: (request: Request) => Promise<Actor | null>;
  notes: NotesService;
}) {
  const app = new Hono<ApiEnv>().basePath("/api/v1");

  app.use("*", async (c, next) => {
    const actor = await deps.authenticate(c.req.raw);
    if (!actor) {
      return c.json({ error: "unauthorized" }, 401);
    }
    c.set("actor", actor);
    await next();
  });

  app.get("/notes", async (c) => {
    const notes = await deps.notes.list(c.get("actor"));
    return c.json({ notes });
  });

  app.post("/notes", async (c) => {
    const parsed = noteInput.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const note = await deps.notes.create(c.get("actor"), parsed.data);
      return c.json({ note }, 201);
    } catch (error) {
      if (error instanceof ValidationError) {
        return c.json({ error: error.message }, 400);
      }
      throw error;
    }
  });

  return app;
}
