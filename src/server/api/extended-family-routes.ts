import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { ExtendedFamilyService } from "@/server/extended-family/extended-family-service";
import type { ExtendedFamilyContactInput } from "@/server/extended-family/types";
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

export function registerExtendedFamilyRoutes(app: Hono<Env>, extendedFamily: ExtendedFamilyService | undefined) {
  const handle =
    (run: (service: ExtendedFamilyService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!extendedFamily) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(extendedFamily, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const familyId = (c: Ctx) => c.req.param("familyId") ?? "";
  const contactId = (c: Ctx) => c.req.param("contactId") ?? "";

  app.get(
    "/families/:familyId/extended-family",
    handle(async (service, actor, c) => c.json({ contacts: await service.listContacts(actor, familyId(c)) })),
  );

  app.post(
    "/families/:familyId/extended-family",
    handle(async (service, actor, c) =>
      c.json(
        { contact: await service.createContact(actor, familyId(c), (await readObject(c)) as ExtendedFamilyContactInput) },
        201,
      ),
    ),
  );

  app.get(
    "/families/:familyId/extended-family/:contactId",
    handle(async (service, actor, c) =>
      c.json({ contact: await service.getContact(actor, familyId(c), contactId(c)) }),
    ),
  );

  app.patch(
    "/families/:familyId/extended-family/:contactId",
    handle(async (service, actor, c) =>
      c.json({
        contact: await service.updateContact(
          actor,
          familyId(c),
          contactId(c),
          (await readObject(c)) as Partial<ExtendedFamilyContactInput>,
        ),
      }),
    ),
  );

  app.delete(
    "/families/:familyId/extended-family/:contactId",
    handle(async (service, actor, c) => {
      await service.removeContact(actor, familyId(c), contactId(c));
      return c.body(null, 204);
    }),
  );

  app.post(
    "/families/:familyId/extended-family/:contactId/invite",
    handle(async (service, actor, c) =>
      c.json({ contact: await service.inviteContact(actor, familyId(c), contactId(c)) }),
    ),
  );
}
