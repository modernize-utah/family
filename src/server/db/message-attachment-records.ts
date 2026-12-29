import { ATTACHMENTS_MAX_TOTAL_BYTES, ATTACHMENTS_TOO_LARGE } from "@/lib/agent-attachments";
import { messageAttachmentUrl, type MessageAttachment } from "@/lib/message-attachments";
import type { ProcessedMessageAttachment } from "@/server/chat/attachment-processing";
import { findPersonRowInScope } from "@/server/db/current-person";
import { asString } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import { ConflictError, ValidationError } from "@/server/tenancy/errors";

const INFO = { id: true, messageId: true, filename: true, mediaType: true, size: true, width: true, height: true };
const GONE = "An attachment is no longer available. Attach it again.";

function mapAttachment(row: Record<string, unknown>): MessageAttachment {
  const id = asString(row.id);
  return {
    id,
    filename: asString(row.filename),
    mediaType: asString(row.mediaType),
    size: Number(row.size),
    url: messageAttachmentUrl(id),
    ...(row.width && row.height ? { width: Number(row.width), height: Number(row.height) } : {}),
  };
}

async function currentPersonId(db: ScopedClient, userId: string) {
  const person = await findPersonRowInScope(db, userId);
  return person ? asString(person.id) : null;
}

/** Stores an upload that is not yet part of a message. Returns null when the person's storage is full. */
export async function createMessageAttachment(
  userId: string,
  file: ProcessedMessageAttachment,
  limits: { pendingSince: Date; maxPending: number; maxBytes: number },
): Promise<MessageAttachment | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const personId = await currentPersonId(db, userId);
    if (!personId) return null;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`message_attachments:${personId}`}))`;
    await db.messageAttachment.deleteMany({ where: { personId, messageId: null, createdAt: { lt: limits.pendingSince } } });
    const stale = await db.messageAttachment.findMany({
      where: { personId, messageId: null },
      orderBy: { createdAt: "desc" },
      select: { id: true },
      skip: limits.maxPending - 1,
    });
    if (stale.length) {
      await db.messageAttachment.deleteMany({ where: { personId, messageId: null, id: { in: stale.map((row) => row.id) } } });
    }
    const [used] = await db.$queryRaw<Array<{ total: number }>>`
      SELECT COALESCE(SUM("size"), 0)::float8 AS total FROM "message_attachments" WHERE "person_id" = ${personId}`;
    if (Number(used?.total ?? 0) + file.size > limits.maxBytes) return null;
    const row = await db.messageAttachment.create({
      data: { id: createId("matt"), personId, ...file, data: new Uint8Array(file.data) },
      select: INFO,
    } as { data: Record<string, unknown> });
    return mapAttachment(row);
  });
}

/** A file the user uploaded and has not sent, or one sent in a conversation they belong to. */
export async function findMessageAttachment(userId: string, id: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const personId = await currentPersonId(db, userId);
    const row = personId ? await db.messageAttachment.findFirst({ where: { id } }) : null;
    if (!row) return null;
    const conversationId = row.messageId ? asString(row.conversationId) : null;
    if (!conversationId && row.personId !== personId) return null;
    return { conversationId, filename: asString(row.filename), mediaType: asString(row.mediaType), data: Buffer.from(row.data as Uint8Array) };
  });
}

export async function deletePendingMessageAttachment(userId: string, id: string): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    const personId = await currentPersonId(db, userId);
    if (!personId) return false;
    const result = (await db.messageAttachment.deleteMany({ where: { id, personId, messageId: null } })) as { count: number };
    return result.count > 0;
  });
}

/** Moves pending uploads onto a new message. Throwing rolls back the caller's transaction. */
export async function attachToMessage(
  db: ScopedClient,
  ids: string[],
  target: { personId: string; conversationId: string; messageId: string },
): Promise<MessageAttachment[]> {
  const pending = { personId: target.personId, messageId: null };
  const rows = await db.messageAttachment.findMany({ where: { ...pending, id: { in: ids } }, select: INFO });
  if (rows.length !== ids.length) throw new ConflictError(GONE);
  const files = rows.map(mapAttachment);
  if (files.reduce((sum, file) => sum + file.size, 0) > ATTACHMENTS_MAX_TOTAL_BYTES) throw new ValidationError(ATTACHMENTS_TOO_LARGE);
  const attached: MessageAttachment[] = [];
  for (const [position, id] of ids.entries()) {
    const result = (await db.messageAttachment.updateMany({
      where: { ...pending, id },
      data: { conversationId: target.conversationId, messageId: target.messageId, position },
    })) as { count: number };
    if (result.count !== 1) throw new ConflictError(GONE);
    attached.push(files.find((file) => file.id === id)!);
  }
  return attached;
}

/** Sent attachments grouped by message ID. */
export async function attachmentsByMessage(
  db: { messageAttachment: Pick<ScopedClient["messageAttachment"], "findMany"> },
  where: { conversationId: string } | { messageId: string },
): Promise<Map<string, MessageAttachment[]>> {
  const rows = await db.messageAttachment.findMany({ where, orderBy: { position: "asc" }, select: INFO });
  const grouped = new Map<string, MessageAttachment[]>();
  for (const row of rows) {
    const key = asString(row.messageId);
    grouped.set(key, [...(grouped.get(key) ?? []), mapAttachment(row)]);
  }
  return grouped;
}
