import type { Address, AddressDraft } from "@/lib/addresses";
import { isEmergencyPriority, relationshipLabel, type EmergencyPriority } from "@/lib/emergency-contacts";
import { householdName } from "@/lib/person-name";
import { asBoolean, asIso, asString } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { createId, withScope } from "@/server/db/scoped";
import type { EmergencyContact, EmergencyContactRelationship } from "@/server/contacts/types";

type Row = Record<string, unknown>;

function mapAddress(row: Row): Address {
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    label: asString(row.label),
    line1: asString(row.line1),
    line2: asString(row.line2),
    city: asString(row.city),
    region: asString(row.region),
    postalCode: asString(row.postalCode),
    country: asString(row.country),
    isPrimary: asBoolean(row.isPrimary),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function addressFields(draft: AddressDraft) {
  return {
    label: draft.label,
    line1: draft.line1,
    line2: draft.line2,
    city: draft.city,
    region: draft.region,
    postalCode: draft.postalCode,
    country: draft.country,
    isPrimary: draft.isPrimary,
  };
}

export async function listAddresses(
  userId: string,
  personId: string,
  familyId?: string,
): Promise<Address[]> {
  const scope = familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
  return withScope(scope, async (db) => {
    const rows = await db.address.findMany({
      where: { personId },
      orderBy: [{ isPrimary: "desc" }, { label: "asc" }],
    });
    return rows.map(mapAddress);
  });
}

export async function findAddress(
  userId: string,
  addressId: string,
  familyId?: string,
): Promise<Address | null> {
  const scope = familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
  return withScope(scope, async (db) => {
    const row = await db.address.findFirst({ where: { id: addressId } });
    return row ? mapAddress(row) : null;
  });
}

export async function createAddress(
  userId: string,
  personId: string,
  draft: AddressDraft,
  familyId?: string,
): Promise<Address> {
  const scope = familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
  return withScope(scope, async (db) => {
    if (draft.isPrimary) {
      await db.address.updateMany({ where: { personId, isPrimary: true }, data: { isPrimary: false } });
    }
    const id = createId("addr");
    await db.address.create({
      data: { id, personId, ...addressFields(draft), updatedAt: new Date() },
    });
    const row = await db.address.findFirst({ where: { id } });
    return mapAddress(row as Row);
  });
}

export async function updateAddress(
  userId: string,
  personId: string,
  addressId: string,
  draft: AddressDraft,
  familyId?: string,
): Promise<Address | null> {
  const scope = familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
  return withScope(scope, async (db) => {
    const current = await db.address.findFirst({ where: { id: addressId, personId } });
    if (!current) {
      return null;
    }
    if (draft.isPrimary) {
      await db.address.updateMany({
        where: { personId, isPrimary: true },
        data: { isPrimary: false },
      });
    }
    await db.address.updateMany({
      where: { id: addressId, personId },
      data: { ...addressFields(draft), updatedAt: new Date() },
    });
    const row = await db.address.findFirst({ where: { id: addressId } });
    return row ? mapAddress(row) : null;
  });
}

export async function deleteAddress(
  userId: string,
  personId: string,
  addressId: string,
  familyId?: string,
): Promise<boolean> {
  const scope = familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
  return withScope(scope, async (db) => {
    const current = await db.address.findFirst({ where: { id: addressId, personId } });
    if (!current) {
      return false;
    }
    await db.address.deleteMany({ where: { id: addressId, personId } });
    return true;
  });
}

export async function promotePrimaryAddress(
  userId: string,
  personId: string,
  familyId?: string,
): Promise<void> {
  const scope = familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
  await withScope(scope, async (db) => {
    const remaining = await db.address.findMany({
      where: { personId },
      orderBy: { createdAt: "asc" },
    });
    if (remaining.length === 0 || remaining.some((row) => asBoolean(row.isPrimary))) {
      return;
    }
    await db.address.updateMany({
      where: { id: asString(remaining[0]?.id) },
      data: { isPrimary: true },
    });
  });
}

async function pendingInvitePersonIds(
  db: { familyInvite: { findMany: (args?: object) => Promise<Row[]> } },
  familyId: string,
) {
  const invites = await db.familyInvite.findMany({ where: { familyId, status: "pending" } });
  return new Set(invites.map((invite) => asString(invite.personId)));
}

async function mapContact(
  db: {
    person: { findFirst: (args?: object) => Promise<Row | null> };
    familyMembership: { findFirst: (args?: object) => Promise<Row | null> };
    emergencyContactRelationship: { findMany: (args?: object) => Promise<Row[]> };
    address: { findMany: (args?: object) => Promise<Row[]> };
  },
  row: Row,
  pending: Set<string>,
): Promise<EmergencyContact> {
  const personId = asString(row.personId);
  const familyId = asString(row.familyId);
  const personRow = await db.person.findFirst({ where: { id: personId } });
  const membership = await db.familyMembership.findFirst({ where: { familyId, personId } });
  const relationshipRows = await db.emergencyContactRelationship.findMany({
    where: { emergencyContactId: asString(row.id) },
    orderBy: { createdAt: "asc" },
  });
  const relationships: EmergencyContactRelationship[] = [];
  for (const relationship of relationshipRows) {
    const memberPersonId = asString(relationship.memberPersonId);
    const member = await db.person.findFirst({ where: { id: memberPersonId } });
    const memberName = householdName(member ? mapPerson(member) : null);
    const relation = asString(relationship.relationship);
    relationships.push({
      id: asString(relationship.id),
      memberPersonId,
      memberName,
      relationship: relation,
      label: relationshipLabel(memberName, relation),
    });
  }
  const addresses = (
    await db.address.findMany({
      where: { personId },
      orderBy: [{ isPrimary: "desc" }, { label: "asc" }],
    })
  ).map(mapAddress);
  const priority = asString(row.priority);
  return {
    id: asString(row.id),
    familyId,
    personId,
    priority: isEmergencyPriority(priority) ? priority : "secondary",
    notes: asString(row.notes),
    person: mapPerson(personRow ?? { id: personId }),
    member: Boolean(membership),
    pendingInvite: pending.has(personId),
    relationships,
    addresses,
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

export async function listEmergencyContacts(userId: string, familyId: string): Promise<EmergencyContact[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const pending = await pendingInvitePersonIds(db, familyId);
    const rows = await db.emergencyContact.findMany({
      where: { familyId },
      orderBy: { priority: "asc" },
    });
    const contacts: EmergencyContact[] = [];
    for (const row of rows) {
      contacts.push(await mapContact(db, row, pending));
    }
    return contacts.sort((left, right) => left.priority.localeCompare(right.priority));
  });
}

export async function findEmergencyContact(
  userId: string,
  familyId: string,
  contactId: string,
): Promise<EmergencyContact | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.emergencyContact.findFirst({ where: { id: contactId, familyId } });
    if (!row) {
      return null;
    }
    return mapContact(db, row, await pendingInvitePersonIds(db, familyId));
  });
}

export async function findEmergencyContactByPriority(
  userId: string,
  familyId: string,
  priority: EmergencyPriority,
): Promise<EmergencyContact | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.emergencyContact.findFirst({ where: { familyId, priority } });
    if (!row) {
      return null;
    }
    return mapContact(db, row, await pendingInvitePersonIds(db, familyId));
  });
}

export async function findEmergencyContactByPerson(
  userId: string,
  familyId: string,
  personId: string,
): Promise<EmergencyContact | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.emergencyContact.findFirst({ where: { familyId, personId } });
    if (!row) {
      return null;
    }
    return mapContact(db, row, await pendingInvitePersonIds(db, familyId));
  });
}

export async function createEmergencyContactRecord(
  userId: string,
  familyId: string,
  input: { personId: string; priority: EmergencyPriority; notes: string },
): Promise<EmergencyContact> {
  const id = createId("emc");
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.emergencyContact.create({
      data: {
        id,
        familyId,
        personId: input.personId,
        priority: input.priority,
        notes: input.notes,
        updatedAt: new Date(),
      },
    });
  });
  const created = await findEmergencyContact(userId, familyId, id);
  if (!created) {
    throw new Error("Emergency contact was not saved");
  }
  return created;
}

export async function updateEmergencyContactRecord(
  userId: string,
  familyId: string,
  contactId: string,
  input: { priority?: EmergencyPriority; notes?: string; personId?: string },
): Promise<EmergencyContact | null> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.emergencyContact.updateMany({
      where: { id: contactId, familyId },
      data: {
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.personId !== undefined ? { personId: input.personId } : {}),
        updatedAt: new Date(),
      },
    });
  });
  return findEmergencyContact(userId, familyId, contactId);
}

export async function replaceEmergencyContactRelationships(
  userId: string,
  familyId: string,
  contactId: string,
  relationships: Array<{ memberPersonId: string; relationship: string }>,
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.emergencyContactRelationship.deleteMany({ where: { emergencyContactId: contactId, familyId } });
    for (const relationship of relationships) {
      await db.emergencyContactRelationship.create({
        data: {
          id: createId("emr"),
          familyId,
          emergencyContactId: contactId,
          memberPersonId: relationship.memberPersonId,
          relationship: relationship.relationship,
          updatedAt: new Date(),
        },
      });
    }
  });
}

export async function deleteEmergencyContactRecord(
  userId: string,
  familyId: string,
  contactId: string,
): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await db.emergencyContact.findFirst({ where: { id: contactId, familyId } });
    if (!current) {
      return false;
    }
    await db.emergencyContact.deleteMany({ where: { id: contactId, familyId } });
    return true;
  });
}

