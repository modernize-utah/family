import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { InterestsService } from "@/server/interests/interests-service";
import { ValidationError } from "@/server/tenancy/errors";
import type { InterestInput } from "@/lib/interests";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

async function readObject(c: Ctx): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("invalid request");
  }
  return body as Record<string, unknown>;
}

export function registerInterestsRoutes(app: Hono<Env>, interests: InterestsService | undefined) {
  const handle =
    (run: (service: InterestsService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!interests) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(interests, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const id = (c: Ctx) => c.req.param("id") ?? "";

  app.get(
    "/profile/interests",
    handle(async (service, actor, c) => c.json({ interests: await service.list(actor) })),
  );

  app.post(
    "/profile/interests",
    handle(async (service, actor, c) =>
      c.json({ interest: await service.create(actor, (await readObject(c)) as InterestInput) }, 201),
    ),
  );

  app.put(
    "/profile/interests/:id",
    handle(async (service, actor, c) =>
      c.json({ interest: await service.update(actor, id(c), (await readObject(c)) as Partial<InterestInput>) }),
    ),
  );

  app.delete(
    "/profile/interests/:id",
    handle(async (service, actor, c) => {
      await service.remove(actor, id(c));
      return c.body(null, 204);
    }),
  );
}
