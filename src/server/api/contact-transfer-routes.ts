import type { Context, Hono } from "hono";
import { IMPORT_MAX_BYTES } from "@/lib/contacts/types";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { ContactTransferService } from "@/server/contacts-transfer/service";
import type { Upload } from "@/server/contacts-transfer/sources";
import { ValidationError } from "@/server/tenancy/errors";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

async function readObject(c: Ctx): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ValidationError("invalid request");
  return body as Record<string, unknown>;
}

async function readFiles(c: Ctx): Promise<Upload[]> {
  const form = await c.req.formData().catch(() => null);
  const files = (form?.getAll("file") ?? []).filter((f): f is File => f instanceof File);
  if (!files.length) throw new ValidationError("Choose a file");
  if (files.reduce((sum, f) => sum + f.size, 0) > IMPORT_MAX_BYTES) throw new ValidationError("That upload is too large. The limit is 4 MB.");
  return Promise.all(files.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) })));
}

export function registerContactTransferRoutes(app: Hono<Env>, transfer: ContactTransferService | undefined) {
  const handle =
    (run: (s: ContactTransferService, actor: Actor, family: string, c: Ctx, id: string) => Promise<unknown>) =>
    async (c: Ctx) => {
      if (!transfer) return c.json({ error: "not found" }, 404);
      try {
        const result = await run(transfer, c.get("actor"), c.req.param("familyId") ?? "", c, c.req.param("id") ?? "");
        if (result instanceof Response) return result;
        if (result === undefined) return c.body(null, 204);
        return c.json(result as object, 200, { "Cache-Control": "private, no-store" });
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) throw error;
        return c.json(mapped.body, mapped.status);
      }
    };
  const base = "/families/:familyId/contacts";

  app.get(`${base}/status`, handle((s, a, f) => s.status(a, f)));
  app.post(`${base}/imports/upload`, handle(async (s, a, f, c) => ({ draft: await s.importFile(a, f, (await readFiles(c))[0]) })));
  app.post(`${base}/imports/preview`, handle(async (s, a, f, c) => ({ draft: await s.preview(a, f, await readObject(c)) })));
  app.post(
    `${base}/imports/extract`,
    handle(async (s, a, f, c) => {
      if (c.req.header("content-type")?.startsWith("multipart/form-data")) return { draft: await s.extract(a, f, { files: await readFiles(c) }) };
      const { text } = await readObject(c);
      return { draft: await s.extract(a, f, { text: typeof text === "string" ? text : "" }) };
    }),
  );
  app.get(`${base}/imports/:id`, handle(async (s, a, f, _c, id) => ({ draft: await s.getDraft(a, f, id) })));
  app.delete(`${base}/imports/:id`, handle((s, a, f, _c, id) => s.discardDraft(a, f, id)));
  app.post(`${base}/imports/:id/mapping`, handle(async (s, a, f, c, id) => ({ draft: await s.mapSheet(a, f, id, await readObject(c)) })));
  app.post(`${base}/imports/:id/commit`, handle(async (s, a, f, c, id) => s.commit(a, f, id, await readObject(c))));
  app.get(
    `${base}/export`,
    handle(async (s, a, f, c) => {
      const file = await s.export(a, f, c.req.query());
      return c.body(file.content, 200, {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
    }),
  );
  app.get(
    `${base}/connect/:id`,
    handle(async (s, a, f, c, id) => {
      const started = await s.startProvider(a, f, id, c.req.query("section") ?? "");
      return new Response(null, { status: 302, headers: { Location: started.url, "Set-Cookie": started.cookie } });
    }),
  );
  app.get(`${base}/entry`, handle((s, a, f) => s.entryQueue(a, f)));
  app.post(`${base}/entry/links`, handle(async (s, a, f, c) => s.createEntryLink(a, f, await readObject(c))));
  app.delete(`${base}/entry/links/:id`, handle((s, a, f, _c, id) => s.revokeEntryLink(a, f, id)));
  app.delete(`${base}/entry/submissions/:id`, handle((s, a, f, _c, id) => s.rejectSubmission(a, f, id)));
  app.post(`${base}/entry/review`, handle(async (s, a, f, c) => ({ draft: await s.reviewSubmissions(a, f, (await readObject(c)).ids) })));
}
