import type { Context, Hono } from "hono";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TOO_LARGE } from "@/lib/agent-attachments";
import type { MilestoneInput } from "@/lib/milestones";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { MilestonesService } from "@/server/milestones/milestones-service";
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

export function registerMilestonesRoutes(app: Hono<Env>, milestones: MilestonesService | undefined) {
  const handle =
    (run: (service: MilestonesService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!milestones) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(milestones, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const id = (c: Ctx) => c.req.param("id") ?? "";
  const attachmentId = (c: Ctx) => c.req.param("attachmentId") ?? "";

  app.get(
    "/profile/milestones",
    handle(async (service, actor, c) => c.json(await service.list(actor, { personId: c.req.query("personId") }))),
  );

  app.post(
    "/profile/milestones",
    handle(async (service, actor, c) =>
      c.json({ milestone: await service.create(actor, (await readObject(c)) as MilestoneInput) }, 201),
    ),
  );

  app.get(
    "/profile/milestones/:id",
    handle(async (service, actor, c) => c.json({ milestone: await service.get(actor, id(c)) })),
  );

  app.put(
    "/profile/milestones/:id",
    handle(async (service, actor, c) =>
      c.json({ milestone: await service.update(actor, id(c), (await readObject(c)) as Partial<MilestoneInput>) }),
    ),
  );

  app.delete(
    "/profile/milestones/:id",
    handle(async (service, actor, c) => {
      await service.remove(actor, id(c));
      return c.body(null, 204);
    }),
  );

  app.post(
    "/profile/milestones/:id/attachments",
    handle(async (service, actor, c) => {
      if (Number(c.req.header("content-length") ?? 0) > ATTACHMENT_MAX_BYTES + 64 * 1024) {
        return c.json({ error: ATTACHMENT_TOO_LARGE }, 413);
      }
      const file = (await c.req.parseBody().catch(() => null))?.file;
      if (!(file instanceof File)) {
        throw new ValidationError("Choose a file to attach.");
      }
      return c.json({ attachment: await service.addAttachment(actor, id(c), file) }, 201);
    }),
  );

  app.get(
    "/profile/milestones/:id/attachments/:attachmentId",
    handle((service, actor, c) => service.readAttachment(actor, id(c), attachmentId(c))),
  );

  app.delete(
    "/profile/milestones/:id/attachments/:attachmentId",
    handle(async (service, actor, c) => {
      await service.removeAttachment(actor, id(c), attachmentId(c));
      return c.body(null, 204);
    }),
  );
}
