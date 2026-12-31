import {
  isMilestoneType,
  type Milestone,
  type MilestoneAttachment,
  type MilestoneDraft,
} from "@/lib/milestones";
import { asDateOnly, asIso, asString } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";
import { isVisibility } from "@/server/privacy/constants";

type Row = Record<string, unknown>;

const ATTACHMENT_META = {
  id: true,
  filename: true,
  mediaType: true,
  size: true,
  width: true,
  height: true,
} as const;

function asInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function mapAttachment(row: Row): MilestoneAttachment {
  return {
    id: asString(row.id),
    filename: asString(row.filename),
    mediaType: asString(row.mediaType),
    size: asInt(row.size) ?? 0,
    width: asInt(row.width),
    height: asInt(row.height),
  };
}

function mapMilestone(row: Row): Milestone {
  const type = asString(row.type);
  const visibility = asString(row.visibility);
  const attachments = Array.isArray(row.attachments) ? row.attachments.map((item) => mapAttachment(item as Row)) : [];
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    name: asString(row.name),
    type: isMilestoneType(type) ? type : "other",
    detail: asString(row.detail),
    description: asString(row.description),
    location: asString(row.location),
    date: asDateOnly(row.date) ?? "",
    visibility: isVisibility(visibility) ? visibility : "private",
    attachments,
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function fieldsOf(draft: MilestoneDraft) {
  return {
    name: draft.name,
    type: draft.type,
    detail: draft.detail,
    description: draft.description,
    location: draft.location,
    date: new Date(`${draft.date}T00:00:00.000Z`),
    visibility: draft.visibility,
  };
}

const withAttachments = { attachments: { select: ATTACHMENT_META, orderBy: { createdAt: "asc" as const } } };

export async function listMilestones(userId: string, personId: string): Promise<Milestone[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.milestone.findMany({
      where: { personId },
      include: withAttachments,
      orderBy: [{ date: "desc" }, { name: "asc" }],
    });
    return rows.map(mapMilestone);
  });
}

export async function listPublicMilestones(slug: string, personId: string): Promise<Milestone[]> {
  return withScope({ type: "public-profile", slug }, async (db) => {
    const rows = await db.milestone.findMany({
      where: { personId, visibility: "public" },
      include: withAttachments,
      orderBy: [{ date: "desc" }, { name: "asc" }],
    });
    return rows.map(mapMilestone);
  });
}

export async function findMilestone(userId: string, milestoneId: string): Promise<Milestone | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.milestone.findFirst({ where: { id: milestoneId }, include: withAttachments });
    return row ? mapMilestone(row) : null;
  });
}

export async function createMilestone(userId: string, personId: string, draft: MilestoneDraft): Promise<Milestone> {
  return withScope({ type: "user", userId }, async (db) => {
    const id = createId("mls");
    await db.milestone.create({ data: { id, personId, ...fieldsOf(draft) } });
    const row = await db.milestone.findFirst({ where: { id }, include: withAttachments });
    return mapMilestone(row as Row);
  });
}

export async function updateMilestone(
  userId: string,
  personId: string,
  milestoneId: string,
  draft: MilestoneDraft,
): Promise<Milestone | null> {
  return withScope({ type: "user", userId }, async (db) => {
    await db.$queryRaw`SELECT "id" FROM "milestones" WHERE "id" = ${milestoneId} AND "person_id" = ${personId} FOR UPDATE`;
    const current = await db.milestone.findFirst({ where: { id: milestoneId, personId } });
    if (!current) {
      return null;
    }
    await db.milestone.updateMany({
      where: { id: milestoneId, personId },
      data: { ...fieldsOf(draft), updatedAt: new Date() },
    });
    const row = await db.milestone.findFirst({ where: { id: milestoneId, personId }, include: withAttachments });
    return row ? mapMilestone(row) : null;
  });
}

export async function deleteMilestone(userId: string, personId: string, milestoneId: string): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    await db.$queryRaw`SELECT "id" FROM "milestones" WHERE "id" = ${milestoneId} AND "person_id" = ${personId} FOR UPDATE`;
    const current = await db.milestone.findFirst({ where: { id: milestoneId, personId } });
    if (!current) {
      return false;
    }
    await db.milestone.deleteMany({ where: { id: milestoneId, personId } });
    return true;
  });
}

export type StoredMilestoneAttachment = MilestoneAttachment & {
  milestoneId: string;
  personId: string;
  data: Buffer;
};

function asBytes(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) {
    return value;
  }
  if (value instanceof Uint8Array) {
    return Buffer.from(value);
  }
  return Buffer.alloc(0);
}

export async function listAttachmentUsage(
  userId: string,
  milestoneId: string,
): Promise<{ count: number; bytes: number }> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.milestoneAttachment.findMany({
      where: { milestoneId },
      select: { size: true },
    });
    return {
      count: rows.length,
      bytes: rows.reduce((sum, row) => sum + (asInt(row.size) ?? 0), 0),
    };
  });
}

export async function createMilestoneAttachment(
  userId: string,
  personId: string,
  milestoneId: string,
  file: { filename: string; mediaType: string; size: number; width: number | null; height: number | null; data: Buffer },
): Promise<MilestoneAttachment> {
  return withScope({ type: "user", userId }, async (db) => {
    const id = createId("mlsa");
    await db.milestoneAttachment.create({
      data: { id, milestoneId, personId, ...file },
    });
    const row = await db.milestoneAttachment.findFirst({ where: { id }, select: ATTACHMENT_META });
    return mapAttachment(row as Row);
  });
}

export async function findMilestoneAttachment(
  userId: string,
  milestoneId: string,
  attachmentId: string,
): Promise<StoredMilestoneAttachment | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.milestoneAttachment.findFirst({ where: { id: attachmentId, milestoneId } });
    if (!row) {
      return null;
    }
    return {
      ...mapAttachment(row),
      milestoneId: asString(row.milestoneId),
      personId: asString(row.personId),
      data: asBytes(row.data),
    };
  });
}

export async function findPublicMilestoneAttachment(
  slug: string,
  milestoneId: string,
  attachmentId: string,
): Promise<StoredMilestoneAttachment | null> {
  return withScope({ type: "public-profile", slug }, async (db) => {
    const milestone = await db.milestone.findFirst({ where: { id: milestoneId, visibility: "public" } });
    if (!milestone) {
      return null;
    }
    const row = await db.milestoneAttachment.findFirst({ where: { id: attachmentId, milestoneId } });
    if (!row) {
      return null;
    }
    return {
      ...mapAttachment(row),
      milestoneId: asString(row.milestoneId),
      personId: asString(row.personId),
      data: asBytes(row.data),
    };
  });
}

export async function deleteMilestoneAttachment(
  userId: string,
  personId: string,
  milestoneId: string,
  attachmentId: string,
): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.milestoneAttachment.findFirst({
      where: { id: attachmentId, milestoneId, personId },
      select: { id: true },
    });
    if (!current) {
      return false;
    }
    await db.milestoneAttachment.deleteMany({ where: { id: attachmentId, milestoneId, personId } });
    return true;
  });
}
