import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { ContactsService } from "@/server/contacts/contacts-service";
import type { AddressInput } from "@/lib/addresses";
import type { EmergencyContactInput } from "@/server/contacts/types";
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

export function registerContactsRoutes(app: Hono<Env>, contacts: ContactsService | undefined) {
  const handle =
    (run: (service: ContactsService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!contacts) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(contacts, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const familyId = (c: Ctx) => c.req.param("familyId") ?? "";
  const personId = (c: Ctx) => c.req.param("personId") ?? "";
  const contactId = (c: Ctx) => c.req.param("contactId") ?? "";
  const addressId = (c: Ctx) => c.req.param("addressId") ?? "";

  app.get(
    "/families/:familyId/emergency-contacts",
    handle(async (service, actor, c) => c.json({ contacts: await service.listContacts(actor, familyId(c)) })),
  );

  app.post(
    "/families/:familyId/emergency-contacts",
    handle(async (service, actor, c) =>
      c.json({ contact: await service.createContact(actor, familyId(c), (await readObject(c)) as EmergencyContactInput) }, 201),
    ),
  );

  app.get(
    "/families/:familyId/emergency-contacts/:contactId",
    handle(async (service, actor, c) =>
      c.json({ contact: await service.getContact(actor, familyId(c), contactId(c)) }),
    ),
  );

  app.patch(
    "/families/:familyId/emergency-contacts/:contactId",
    handle(async (service, actor, c) =>
      c.json({
        contact: await service.updateContact(
          actor,
          familyId(c),
          contactId(c),
          (await readObject(c)) as Partial<EmergencyContactInput>,
        ),
      }),
    ),
  );

  app.delete(
    "/families/:familyId/emergency-contacts/:contactId",
    handle(async (service, actor, c) => {
      await service.removeContact(actor, familyId(c), contactId(c));
      return c.body(null, 204);
    }),
  );

  app.post(
    "/families/:familyId/emergency-contacts/:contactId/invite",
    handle(async (service, actor, c) =>
      c.json({ contact: await service.inviteContact(actor, familyId(c), contactId(c)) }),
    ),
  );

  app.get(
    "/profile/addresses",
    handle(async (service, actor, c) => c.json({ addresses: await service.listOwnAddresses(actor) })),
  );

  app.post(
    "/profile/addresses",
    handle(async (service, actor, c) =>
      c.json({ address: await service.createOwnAddress(actor, (await readObject(c)) as AddressInput) }, 201),
    ),
  );

  app.patch(
    "/profile/addresses/:addressId",
    handle(async (service, actor, c) =>
      c.json({ address: await service.updateOwnAddress(actor, addressId(c), (await readObject(c)) as AddressInput) }),
    ),
  );

  app.delete(
    "/profile/addresses/:addressId",
    handle(async (service, actor, c) => {
      await service.removeOwnAddress(actor, addressId(c));
      return c.body(null, 204);
    }),
  );

  app.get(
    "/families/:familyId/addresses",
    handle(async (service, actor, c) => c.json({ addresses: await service.listFamilyAddresses(actor, familyId(c)) })),
  );

  app.get(
    "/families/:familyId/members/:personId/addresses",
    handle(async (service, actor, c) =>
      c.json({ addresses: await service.listPersonAddresses(actor, familyId(c), personId(c)) }),
    ),
  );

  app.post(
    "/families/:familyId/members/:personId/addresses",
    handle(async (service, actor, c) =>
      c.json(
        {
          address: await service.createPersonAddress(
            actor,
            familyId(c),
            personId(c),
            (await readObject(c)) as AddressInput,
          ),
        },
        201,
      ),
    ),
  );

  app.patch(
    "/families/:familyId/members/:personId/addresses/:addressId",
    handle(async (service, actor, c) =>
      c.json({
        address: await service.updatePersonAddress(
          actor,
          familyId(c),
          personId(c),
          addressId(c),
          (await readObject(c)) as AddressInput,
        ),
      }),
    ),
  );

  app.delete(
    "/families/:familyId/members/:personId/addresses/:addressId",
    handle(async (service, actor, c) => {
      await service.removePersonAddress(actor, familyId(c), personId(c), addressId(c));
      return c.body(null, 204);
    }),
  );
}
