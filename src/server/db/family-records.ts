import { createId, withScope } from "@/server/db/scoped";
import { asIso, asString, asStringOrNull } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { normalizeEmail } from "@/server/family/email";
import type { Family, FamilyInvite, FamilyMember, Relationship } from "@/server/family/types";
import type { Person } from "@/server/profile/types";

function mapFamily(row: Record<string, unknown>): Family {
  return {
    id: asString(row.id),
    name: asString(row.name),
    description: asString(row.description),
    createdByUserId: asString(row.createdByUserId),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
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
    const person = await db.person.findFirst({ where: { userId } });
    if (!person) {
      return [];
    }
    const memberships = await db.familyMembership.findMany({
      where: { personId: person.id },
    });
    const families: Family[] = [];
    for (const membership of memberships) {
      const family = await db.family.findFirst({ where: { id: membership.familyId } });
      if (family) {
        families.push(mapFamily(family));
      }
    }
    return families.sort((a, b) => a.name.localeCompare(b.name));
  });
}

export async function createFamilyRecord(
  userId: string,
  personId: string,
  input: { name: string; description: string },
): Promise<Family> {
  const familyId = createId("family");
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const family = await db.family.create({
      data: {
        id: familyId,
        name: input.name,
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
    return mapFamily(family);
  });
}

export async function getFamilyForUser(userId: string, familyId: string): Promise<Family | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const family = await db.family.findFirst({ where: { id: familyId } });
    return family ? mapFamily(family) : null;
  });
}

export async function updateFamilyRecord(
  userId: string,
  familyId: string,
  input: { name?: string; description?: string },
): Promise<Family | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.family.updateMany({
      where: { id: familyId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
    });
    const family = await db.family.findFirst({ where: { id: familyId } });
    return family ? mapFamily(family) : null;
  });
}

export async function deleteFamilyRecord(userId: string, familyId: string): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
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
    const person = await db.person.findFirst({ where: { userId } });
    if (!person) {
      return null;
    }
    return getMembership(userId, familyId, asString(person.id));
  });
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
    familyName: string;
    email?: string | null;
    birthDate?: string | null;
    sex?: string | null;
  },
): Promise<Person> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const created = await db.person.create({
      data: {
        id: createId("person"),
        email: normalizeEmail(input.email),
        givenName: input.givenName,
        familyName: input.familyName,
        displayName: [input.givenName, input.familyName].filter(Boolean).join(" ").trim(),
        birthDate: input.birthDate ? new Date(input.birthDate) : null,
        sex: input.sex ?? null,
        createdByUserId: userId,
        updatedAt: new Date(),
      },
    });
    return mapPerson(created);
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
    await db.familyMembership.deleteMany({ where: { familyId, personId } });
    await db.familyInvite.updateMany({
      where: { familyId, personId, status: "pending" },
      data: { status: "revoked" },
    });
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
        families.push(mapFamily(family));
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
