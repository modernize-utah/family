import type { Context, Hono } from "hono";
import type { InfoEntryInput, InfoShareInput } from "@/lib/member-info/types";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { FAVORITE_IMAGE_MAX_BYTES } from "@/server/favorites/image";
import type { MemberInfoService } from "@/server/member-info/member-info-service";
import { ValidationError } from "@/server/tenancy/errors";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

async function readObject<T = Record<string, unknown>>(c: Ctx): Promise<T> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ValidationError("invalid request");
  return body as T;
}

export function registerMemberInfoRoutes(app: Hono<Env>, info: MemberInfoService | undefined) {
  const handle =
    (run: (service: MemberInfoService, actor: Actor, c: Ctx, cookie: string | null) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!info) return c.json({ error: "not found" }, 404);
      c.header("Cache-Control", "private, no-store");
      try {
        return await run(info, c.get("actor"), c, c.req.raw.headers.get("cookie"));
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) throw error;
        return c.json(mapped.body, mapped.status);
      }
    };
  const param = (c: Ctx, name = "id") => c.req.param(name) ?? "";
  const family = (c: Ctx) => param(c, "familyId");

  app.get("/info/schema", handle(async (s, _a, c) => c.json({ schema: s.schema() })));
  app.get("/info/types", handle(async (s, a, c) => c.json(await s.listTypes(a))));
  app.get("/info/types/:key", handle(async (s, a, c) => c.json({ type: await s.getType(a, param(c, "key")) })));
  app.post(
    "/info/types/draft",
    handle(async (s, a, c) => {
      const body = await readObject<{ definition?: unknown; basedOn?: string }>(c);
      return c.json(await s.draftType(a, body.definition, typeof body.basedOn === "string" ? body.basedOn : undefined));
    }),
  );
  app.post("/families/:familyId/info-types", handle(async (s, a, c) => c.json({ type: await s.createType(a, await readObject(c), family(c)) }, 201)));
  app.post(
    "/families/:familyId/info-types/:key/versions",
    handle(async (s, a, c) => c.json({ type: await s.createTypeVersion(a, param(c, "key"), await readObject(c), family(c)) }, 201)),
  );
  app.patch(
    "/families/:familyId/info-types/:key",
    handle(async (s, a, c) => c.json({ type: await s.archiveType(a, param(c, "key"), (await readObject(c)).archived === true, family(c)) })),
  );

  app.get(
    "/info/entries",
    handle(async (s, a, c) => c.json(await s.list(a, { personId: c.req.query("personId"), typeKey: c.req.query("typeKey"), query: c.req.query("query") }))),
  );
  app.post("/info/entries", handle(async (s, a, c, k) => c.json(await s.create(a, await readObject<InfoEntryInput>(c), k), 201)));
  app.get("/info/entries/:id", handle(async (s, a, c) => c.json({ entry: await s.get(a, param(c)) })));
  app.get("/info/entries/:id/history", handle(async (s, a, c) => c.json({ entries: await s.history(a, param(c)) })));
  app.patch("/info/entries/:id", handle(async (s, a, c, k) => c.json(await s.update(a, param(c), await readObject<InfoEntryInput>(c), k))));
  app.delete(
    "/info/entries/:id",
    handle(async (s, a, c) => {
      await s.remove(a, param(c));
      return c.body(null, 204);
    }),
  );
  app.post("/info/entries/:id/reveal", handle(async (s, a, c, k) => c.json(await s.reveal(a, param(c), k))));
  app.get("/info/entries/:id/image", handle((s, a, c) => s.image(a, param(c))));
  app.post(
    "/info/entries/:id/image",
    handle(async (s, a, c, k) => {
      if (Number(c.req.header("content-length") ?? 0) > FAVORITE_IMAGE_MAX_BYTES + 64 * 1024) {
        return c.json({ error: "Image must be 2 MB or smaller" }, 413);
      }
      const file = (await c.req.parseBody().catch(() => null))?.file;
      if (!(file instanceof File)) throw new ValidationError("Choose an image");
      return c.json({ entry: await s.setImage(a, param(c), file, k) });
    }),
  );
  app.delete("/info/entries/:id/image", handle(async (s, a, c, k) => c.json({ entry: await s.setImage(a, param(c), null, k) })));

  app.get("/info/shared", handle(async (s, a, c) => c.json({ groups: await s.sharedWithMe(a) })));
  app.get(
    "/info/shares",
    handle(async (s, a, c) => {
      const [shares, shareable] = await Promise.all([s.listShares(a), s.shareable(a)]);
      return c.json({ shares, shareable });
    }),
  );
  app.post("/info/shares", handle(async (s, a, c, k) => c.json(await s.createShare(a, await readObject<InfoShareInput>(c), k), 201)));
  app.delete(
    "/info/shares/:id",
    handle(async (s, a, c) => {
      await s.revokeShare(a, param(c));
      return c.body(null, 204);
    }),
  );
}
