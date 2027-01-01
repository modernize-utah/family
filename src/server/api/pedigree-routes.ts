import type { Context, Hono } from "hono";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { AddRelativeInput, LinkExistingInput, MoveRelativeInput } from "@/lib/pedigree/types";
import type { PedigreeService } from "@/server/pedigree/pedigree-service";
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

export function registerPedigreeRoutes(app: Hono<Env>, pedigree: PedigreeService | undefined) {
  const handle =
    (run: (service: PedigreeService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!pedigree) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(pedigree, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) throw error;
        return c.json(mapped.body, mapped.status);
      }
    };
  const familyId = (c: Ctx) => c.req.param("familyId") ?? "";

  app.get(
    "/families/:familyId/pedigree",
    handle(async (service, actor, c) =>
      c.json({ pedigree: await service.getPedigree(actor, familyId(c), c.req.query("rootPersonId")) }),
    ),
  );

  app.get(
    "/families/:familyId/pedigree/relation",
    handle(async (service, actor, c) => {
      const fromPersonId = c.req.query("fromPersonId") ?? "";
      const toPersonId = c.req.query("toPersonId") ?? "";
      if (!fromPersonId || !toPersonId) throw new ValidationError("Choose two people");
      return c.json({ relation: await service.describeRelation(actor, familyId(c), fromPersonId, toPersonId) });
    }),
  );

  app.post(
    "/families/:familyId/pedigree/relatives",
    handle(async (service, actor, c) => {
      const body = (await readObject(c)) as AddRelativeInput;
      return c.json(await service.addRelative(actor, familyId(c), body), 201);
    }),
  );

  app.post(
    "/families/:familyId/pedigree/links",
    handle(async (service, actor, c) => {
      const body = (await readObject(c)) as LinkExistingInput;
      return c.json({ pedigree: await service.linkExisting(actor, familyId(c), body) }, 201);
    }),
  );

  app.post(
    "/families/:familyId/pedigree/people/:personId/remove",
    handle(async (service, actor, c) =>
      c.json({ pedigree: await service.removeFromTree(actor, familyId(c), c.req.param("personId") ?? "") }),
    ),
  );

  app.post(
    "/families/:familyId/pedigree/people/:personId/move",
    handle(async (service, actor, c) => {
      const body = (await readObject(c)) as Omit<MoveRelativeInput, "personId">;
      return c.json({
        pedigree: await service.moveRelative(actor, familyId(c), { ...body, personId: c.req.param("personId") ?? "" }),
      });
    }),
  );

  app.delete(
    "/families/:familyId/pedigree/people/:personId",
    handle(async (service, actor, c) =>
      c.json({ pedigree: await service.deleteFromTree(actor, familyId(c), c.req.param("personId") ?? "") }),
    ),
  );
}
