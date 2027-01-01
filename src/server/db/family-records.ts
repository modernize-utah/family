import { findPersonRowInScope } from "@/server/db/current-person";
import { createId, withScope } from "@/server/db/scoped";
import { asBoolean, asIso, asString, asStringOrNull, isUniqueConflict } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { normalizeEmail } from "@/server/family/email";
import type { Family, FamilyInvite, FamilyMember, Relationship } from "@/server/family/types";
import type { Person } from "@/server/profile/types";
import { personFullName, slugCandidate, slugFromName } from "@/lib/slug";

function mapFamily(row: Record<string, unknown>, isDefault = false): Family {
  return {
    id: asString(row.id),
    name: asString(row.name),
    slug: asString(row.slug),
    description: asString(row.description),
    createdByUserId: asString(row.createdByUserId),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
    default: isDefault,
  };
}

async function ensureDefaultMembership(
  db: {
    familyMembership: {
      findMany: (args?: object) => Promise<Record<string, unknown>[]>;
      updateMany: (args: { where?: object; data: Record<string, unknown> }) => Promise<unknown>;
    };
  },
  personId: string,
): Promise<void> {
  const memberships = await db.familyMembership.findMany({
    where: { personId },
    orderBy: { createdAt: "asc" },
  });
  if (memberships.length === 0) {
    return;
  }
  const defaults = memberships.filter((membership) => asBoolean(membership.isDefault));
  if (defaults.length === 1) {
    return;
  }
  if (defaults.length > 1) {
    await db.familyMembership.updateMany({
      where: { personId },
      data: { isDefault: false },
    });
  }
  await db.familyMembership.updateMany({
    where: { id: asString(memberships[0].id) },
    data: { isDefault: true },
  });
}

function mapInvite(row: Record<string, unknown>): FamilyInvite {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    personId: asString(row.personId),
    email: asString(row.email),
    status: asString(row.status),
  };
}

function mapRelationship(row: Record<string, unknown>): Relationship {
  return {
    id: asString(row.id),
    fromPersonId: asString(row.fromPersonId),
    toPersonId: asString(row.toPersonId),
    type: asString(row.type),
    subtype: asString(row.subtype),
    familyId: asStringOrNull(row.familyId),
  };
}

async function pendingInvitePersonIds(
  db: { familyInvite: { findMany: (args?: object) => Promise<Record<string, unknown>[]> } },
  familyId: string,
) {
  const invites = await db.familyInvite.findMany({ where: { familyId, status: "pending" } });
  return new Set(invites.map((invite) => asString(invite.personId)));
}

export async function listFamiliesForUser(userId: string): Promise<Family[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return [];
    }
    await ensureDefaultMembership(db, asString(person.id));
    const memberships = await db.familyMembership.findMany({
      where: { personId: person.id },
    });
    const families: Family[] = [];
    for (const membership of memberships) {
      const family = await db.family.findFirst({ where: { id: membership.familyId } });
      if (family) {
        families.push(mapFamily(family, asBoolean(membership.isDefault)));
      }
    }
    return families.sort((a, b) => Number(b.default) - Number(a.default) || a.name.localeCompare(b.name));
  });
}

export async function createFamilyRecord(
  userId: string,
  personId: string,
  input: { name: string; description: string; slug?: string },
): Promise<Family> {
  const familyId = createId("family");
  const base = slugFromName(input.slug || input.name, "family");
  let lastError: unknown;
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = slugCandidate(base, attempt);
    try {
      return await withScope({ type: "family", familyId, userId }, async (db) => {
        const family = await db.family.create({
          data: {
            id: familyId,
            name: input.name,
            slug,
            description: input.description,
            createdByUserId: userId,
            updatedAt: new Date(),
          },
        });
        await db.familyMembership.create({
          data: {
            id: createId("fmem"),
            familyId,
            personId,
            kinship: "other",
            accessRole: "owner",
            invitedByUserId: userId,
            updatedAt: new Date(),
          },
        });
        await ensureDefaultMembership(db, personId);
        const membership = await db.familyMembership.findFirst({ where: { familyId, personId } });
        return mapFamily(family, asBoolean(membership?.isDefault));
      });
    } catch (error) {
      lastError = error;
      if (!isUniqueConflict(error) || input.slug) {
        throw error;
      }
    }
  }
  throw lastError;
}

async function membershipDefault(
  db: {
    person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> };
    familyMembership: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> };
  },
  userId: string,
  familyId: string,
): Promise<boolean> {
  const person = await findPersonRowInScope(db, userId);
  if (!person) {
    return false;
  }
  const membership = await db.familyMembership.findFirst({
    where: { familyId, personId: asString(person.id) },
  });
  return asBoolean(membership?.isDefault);
}

export async function findFamilyForUser(userId: string, idOrSlug: string): Promise<Family | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const family = await db.family.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    });
    if (!family) {
      return null;
    }
    return mapFamily(family, await membershipDefault(db, userId, asString(family.id)));
  });
}

export async function getFamilyForUser(userId: string, familyId: string): Promise<Family | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const family = await db.family.findFirst({ where: { id: familyId } });
    if (!family) {
      return null;
    }
    return mapFamily(family, await membershipDefault(db, userId, familyId));
  });
}

export async function getDefaultFamilyForUser(userId: string): Promise<Family | null> {
  const families = await listFamiliesForUser(userId);
  return families.find((family) => family.default) ?? families[0] ?? null;
}

export async function setDefaultFamilyForUser(userId: string, familyId: string): Promise<Family | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return null;
    }
    const personId = asString(person.id);
    const membership = await db.familyMembership.findFirst({ where: { familyId, personId } });
    if (!membership) {
      return null;
    }
    await db.familyMembership.updateMany({
      where: { personId },
      data: { isDefault: false },
    });
    await db.familyMembership.updateMany({
      where: { id: asString(membership.id) },
      data: { isDefault: true },
    });
    const family = await db.family.findFirst({ where: { id: familyId } });
    return family ? mapFamily(family, true) : null;
  });
}

export async function ensureDefaultFamilyForUser(userId: string): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return;
    }
    await ensureDefaultMembership(db, asString(person.id));
  });
}

export async function updateFamilyRecord(
  userId: string,
  familyId: string,
  input: { name?: string; slug?: string; description?: string },
): Promise<Family | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.family.updateMany({
      where: { id: familyId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
    });
    const family = await db.family.findFirst({ where: { id: familyId } });
    if (!family) {
      return null;
    }
    return mapFamily(family, await membershipDefault(db, userId, familyId));
  });
}

export async function deleteFamilyRecord(userId: string, familyId: string): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const conversations = await db.conversation.findMany({ where: { familyId } });
    for (const conversation of conversations) {
      const conversationId = asString(conversation.id);
      await db.message.deleteMany({ where: { conversationId } });
      await db.conversationMember.deleteMany({ where: { conversationId } });
    }
    await db.conversation.deleteMany({ where: { familyId } });
    await db.relationship.deleteMany({ where: { familyId } });
    await db.familyInvite.deleteMany({ where: { familyId } });
    await db.familyMembership.deleteMany({ where: { familyId } });
    await db.family.deleteMany({ where: { id: familyId } });
  });
}

export async function getMembership(
  userId: string,
  familyId: string,
  personId: string,
): Promise<FamilyMember | null> {
  const members = await listFamilyMembers(userId, familyId);
  return members.find((member) => member.personId === personId) ?? null;
}

export async function getMembershipForUser(userId: string, familyId: string): Promise<FamilyMember | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return null;
    }
    return getMembership(userId, familyId, asString(person.id));
  });
}

export async function getMembershipByIdOrSlug(
  userId: string,
  familyId: string,
  personIdOrSlug: string,
): Promise<FamilyMember | null> {
  const members = await listFamilyMembers(userId, familyId);
  return (
    members.find((member) => member.personId === personIdOrSlug || member.person.slug === personIdOrSlug) ?? null
  );
}

export async function listFamilyMembers(userId: string, familyId: string): Promise<FamilyMember[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const memberships = await db.familyMembership.findMany({
      where: { familyId },
      orderBy: { createdAt: "asc" },
    });
    const pending = await pendingInvitePersonIds(db, familyId);
    const members: FamilyMember[] = [];
    for (const membership of memberships) {
      const person = await db.person.findFirst({ where: { id: membership.personId } });
      if (!person) {
        continue;
      }
      members.push({
        id: asString(membership.id),
        familyId,
        personId: asString(membership.personId),
        kinship: asString(membership.kinship),
        accessRole: asString(membership.accessRole),
        invitedByUserId: asStringOrNull(membership.invitedByUserId),
        person: mapPerson(person),
        pendingInvite: pending.has(asString(membership.personId)),
      });
    }
    return members;
  });
}

export async function createPersonRecord(
  userId: string,
  familyId: string,
  input: {
    givenName: string;
    middleName?: string;
    familyName: string;
    suffix?: string;
    maidenName?: string;
    preferredName?: string;
    slug?: string;
    email?: string | null;
    altEmail?: string | null;
    phone?: string | null;
    birthDate?: string | null;
    sex?: string | null;
  },
): Promise<Person> {
  const middleName = input.middleName ?? "";
  const preferredName = input.preferredName ?? "";
  const suffix = input.suffix ?? "";
  const displayName = preferredName || [input.givenName, middleName, input.familyName, suffix].filter(Boolean).join(" ").trim();
  const base = slugFromName(input.slug || personFullName({ ...input, middleName, displayName }), "member");
  let lastError: unknown;
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = slugCandidate(base, attempt);
    try {
      return await withScope({ type: "family", familyId, userId }, async (db) => {
        const created = await db.person.create({
          data: {
            id: createId("person"),
            email: normalizeEmail(input.email),
            slug,
            altEmail: input.altEmail ?? "",
            givenName: input.givenName,
            middleName,
            familyName: input.familyName,
            suffix,
            maidenName: input.maidenName ?? "",
            preferredName,
            displayName,
            birthDate: input.birthDate || null,
            sex: input.sex ?? null,
            phone: input.phone ?? "",
            createdByUserId: userId,
            updatedAt: new Date(),
          },
        });
        return mapPerson(created);
      });
    } catch (error) {
      lastError = error;
      if (!isUniqueConflict(error) || input.slug) {
        throw error;
      }
    }
  }
  throw lastError;
}

export async function linkPersonToUser(
  userId: string,
  familyId: string,
  personId: string,
  childUserId: string,
): Promise<Person | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await db.person.findFirst({ where: { id: personId } });
    if (!current) {
      return null;
    }
    if (current.userId && current.userId !== childUserId) {
      return mapPerson(current);
    }
    await db.person.updateMany({
      where: { id: personId },
      data: { userId: childUserId },
    });
    await db.familyInvite.updateMany({
      where: { familyId, personId, status: "pending" },
      data: { status: "claimed" },
    });
    const updated = await db.person.findFirst({ where: { id: personId } });
    return updated ? mapPerson(updated) : mapPerson(current);
  });
}

export async function updatePersonDetailsRecord(
  userId: string,
  familyId: string,
  personId: string,
  input: {
    givenName?: string;
    middleName?: string;
    familyName?: string;
    suffix?: string;
    maidenName?: string;
    preferredName?: string;
    familyTitle?: string;
    slug?: string;
    altEmail?: string;
    phone?: string;
    birthDate?: string | null;
    sex?: string | null;
    displayName?: string;
    email?: string | null;
    username?: string | null;
  },
): Promise<Person | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await db.person.findFirst({ where: { id: personId } });
    if (!current) {
      return null;
    }
    const givenName = input.givenName ?? asString(current.givenName);
    const middleName = input.middleName ?? asString(current.middleName);
    const familyName = input.familyName ?? asString(current.familyName);
    const suffix = input.suffix ?? asString(current.suffix);
    await db.person.updateMany({
      where: { id: personId },
      data: {
        givenName,
        middleName,
        familyName,
        suffix,
        ...(input.maidenName !== undefined ? { maidenName: input.maidenName } : {}),
        ...(input.preferredName !== undefined ? { preferredName: input.preferredName } : {}),
        ...(input.familyTitle !== undefined ? { familyTitle: input.familyTitle } : {}),
        displayName:
          input.displayName ??
          ((input.preferredName ?? asString(current.preferredName)) ||
            [givenName, middleName, familyName, suffix].filter(Boolean).join(" ").trim()),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.altEmail !== undefined ? { altEmail: input.altEmail } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.birthDate !== undefined ? { birthDate: input.birthDate || null } : {}),
        ...(input.sex !== undefined ? { sex: input.sex } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.username !== undefined ? { username: input.username } : {}),
      },
    });
    const updated = await db.person.findFirst({ where: { id: personId } });
    return updated ? mapPerson(updated) : null;
  });
}

export async function addMembershipRecord(
  userId: string,
  familyId: string,
  input: { personId: string; kinship: string; accessRole: string },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.familyMembership.create({
      data: {
        id: createId("fmem"),
        familyId,
        personId: input.personId,
        kinship: input.kinship,
        accessRole: input.accessRole,
        invitedByUserId: userId,
        updatedAt: new Date(),
      },
    });
    await ensureDefaultMembership(db, input.personId);
  });
}

export async function updateMembershipRecord(
  userId: string,
  familyId: string,
  personId: string,
  input: { kinship?: string; accessRole?: string },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.familyMembership.updateMany({
      where: { familyId, personId },
      data: {
        ...(input.kinship !== undefined ? { kinship: input.kinship } : {}),
        ...(input.accessRole !== undefined ? { accessRole: input.accessRole } : {}),
      },
    });
  });
}

export async function removeMembershipRecord(userId: string, familyId: string, personId: string): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.conversationMember.deleteMany({ where: { familyId, personId } });
    await db.familyMembership.deleteMany({ where: { familyId, personId } });
    await db.familyInvite.updateMany({
      where: { familyId, personId, status: "pending" },
      data: { status: "revoked" },
    });
    await ensureDefaultMembership(db, personId);
  });
}

export async function createInviteRecord(
  userId: string,
  familyId: string,
  input: { personId: string; email: string },
): Promise<FamilyInvite> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const invite = await db.familyInvite.create({
      data: {
        id: createId("invite"),
        familyId,
        personId: input.personId,
        email: input.email,
        status: "pending",
        updatedAt: new Date(),
      },
    });
    return mapInvite(invite);
  });
}

export async function findPendingInvite(
  userId: string,
  familyId: string,
  personId: string,
): Promise<FamilyInvite | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const invite = await db.familyInvite.findFirst({
      where: { familyId, personId, status: "pending" },
    });
    return invite ? mapInvite(invite) : null;
  });
}

export async function listInvites(userId: string, familyId: string): Promise<FamilyInvite[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const invites = await db.familyInvite.findMany({
      where: { familyId, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    return invites.map(mapInvite);
  });
}

export async function revokeInvite(userId: string, familyId: string, inviteId: string): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const invite = await db.familyInvite.findFirst({ where: { id: inviteId, familyId } });
    if (!invite) {
      return false;
    }
    await db.familyInvite.updateMany({
      where: { id: inviteId, familyId },
      data: { status: "revoked" },
    });
    return true;
  });
}

export async function deleteRelationshipsForPerson(userId: string, familyId: string, personId: string): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.relationship.deleteMany({
      where: { familyId, OR: [{ fromPersonId: personId }, { toPersonId: personId }] },
    });
  });
}

export async function listRelationshipsForFamily(userId: string, familyId: string): Promise<Relationship[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.relationship.findMany({ where: { familyId } });
    return rows.map(mapRelationship);
  });
}

export async function listAllParentChild(userId: string): Promise<Relationship[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.relationship.findMany({ where: { type: "parent_child" } });
    return rows.map(mapRelationship);
  });
}

export async function upsertRelationship(
  userId: string,
  familyId: string,
  edge: { fromPersonId: string; toPersonId: string; type: string; subtype: string },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.relationship.findFirst({
      where: {
        fromPersonId: edge.fromPersonId,
        toPersonId: edge.toPersonId,
        type: edge.type,
      },
    });
    if (existing) {
      await db.relationship.updateMany({
        where: { id: existing.id },
        data: { subtype: edge.subtype, familyId },
      });
      return;
    }
    await db.relationship.create({
      data: {
        id: createId("rel"),
        fromPersonId: edge.fromPersonId,
        toPersonId: edge.toPersonId,
        type: edge.type,
        subtype: edge.subtype,
        familyId,
        updatedAt: new Date(),
      },
    });
  });
}

export async function findPersonById(userId: string, personId: string, familyId?: string): Promise<Person | null> {
  if (familyId) {
    return withScope({ type: "family", familyId, userId }, async (db) => {
      const row = await db.person.findFirst({ where: { id: personId } });
      return row ? mapPerson(row) : null;
    });
  }
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.person.findFirst({ where: { id: personId } });
    return row ? mapPerson(row) : null;
  });
}

export async function listFamiliesForPerson(userId: string, personId: string): Promise<Family[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const memberships = await db.familyMembership.findMany({ where: { personId } });
    const families: Family[] = [];
    for (const membership of memberships) {
      const familyId = asString(membership.familyId);
      const family = await db.family.findFirst({ where: { id: familyId } });
      if (family) {
        families.push(mapFamily(family, await membershipDefault(db, userId, familyId)));
      }
    }
    return families;
  });
}

export async function listRelationshipsForPerson(userId: string, personId: string): Promise<Relationship[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const from = await db.relationship.findMany({ where: { fromPersonId: personId } });
    const to = await db.relationship.findMany({ where: { toPersonId: personId } });
    const seen = new Set<string>();
    const rows: Relationship[] = [];
    for (const row of [...from, ...to]) {
      const mapped = mapRelationship(row);
      if (!seen.has(mapped.id)) {
        seen.add(mapped.id);
        rows.push(mapped);
      }
    }
    return rows;
  });
}

export async function countFamiliesForUser(userId: string): Promise<number> {
  const families = await listFamiliesForUser(userId);
  return families.length;
}
