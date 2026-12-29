import type { Context, Hono } from "hono";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TOO_LARGE } from "@/lib/agent-attachments";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { ChatService } from "@/server/chat/chat-service";
import { ValidationError } from "@/server/tenancy/errors";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

export function registerMessageAttachmentRoutes(app: Hono<Env>, chat: ChatService | undefined) {
  const handle =
    (run: (service: ChatService, actor: Actor, c: Ctx) => Promise<Response>) =>
    async (c: Ctx) => {
      if (!chat) {
        return c.json({ error: "not found" }, 404);
      }
      try {
        return await run(chat, c.get("actor"), c);
      } catch (error) {
        const mapped = apiError(error);
        if (!mapped) {
          throw error;
        }
        return c.json(mapped.body, mapped.status);
      }
    };
  const id = (c: Ctx) => c.req.param("attachmentId") ?? "";

  app.post(
    "/messages/attachments",
    handle(async (service, actor, c) => {
      if (Number(c.req.header("content-length") ?? 0) > ATTACHMENT_MAX_BYTES + 64 * 1024) {
        return c.json({ error: ATTACHMENT_TOO_LARGE }, 413);
      }
      const body = await c.req.parseBody().catch(() => null);
      const file = body?.file;
      if (!(file instanceof File)) {
        throw new ValidationError("Choose a file to attach.");
      }
      return c.json({ attachment: await service.uploadAttachment(actor, file) }, 201);
    }),
  );

  app.get(
    "/messages/attachments/:attachmentId",
    handle((service, actor, c) => service.readAttachment(actor, id(c))),
  );

  app.delete(
    "/messages/attachments/:attachmentId",
    handle(async (service, actor, c) => {
      await service.removeAttachment(actor, id(c));
      return c.body(null, 204);
    }),
  );
}
