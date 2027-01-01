import { canonicalLink, defaultSubtype } from "@/lib/contacts/tree";
import type { EntryLink, ImportResult, ImportSource, TreeLink, TreeLinkSubtype, TreeLinkType } from "@/lib/contacts/types";
import { asIso, asString, isUniqueConflict } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";

type Row = Record<string, unknown>;
export type DraftOwner = { userId: string; familyId: string; personId: string };
export type DraftRecord = {
  id: string;
  source: ImportSource;
  payloadCipher: string;
  results: Record<string, ImportResult>;
  expiresAt: string;
  createdAt: string;
};
export type SubmissionRecord = { id: string; linkId: string; payloadCipher: string; createdAt: string };

const inFamily = <T>(userId: string, familyId: string, run: (db: ScopedClient) => Promise<T>) =>
  withScope({ type: "family", familyId, userId }, run);
const count = (result: unknown) => Number((result as { count?: number } | undefined)?.count ?? 0);
const owned = (o: DraftOwner, id: string) => ({ id, familyId: o.familyId, personId: o.personId });

function mapDraft(row: Row): DraftRecord {
  return {
    id: asString(row.id),
    source: asString(row.source) as ImportSource,
    payloadCipher: asString(row.payloadCipher),
    results: JSON.parse(asString(row.results, "{}")) as Record<string, ImportResult>,
    expiresAt: asIso(row.expiresAt) ?? "",
    createdAt: asIso(row.createdAt) ?? "",
  };
}

export async function createDraftRecord(o: DraftOwner, source: ImportSource, payloadCipher: string, expiresAt: Date, keep: number) {
  return inFamily(o.userId, o.familyId, async (db) => {
    const older = await db.contactImportDraft.findMany({
      where: { familyId: o.familyId, personId: o.personId },
      orderBy: { createdAt: "desc" },
      select: { id: true },
      skip: keep - 1,
    });
    if (older.length) await db.contactImportDraft.deleteMany({ where: { id: { in: older.map((r) => asString(r.id)) } } });
    return mapDraft(
      await db.contactImportDraft.create({
        data: { id: createId("cimp"), familyId: o.familyId, personId: o.personId, source, payloadCipher, expiresAt },
      }),
    );
  });
}

export async function listDraftRecords(o: DraftOwner) {
  return inFamily(o.userId, o.familyId, async (db) => {
    const rows = await db.contactImportDraft.findMany({
      where: { familyId: o.familyId, personId: o.personId, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, source: true, createdAt: true },
    });
    return rows.map((r) => ({ id: asString(r.id), source: asString(r.source) as ImportSource, createdAt: asIso(r.createdAt) ?? "" }));
  });
}

export async function findDraftRecord(o: DraftOwner, id: string) {
  return inFamily(o.userId, o.familyId, async (db) => {
    const row = await db.contactImportDraft.findFirst({ where: owned(o, id) });
    return row ? mapDraft(row) : null;
  });
}

export async function updateDraftPayload(o: DraftOwner, id: string, payloadCipher: string) {
  await inFamily(o.userId, o.familyId, (db) => db.contactImportDraft.updateMany({ where: owned(o, id), data: { payloadCipher } }));
}

export async function deleteDraftRecord(o: DraftOwner, id: string) {
  await inFamily(o.userId, o.familyId, (db) => db.contactImportDraft.deleteMany({ where: owned(o, id) }));
}

/** Takes a short lease so two saves of one draft cannot overlap. Returns the fresh draft, or null when busy. */
export async function lockDraftRecord(o: DraftOwner, id: string, leaseMs: number) {
  return inFamily(o.userId, o.familyId, async (db) => {
    const now = new Date();
    const taken = await db.contactImportDraft.updateMany({
      where: { ...owned(o, id), OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
      data: { lockedUntil: new Date(now.getTime() + leaseMs) },
    });
    if (!count(taken)) return null;
    const row = await db.contactImportDraft.findFirst({ where: owned(o, id) });
    return row ? mapDraft(row) : null;
  });
}

export async function saveDraftResults(o: DraftOwner, id: string, results: Record<string, ImportResult>, release: boolean) {
  await inFamily(o.userId, o.familyId, (db) =>
    db.contactImportDraft.updateMany({
      where: owned(o, id),
      data: { results: JSON.stringify(results), ...(release ? { lockedUntil: null } : {}) },
    }),
  );
}

export async function cleanupExpiredDrafts(): Promise<number> {
  return withScope({ type: "contacts-job" }, async (db) => {
    const rows = await db.$queryRaw<Array<{ removed: number }>>`SELECT app_contacts_cleanup() AS removed`;
    return Number(rows[0]?.removed ?? 0);
  });
}

export async function claimContactExtraction(userId: string, familyId: string, limit: number): Promise<boolean> {
  return inFamily(userId, familyId, async (db) => {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contact-import:${familyId}`}))`;
    const recent = await db.contactImportEvent.findMany({
      where: { familyId, createdAt: { gte: new Date(Date.now() - 86_400_000) } },
      select: { id: true },
      take: limit,
    });
    if (recent.length >= limit) return false;
    await db.contactImportEvent.create({ data: { id: createId("ciev"), familyId } });
    return true;
  });
}

function mapTreeLink(row: Record<string, unknown>): TreeLink {
  const type = asString(row.type) as TreeLinkType;
  const subtype = asString(row.subtype, defaultSubtype(type)) as TreeLinkSubtype;
  return canonicalLink({
    from: asString(row.fromPersonId),
    to: asString(row.toPersonId),
    type,
    subtype,
  });
}

export async function listTreeLinks(userId: string, familyId: string): Promise<TreeLink[]> {
  return inFamily(userId, familyId, async (db) => (await db.familyTreeLink.findMany({ where: { familyId } })).map(mapTreeLink));
}

export async function deleteTreeLinksForPerson(userId: string, familyId: string, personId: string) {
  await inFamily(userId, familyId, async (db) => {
    await db.familyTreeLink.deleteMany({
      where: { familyId, OR: [{ fromPersonId: personId }, { toPersonId: personId }] },
    });
  });
}

export async function listTreeDetachments(userId: string, familyId: string): Promise<string[]> {
  return inFamily(userId, familyId, async (db) =>
    (await db.familyTreeDetachment.findMany({ where: { familyId } })).map((row) => asString(row.personId)),
  );
}

export async function detachTreePerson(userId: string, familyId: string, personId: string) {
  await inFamily(userId, familyId, async (db) => {
    const existing = await db.familyTreeDetachment.findFirst({ where: { familyId, personId } });
    if (existing) return;
    try {
      await db.familyTreeDetachment.create({
        data: { id: createId("ftd"), familyId, personId },
      });
    } catch (error) {
      if (!isUniqueConflict(error)) throw error;
    }
  });
}

export async function attachTreePerson(userId: string, familyId: string, personId: string) {
  await inFamily(userId, familyId, async (db) => {
    await db.familyTreeDetachment.deleteMany({ where: { familyId, personId } });
  });
}

export async function addTreeLinks(userId: string, familyId: string, links: TreeLink[]) {
  if (!links.length) return;
  await inFamily(userId, familyId, async (db) => {
    for (const raw of links) {
      const link = canonicalLink(raw);
      try {
        await db.familyTreeLink.create({
          data: {
            id: createId("ftl"),
            familyId,
            fromPersonId: link.from,
            toPersonId: link.to,
            type: link.type,
            subtype: link.subtype ?? defaultSubtype(link.type),
          },
        });
      } catch (error) {
        if (!isUniqueConflict(error)) throw error;
      }
    }
  });
}

function mapLink(r: Row): EntryLink {
  return {
    id: asString(r.id),
    label: asString(r.label),
    maxSubmissions: Number(r.maxSubmissions),
    submissionCount: Number(r.submissionCount),
    expiresAt: asIso(r.expiresAt) ?? "",
    revokedAt: asIso(r.revokedAt),
    createdAt: asIso(r.createdAt) ?? "",
  };
}

export async function listEntryLinks(userId: string, familyId: string) {
  return inFamily(userId, familyId, async (db) =>
    (await db.contactEntryLink.findMany({ where: { familyId }, orderBy: { createdAt: "desc" }, take: 100 })).map(mapLink),
  );
}

export async function createEntryLink(
  o: DraftOwner,
  input: { label: string; tokenHash: string; maxSubmissions: number; expiresAt: Date },
) {
  return inFamily(o.userId, o.familyId, async (db) =>
    mapLink(await db.contactEntryLink.create({ data: { id: createId("cel"), familyId: o.familyId, createdByPersonId: o.personId, ...input } })),
  );
}

export async function revokeEntryLink(userId: string, familyId: string, id: string) {
  return inFamily(userId, familyId, async (db) =>
    count(await db.contactEntryLink.updateMany({ where: { id, familyId, revokedAt: null }, data: { revokedAt: new Date() } })) > 0,
  );
}

export async function listSubmissions(userId: string, familyId: string): Promise<SubmissionRecord[]> {
  return inFamily(userId, familyId, async (db) =>
    (await db.contactEntrySubmission.findMany({ where: { familyId }, orderBy: { createdAt: "asc" }, take: 500 })).map((r) => ({
      id: asString(r.id),
      linkId: asString(r.linkId),
      payloadCipher: asString(r.payloadCipher),
      createdAt: asIso(r.createdAt) ?? "",
    })),
  );
}

export async function deleteSubmission(userId: string, familyId: string, id: string) {
  return inFamily(userId, familyId, async (db) => count(await db.contactEntrySubmission.deleteMany({ where: { id, familyId } })) > 0);
}

export async function entryFormFamily(hash: string): Promise<string | null> {
  return withScope({ type: "contact-entry", hash }, async (db) => {
    const rows = await db.$queryRaw<Array<{ name: string | null }>>`SELECT app_contact_entry_family() AS name`;
    return rows[0]?.name ?? null;
  });
}

export async function submitEntry(hash: string, payloadCipher: string): Promise<boolean> {
  return withScope({ type: "contact-entry", hash }, async (db) => {
    const rows = await db.$queryRaw<Array<{ ok: boolean }>>`SELECT app_contact_entry_submit(${createId("ces")}, ${payloadCipher}) AS ok`;
    return Boolean(rows[0]?.ok);
  });
}
