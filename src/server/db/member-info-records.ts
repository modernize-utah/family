import { parseDefinition, type InfoDefinition } from "@/lib/member-info/dsl";
import type { InfoContact, InfoValues } from "@/lib/member-info/values";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import type { AccessFields } from "@/server/member-info/access";
import { decryptBytes, decryptJson, decryptText, encryptBytes, encryptJson, encryptText } from "@/server/member-info/crypto";
import { isVisibility } from "@/server/privacy/constants";
import type { ScopeMode } from "@/server/tenancy/apply-scope";

type Row = Record<string, unknown>;
export type InfoScope = Extract<ScopeMode, { type: "user" | "public-profile" | "member-info-share" }>;

export type PersonInfoContext = { personId: string; familyId: string | null; isChild: boolean; isManager: boolean };

export type FamilyTypeRecord = { id: string; familyId: string | null; key: string; archived: boolean; versions: TypeVersionRecord[] };
export type TypeVersionRecord = { id: string; typeId: string; version: number; definition: InfoDefinition };

export type EntryContent = {
  name: string;
  description: string;
  website: string;
  contact: InfoContact;
  values: InfoValues;
};

export type EntryRecord = Omit<AccessFields, "locked"> &
  EntryContent & {
    id: string;
    lineageId: string;
    typeKey: string;
    typeVersionId: string | null;
    schemaVersion: number;
    imageId: string | null;
    imageSecure: boolean;
    secureFields: string[];
    secureEnvelope: unknown;
    locked: boolean;
    deprecatedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };

export type EntryWrite = Omit<EntryRecord, "secureEnvelope" | "locked" | "deprecatedAt" | "createdAt" | "updatedAt" | "secureFields" | "hasSecrets"> & {
  secureValues: InfoValues;
};

export type ShareRecord = {
  id: string;
  createdByPersonId: string;
  familyId: string | null;
  label: string;
  includeSecure: boolean;
  codeHash: string;
  failedAttempts: number;
  lockedUntil: string | null;
  expiresAt: string;
  revokedAt: string | null;
  lastViewedAt: string | null;
  createdAt: string;
  items: Array<{ lineageId: string; personId: string }>;
};

const user = (userId: string): InfoScope => ({ type: "user", userId });
const count = (result: unknown) => Number((result as { count?: number }).count ?? 0);
const bind = (row: { id: string; personId: string }, column: string) => `entry|${row.personId}|${row.id}|${column}`;

function mapEntry(row: Row, locked = false): EntryRecord {
  const base = { id: asString(row.id), personId: asString(row.personId) };
  const read = (column: string) => decryptText(asString(row[column]), bind(base, column));
  const visibility = asString(row.visibility);
  return {
    ...base,
    lineageId: asString(row.lineageId),
    familyId: asStringOrNull(row.familyId),
    typeKey: asString(row.typeKey),
    typeVersionId: asStringOrNull(row.typeVersionId),
    schemaVersion: Number(row.schemaVersion),
    name: read("name"),
    description: read("description"),
    website: read("website"),
    contact: { name: read("contactName"), phone: read("contactPhone"), email: read("contactEmail") },
    imageId: asStringOrNull(row.imageId),
    imageSecure: asBoolean(row.imageSecure),
    values: decryptJson<InfoValues>(row.values, bind(base, "values")),
    secureEnvelope: row.secureValues,
    secureFields: Array.isArray(row.secureFields) ? (row.secureFields as string[]) : [],
    hasSecrets: asBoolean(row.hasSecrets),
    visibility: isVisibility(visibility) ? visibility : "private",
    managedByFamily: asBoolean(row.managedByFamily),
    memberCanEdit: asBoolean(row.memberCanEdit, true),
    createdByPersonId: asString(row.createdByPersonId),
    locked,
    deprecatedAt: asIso(row.deprecatedAt),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

async function mapEntries(db: ScopedClient, rows: Row[]): Promise<EntryRecord[]> {
  const candidates = rows.filter((row) => row.managedByFamily && !row.memberCanEdit).map((row) => asString(row.id));
  const locked = new Set<string>();
  if (candidates.length) {
    const found = await db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM member_info_entries
      WHERE id = ANY(${candidates}::text[])
        AND app_info_locked(person_id, family_id, managed_by_family, member_can_edit, created_by_person_id)`;
    for (const { id } of found) locked.add(id);
  }
  return rows.map((row) => mapEntry(row, locked.has(asString(row.id))));
}

export function openSecureValues(entry: EntryRecord): InfoValues {
  return entry.secureFields.length ? decryptJson<InfoValues>(entry.secureEnvelope, bind(entry, "secureValues")) : {};
}

function contentColumns(e: EntryWrite) {
  const seal = (column: string, value: string) => encryptText(value, bind(e, column));
  const secureFields = Object.keys(e.secureValues);
  const imageSecure = Boolean(e.imageId) && e.imageSecure;
  return {
    name: seal("name", e.name),
    description: seal("description", e.description),
    website: seal("website", e.website),
    contactName: seal("contactName", e.contact.name),
    contactPhone: seal("contactPhone", e.contact.phone),
    contactEmail: seal("contactEmail", e.contact.email),
    imageId: e.imageId,
    imageSecure,
    values: encryptJson(e.values, bind(e, "values")),
    secureValues: encryptJson(e.secureValues, bind(e, "secureValues")),
    secureFields,
    hasSecrets: secureFields.length > 0 || imageSecure,
    visibility: e.visibility,
    memberCanEdit: e.memberCanEdit,
  };
}

function insertColumns(e: EntryWrite) {
  return {
    id: e.id,
    lineageId: e.lineageId,
    personId: e.personId,
    familyId: e.familyId,
    typeKey: e.typeKey,
    typeVersionId: e.typeVersionId,
    schemaVersion: e.schemaVersion,
    managedByFamily: e.managedByFamily,
    createdByPersonId: e.createdByPersonId,
    ...contentColumns(e),
  };
}

export const newEntryId = () => createId("info");
export const newLineageId = () => createId("infol");

export async function loadPersonContexts(userId: string, personIds: string[]): Promise<Map<string, PersonInfoContext>> {
  return withScope(user(userId), async (db) => {
    const rows = await db.$queryRaw<Array<{ person_id: string; family_id: string | null; is_child: boolean; is_manager: boolean }>>`
      SELECT c.* FROM unnest(${[...new Set(personIds)]}::text[]) AS s(id), LATERAL app_info_context(s.id) c`;
    return new Map(rows.map((r) => [r.person_id, { personId: r.person_id, familyId: r.family_id, isChild: r.is_child, isManager: r.is_manager }]));
  });
}

export async function listContactPeople(userId: string) {
  return withScope(user(userId), async (db) => {
    const rows = await db.$queryRaw<Array<{ person_id: string; name: string; family_id: string; family_name: string }>>`SELECT * FROM app_info_contact_people()`;
    return rows.map((r) => ({ personId: r.person_id, name: r.name, familyId: r.family_id, familyName: r.family_name }));
  });
}

function mapVersion(row: Row): TypeVersionRecord {
  return { id: asString(row.id), typeId: asString(row.typeId), version: Number(row.version), definition: parseDefinition(row.definition) };
}

export async function listFamilyTypes(userId: string, familyId: string): Promise<FamilyTypeRecord[]> {
  return withScope(user(userId), async (db) => {
    const types = await db.memberInfoType.findMany({ where: { familyId }, orderBy: { createdAt: "asc" } });
    if (!types.length) return [];
    const versions = (
      await db.memberInfoTypeVersion.findMany({ where: { typeId: { in: types.map((t) => t.id) } }, orderBy: { version: "asc" } })
    ).map(mapVersion);
    return types.map((t) => ({
      id: asString(t.id),
      familyId: asStringOrNull(t.familyId),
      key: asString(t.key),
      archived: Boolean(t.archivedAt),
      versions: versions.filter((v) => v.typeId === t.id),
    }));
  });
}

export async function findTypeVersions(scope: InfoScope, ids: string[]): Promise<TypeVersionRecord[]> {
  if (!ids.length) return [];
  return withScope(scope, async (db) => (await db.memberInfoTypeVersion.findMany({ where: { id: { in: [...new Set(ids)] } } })).map(mapVersion));
}

export async function createFamilyType(userId: string, familyId: string, personId: string, definition: InfoDefinition) {
  await withScope(user(userId), async (db) => {
    const id = createId("infot");
    await db.memberInfoType.create({ data: { id, familyId, key: definition.key, createdByPersonId: personId } });
    await db.memberInfoTypeVersion.create({
      data: { id: createId("infov"), typeId: id, version: definition.version, definition, createdByPersonId: personId },
    });
  });
}

export async function addFamilyTypeVersion(userId: string, typeId: string, personId: string, definition: InfoDefinition) {
  await withScope(user(userId), (db) =>
    db.memberInfoTypeVersion.create({
      data: { id: createId("infov"), typeId, version: definition.version, definition, createdByPersonId: personId },
    }),
  );
}

export async function setFamilyTypeArchived(userId: string, typeId: string, archived: boolean) {
  await withScope(user(userId), (db) =>
    db.memberInfoType.updateMany({ where: { id: typeId }, data: { archivedAt: archived ? new Date() : null } }),
  );
}

export async function listEntries(scope: InfoScope, where: { personIds?: string[]; lineageIds?: string[] } = {}): Promise<EntryRecord[]> {
  return withScope(scope, async (db) =>
    mapEntries(
      db,
      await db.memberInfoEntry.findMany({
        where: {
          deprecatedAt: null,
          ...(where.personIds ? { personId: { in: where.personIds } } : {}),
          ...(where.lineageIds ? { lineageId: { in: where.lineageIds } } : {}),
        },
        orderBy: { createdAt: "asc" },
      }),
    ),
  );
}

export async function findEntry(scope: InfoScope, id: string): Promise<EntryRecord | null> {
  return withScope(scope, async (db) => {
    const row = await db.memberInfoEntry.findFirst({ where: { id } });
    return row ? (await mapEntries(db, [row]))[0] : null;
  });
}

export async function listHistory(userId: string, lineageId: string): Promise<EntryRecord[]> {
  return withScope(user(userId), async (db) =>
    (await db.memberInfoEntry.findMany({ where: { lineageId, deprecatedAt: { not: null } }, orderBy: { deprecatedAt: "desc" } })).map((row) => mapEntry(row)),
  );
}

export async function insertEntry(userId: string, entry: EntryWrite): Promise<EntryRecord> {
  return withScope(user(userId), async (db) => (await mapEntries(db, [await db.memberInfoEntry.create({ data: insertColumns(entry) })]))[0]);
}

async function writeEntry(db: ScopedClient, current: EntryRecord, next: EntryWrite, expected: string) {
  const where = { id: current.id, deprecatedAt: null, updatedAt: new Date(expected) };
  if (next.id === current.id) {
    return count(await db.memberInfoEntry.updateMany({ where, data: contentColumns(next) })) === 1;
  }
  if (count(await db.memberInfoEntry.updateMany({ where, data: { deprecatedAt: new Date() } })) !== 1) return false;
  await db.memberInfoEntry.create({ data: insertColumns(next) });
  return true;
}

/** Updates in place, or retires the current row and inserts its successor. Null means someone else changed it. */
export async function saveEntry(userId: string, current: EntryRecord, next: EntryWrite, image?: Buffer): Promise<EntryRecord | null> {
  return withScope(user(userId), async (db) => {
    let write = next;
    if (image) {
      const id = createId("infoi");
      await db.memberInfoImage.create({
        data: { id, personId: current.personId, lineageId: current.lineageId, data: encryptBytes(image, `image|${current.personId}|${id}`) },
      });
      write = { ...next, imageId: id };
    }
    if (!(await writeEntry(db, current, write, current.updatedAt))) {
      if (image) await db.memberInfoImage.deleteMany({ where: { id: write.imageId } });
      return null;
    }
    if (current.imageId && current.imageId !== write.imageId) {
      const used = await db.memberInfoEntry.findFirst({ where: { imageId: current.imageId }, select: { id: true } });
      if (!used) await db.memberInfoImage.deleteMany({ where: { id: current.imageId } });
    }
    const row = await db.memberInfoEntry.findFirst({ where: { id: write.id } });
    return row ? (await mapEntries(db, [row]))[0] : null;
  });
}

export async function deleteLineage(userId: string, entry: EntryRecord): Promise<boolean> {
  return withScope(user(userId), async (db) => {
    await db.memberInfoImage.deleteMany({ where: { lineageId: entry.lineageId } });
    await db.memberInfoEntry.deleteMany({ where: { lineageId: entry.lineageId, deprecatedAt: { not: null } } });
    return count(await db.memberInfoEntry.deleteMany({ where: { id: entry.id } })) === 1;
  });
}

export async function readImage(scope: InfoScope, entry: EntryRecord): Promise<Buffer | null> {
  if (!entry.imageId) return null;
  const id = entry.imageId;
  return withScope(scope, async (db) => {
    const row = await db.memberInfoImage.findFirst({ where: { id } });
    return row ? decryptBytes(row.data as Uint8Array, `image|${entry.personId}|${id}`) : null;
  });
}

export async function recordAccess(
  scope: InfoScope,
  event: { kind: "reveal" | "share_view" | "share_reveal"; ownerPersonId: string; viewerPersonId?: string; lineageId?: string; shareId?: string },
) {
  await withScope(scope, (db) => db.memberInfoAccessEvent.create({ data: { id: createId("infoa"), ...event } }));
}

export async function noticeTarget(userId: string, lineageId: string) {
  return withScope(user(userId), async (db) => {
    const [row] = await db.$queryRaw<Array<{ email: string | null; name: string }>>`SELECT * FROM app_info_notice_target(${lineageId})`;
    return row ?? null;
  });
}

async function mapShares(db: ScopedClient, rows: Row[]): Promise<ShareRecord[]> {
  if (!rows.length) return [];
  const items = await db.memberInfoShareItem.findMany({ where: { shareId: { in: rows.map((r) => r.id) } } });
  return rows.map((row) => ({
    id: asString(row.id),
    createdByPersonId: asString(row.createdByPersonId),
    familyId: asStringOrNull(row.familyId),
    label: decryptText(asString(row.label), `share|${asString(row.id)}|label`),
    includeSecure: asBoolean(row.includeSecure),
    codeHash: asString(row.codeHash),
    failedAttempts: Number(row.failedAttempts),
    lockedUntil: asIso(row.lockedUntil),
    expiresAt: asIso(row.expiresAt) ?? "",
    revokedAt: asIso(row.revokedAt),
    lastViewedAt: asIso(row.lastViewedAt),
    createdAt: asIso(row.createdAt) ?? "",
    items: items.filter((i) => i.shareId === row.id).map((i) => ({ lineageId: asString(i.lineageId), personId: asString(i.personId) })),
  }));
}

export async function insertShare(
  userId: string,
  share: Pick<ShareRecord, "createdByPersonId" | "familyId" | "label" | "includeSecure" | "codeHash" | "items"> & { tokenHash: string; expiresAt: Date },
): Promise<ShareRecord> {
  return withScope(user(userId), async (db) => {
    const id = createId("infos");
    const { items, ...rest } = share;
    const row = await db.memberInfoShare.create({ data: { id, ...rest, label: encryptText(share.label, `share|${id}|label`) } });
    for (const item of items) {
      await db.memberInfoShareItem.create({ data: { id: createId("infosi"), shareId: id, ...item } });
    }
    return (await mapShares(db, [row]))[0];
  });
}

export async function listShares(userId: string, personId: string): Promise<ShareRecord[]> {
  return withScope(user(userId), async (db) =>
    mapShares(db, await db.memberInfoShare.findMany({ where: { createdByPersonId: personId }, orderBy: { createdAt: "desc" }, take: 100 })),
  );
}

export async function revokeShare(userId: string, personId: string, id: string): Promise<boolean> {
  return withScope(user(userId), async (db) =>
    count(await db.memberInfoShare.updateMany({ where: { id, createdByPersonId: personId, revokedAt: null }, data: { revokedAt: new Date() } })) === 1,
  );
}

export async function findShareByToken(scope: InfoScope): Promise<{ share: ShareRecord; names: Map<string, string> } | null> {
  return withScope(scope, async (db) => {
    const row = await db.memberInfoShare.findFirst({});
    if (!row) return null;
    const people = await db.$queryRaw<Array<{ person_id: string; name: string }>>`SELECT * FROM app_info_share_people()`;
    return { share: (await mapShares(db, [row]))[0], names: new Map(people.map((p) => [p.person_id, p.name])) };
  });
}

export async function touchShare(scope: InfoScope, id: string, data: { lastViewedAt?: Date; failedAttempts?: number; lockedUntil?: Date | null }) {
  await withScope(scope, (db) => db.memberInfoShare.updateMany({ where: { id }, data }));
}

/** Claims one code attempt atomically so parallel guesses cannot exceed the limit. */
export async function claimShareAttempt(scope: InfoScope, id: string, max: number, lockMs: number): Promise<boolean> {
  return withScope(scope, async (db) => {
    const now = new Date();
    await db.memberInfoShare.updateMany({ where: { id, lockedUntil: { lte: now } }, data: { failedAttempts: 0, lockedUntil: null } });
    const claimed = count(
      await db.memberInfoShare.updateMany({
        where: { id, lockedUntil: null, failedAttempts: { lt: max } },
        data: { failedAttempts: { increment: 1 } },
      }),
    );
    if (!claimed) {
      await db.memberInfoShare.updateMany({ where: { id, lockedUntil: null }, data: { lockedUntil: new Date(now.getTime() + lockMs) } });
    }
    return claimed === 1;
  });
}
