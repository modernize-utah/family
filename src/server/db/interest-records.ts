import { isInterestKind, isInterestLevel, type Interest, type InterestDraft } from "@/lib/interests";
import { asIso, asString } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";
import { isVisibility } from "@/server/privacy/constants";

type Row = Record<string, unknown>;

function asLevel(value: unknown): Interest["level"] {
  const level = typeof value === "number" ? value : Number(value);
  return isInterestLevel(level) ? level : 1;
}

function mapInterest(row: Row): Interest {
  const kind = asString(row.kind);
  const visibility = asString(row.visibility);
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    kind: isInterestKind(kind) ? kind : "interested",
    name: asString(row.name),
    description: asString(row.description),
    level: asLevel(row.level),
    visibility: isVisibility(visibility) ? visibility : "private",
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function fieldsOf(draft: InterestDraft) {
  return {
    kind: draft.kind,
    name: draft.name,
    description: draft.description,
    level: draft.level,
    visibility: draft.visibility,
  };
}

export async function listInterests(userId: string, personId: string): Promise<Interest[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.interest.findMany({
      where: { personId },
      orderBy: [{ kind: "asc" }, { level: "desc" }, { name: "asc" }],
    });
    return rows.map(mapInterest);
  });
}

export async function listPublicInterests(slug: string, personId: string): Promise<Interest[]> {
  return withScope({ type: "public-profile", slug }, async (db) => {
    const rows = await db.interest.findMany({
      where: { personId, visibility: "public" },
      orderBy: [{ kind: "asc" }, { level: "desc" }, { name: "asc" }],
    });
    return rows.map(mapInterest);
  });
}

export async function findInterest(userId: string, interestId: string): Promise<Interest | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.interest.findFirst({ where: { id: interestId } });
    return row ? mapInterest(row) : null;
  });
}

export async function createInterest(userId: string, personId: string, draft: InterestDraft): Promise<Interest> {
  return withScope({ type: "user", userId }, async (db) => {
    const id = createId("int");
    await db.interest.create({ data: { id, personId, ...fieldsOf(draft) } });
    const row = await db.interest.findFirst({ where: { id } });
    return mapInterest(row as Row);
  });
}

export async function updateInterest(
  userId: string,
  personId: string,
  interestId: string,
  draft: InterestDraft,
): Promise<Interest | null> {
  return withScope({ type: "user", userId }, async (db) => {
    await db.$queryRaw`SELECT "id" FROM "interests" WHERE "id" = ${interestId} AND "person_id" = ${personId} FOR UPDATE`;
    const current = await db.interest.findFirst({ where: { id: interestId, personId } });
    if (!current) {
      return null;
    }
    await db.interest.updateMany({
      where: { id: interestId, personId },
      data: { ...fieldsOf(draft), updatedAt: new Date() },
    });
    const row = await db.interest.findFirst({ where: { id: interestId, personId } });
    return row ? mapInterest(row) : null;
  });
}

export async function deleteInterest(userId: string, personId: string, interestId: string): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    await db.$queryRaw`SELECT "id" FROM "interests" WHERE "id" = ${interestId} AND "person_id" = ${personId} FOR UPDATE`;
    const current = await db.interest.findFirst({ where: { id: interestId, personId } });
    if (!current) {
      return false;
    }
    await db.interest.deleteMany({ where: { id: interestId, personId } });
    return true;
  });
}
