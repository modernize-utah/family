import type { Address, AddressDraft, AddressPerson } from "@/lib/addresses";
import {
  EMERGENCY_PRIORITY_ORDER,
  isEmergencyPriority,
  relationshipLabel,
  type EmergencyPriority,
} from "@/lib/emergency-contacts";
import { householdName } from "@/lib/person-name";
import { asBoolean, asIso, asString } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { createId, withScope } from "@/server/db/scoped";
import type { EmergencyContact, EmergencyContactRelationship } from "@/server/contacts/types";

type Row = Record<string, unknown>;

function addressScope(userId: string, familyId?: string) {
  return familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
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
  };
}

async function peopleForAddresses(
  db: {
    personAddress: { findMany: (args?: object) => Promise<Row[]> };
    person: { findFirst: (args?: object) => Promise<Row | null> };
  },
  addressIds: string[],
): Promise<Map<string, AddressPerson[]>> {
  const people = new Map<string, AddressPerson[]>();
  if (addressIds.length === 0) {
    return people;
  }
  const links = await db.personAddress.findMany({ where: { addressId: { in: addressIds } } });
  for (const link of links) {
    const addressId = asString(link.addressId);
    const personId = asString(link.personId);
    const person = await db.person.findFirst({ where: { id: personId } });
    const name = householdName(person ? mapPerson(person) : null);
    const current = people.get(addressId) ?? [];
    current.push({ personId, name });
    people.set(addressId, current);
  }
  return people;
}

function mapLinkedAddress(row: Row, personId: string, isPrimary: boolean, people: AddressPerson[]): Address {
  return {
    id: asString(row.id),
    personId,
    label: asString(row.label),
    line1: asString(row.line1),
    line2: asString(row.line2),
    city: asString(row.city),
    region: asString(row.region),
    postalCode: asString(row.postalCode),
    country: asString(row.country),
    isPrimary,
    people,
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

async function loadPersonAddresses(
  db: {
    personAddress: { findMany: (args?: object) => Promise<Row[]> };
    address: { findMany: (args?: object) => Promise<Row[]> };
    person: { findFirst: (args?: object) => Promise<Row | null> };
  },
  personId: string,
): Promise<Address[]> {
  const links = await db.personAddress.findMany({ where: { personId } });
  const addressIds = links.map((link) => asString(link.addressId));
  if (addressIds.length === 0) {
    return [];
  }
  const rows = await db.address.findMany({ where: { id: { in: addressIds } } });
  const byId = new Map(rows.map((row) => [asString(row.id), row]));
  const people = await peopleForAddresses(db, addressIds);
  return links
    .map((link) => {
      const addressId = asString(link.addressId);
      const row = byId.get(addressId);
      if (!row) {
        return null;
      }
      return mapLinkedAddress(row, personId, asBoolean(link.isPrimary), people.get(addressId) ?? []);
    })
    .filter((address): address is Address => Boolean(address))
    .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary) || left.label.localeCompare(right.label));
}

export async function listAddresses(
  userId: string,
  personId: string,
  familyId?: string,
): Promise<Address[]> {
  return withScope(addressScope(userId, familyId), async (db) => loadPersonAddresses(db, personId));
}

export async function listFamilyAddresses(userId: string, familyId: string, personIds: string[]): Promise<Address[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    if (personIds.length === 0) {
      return [];
    }
    const links = await db.personAddress.findMany({ where: { personId: { in: personIds } } });
    const addressIds = [...new Set(links.map((link) => asString(link.addressId)))];
    if (addressIds.length === 0) {
      return [];
    }
    const rows = await db.address.findMany({ where: { id: { in: addressIds } } });
    const people = await peopleForAddresses(db, addressIds);
    return rows
      .map((row) => {
        const addressId = asString(row.id);
        const occupants = people.get(addressId) ?? [];
        return mapLinkedAddress(row, occupants[0]?.personId ?? "", false, occupants);
      })
      .sort((left, right) => left.label.localeCompare(right.label) || left.line1.localeCompare(right.line1));
  });
}

export async function findAddress(
  userId: string,
  addressId: string,
  familyId?: string,
  personId?: string,
): Promise<Address | null> {
  return withScope(addressScope(userId, familyId), async (db) => {
    const row = await db.address.findFirst({ where: { id: addressId } });
    if (!row) {
      return null;
    }
    const people = (await peopleForAddresses(db, [addressId])).get(addressId) ?? [];
    if (personId) {
      const link = await db.personAddress.findFirst({ where: { addressId, personId } });
      if (!link) {
        return null;
      }
      return mapLinkedAddress(row, personId, asBoolean(link.isPrimary), people);
    }
    return mapLinkedAddress(row, people[0]?.personId ?? "", false, people);
  });
}

async function setPrimaryLink(
  db: { personAddress: { updateMany: (args: { where?: object; data: Record<string, unknown> }) => Promise<unknown> } },
  personId: string,
  addressId: string,
  isPrimary: boolean,
) {
  if (isPrimary) {
    await db.personAddress.updateMany({
      where: { personId, isPrimary: true },
      data: { isPrimary: false, updatedAt: new Date() },
    });
  }
  await db.personAddress.updateMany({
    where: { personId, addressId },
    data: { isPrimary, updatedAt: new Date() },
  });
}

async function ensurePersonLink(
  db: {
    personAddress: {
      findFirst: (args?: object) => Promise<Row | null>;
      create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
    };
  },
  personId: string,
  addressId: string,
  isPrimary: boolean,
) {
  const existing = await db.personAddress.findFirst({ where: { personId, addressId } });
  if (existing) {
    return;
  }
  await db.personAddress.create({
    data: {
      id: createId("pad"),
      personId,
      addressId,
      isPrimary,
      updatedAt: new Date(),
    },
  });
}

export async function createAddress(
  userId: string,
  personId: string,
  draft: AddressDraft,
  familyId?: string,
  personIds: string[] = [],
): Promise<Address> {
  const id = createId("addr");
  await withScope(addressScope(userId, familyId), async (db) => {
    await db.address.create({
      data: { id, ...addressFields(draft), updatedAt: new Date() },
    });
    const occupants = [...new Set([personId, ...personIds])];
    for (const occupantId of occupants) {
      const existingCount = (await db.personAddress.findMany({ where: { personId: occupantId } })).length;
      const makePrimary = occupantId === personId ? draft.isPrimary : existingCount === 0;
      if (makePrimary) {
        await db.personAddress.updateMany({
          where: { personId: occupantId, isPrimary: true },
          data: { isPrimary: false, updatedAt: new Date() },
        });
      }
      await ensurePersonLink(db, occupantId, id, makePrimary);
    }
  });
  const created = await findAddress(userId, id, familyId, personId);
  if (!created) {
    throw new Error("Address was not saved");
  }
  return created;
}

export async function linkAddress(
  userId: string,
  personId: string,
  addressId: string,
  isPrimary: boolean,
  familyId?: string,
  personIds: string[] = [],
): Promise<Address | null> {
  const existing = await findAddress(userId, addressId, familyId);
  if (!existing) {
    return null;
  }
  await withScope(addressScope(userId, familyId), async (db) => {
    const occupants = [...new Set([personId, ...personIds])];
    for (const occupantId of occupants) {
      const existingCount = (await db.personAddress.findMany({ where: { personId: occupantId } })).length;
      if (occupantId !== personId && existingCount >= 10) {
        continue;
      }
      const makePrimary = occupantId === personId ? isPrimary : existingCount === 0;
      if (makePrimary) {
        await db.personAddress.updateMany({
          where: { personId: occupantId, isPrimary: true },
          data: { isPrimary: false, updatedAt: new Date() },
        });
      }
      await ensurePersonLink(db, occupantId, addressId, makePrimary);
      if (makePrimary) {
        await setPrimaryLink(db, occupantId, addressId, true);
      }
    }
  });
  return findAddress(userId, addressId, familyId, personId);
}

export async function updateAddress(
  userId: string,
  personId: string,
  addressId: string,
  draft: AddressDraft,
  familyId?: string,
  personIds?: string[],
): Promise<Address | null> {
  return withScope(addressScope(userId, familyId), async (db) => {
    const current = await db.personAddress.findFirst({ where: { addressId, personId } });
    if (!current) {
      return null;
    }
    await db.address.updateMany({
      where: { id: addressId },
      data: { ...addressFields(draft), updatedAt: new Date() },
    });
    await setPrimaryLink(db, personId, addressId, draft.isPrimary);
    if (personIds) {
      const occupants = [...new Set([personId, ...personIds])];
      const links = await db.personAddress.findMany({ where: { addressId } });
      for (const link of links) {
        const occupantId = asString(link.personId);
        if (!occupants.includes(occupantId)) {
          const wasPrimary = asBoolean(link.isPrimary);
          await db.personAddress.deleteMany({ where: { addressId, personId: occupantId } });
          if (wasPrimary) {
            const remaining = await db.personAddress.findMany({
              where: { personId: occupantId },
              orderBy: { createdAt: "asc" },
            });
            if (remaining.length > 0 && !remaining.some((row) => asBoolean(row.isPrimary))) {
              await db.personAddress.updateMany({
                where: { id: asString(remaining[0]?.id) },
                data: { isPrimary: true, updatedAt: new Date() },
              });
            }
          }
        }
      }
      for (const occupantId of occupants) {
        await ensurePersonLink(db, occupantId, addressId, false);
      }
    }
    const row = await db.address.findFirst({ where: { id: addressId } });
    if (!row) {
      return null;
    }
    const people = (await peopleForAddresses(db, [addressId])).get(addressId) ?? [];
    const link = await db.personAddress.findFirst({ where: { addressId, personId } });
    return mapLinkedAddress(row, personId, asBoolean(link?.isPrimary), people);
  });
}

export async function deleteAddress(
  userId: string,
  personId: string,
  addressId: string,
  familyId?: string,
): Promise<boolean> {
  return withScope(addressScope(userId, familyId), async (db) => {
    const current = await db.personAddress.findFirst({ where: { addressId, personId } });
    if (!current) {
      return false;
    }
    await db.personAddress.deleteMany({ where: { addressId, personId } });
    const remaining = await db.personAddress.findMany({ where: { addressId } });
    if (remaining.length === 0) {
      await db.address.deleteMany({ where: { id: addressId } });
    }
    return true;
  });
}

export async function promotePrimaryAddress(
  userId: string,
  personId: string,
  familyId?: string,
): Promise<void> {
  await withScope(addressScope(userId, familyId), async (db) => {
    const remaining = await db.personAddress.findMany({
      where: { personId },
      orderBy: { createdAt: "asc" },
    });
    if (remaining.length === 0 || remaining.some((row) => asBoolean(row.isPrimary))) {
      return;
    }
    await db.personAddress.updateMany({
      where: { id: asString(remaining[0]?.id) },
      data: { isPrimary: true, updatedAt: new Date() },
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
    personAddress: { findMany: (args?: object) => Promise<Row[]> };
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
  const addresses = await loadPersonAddresses(db, personId);
  const priority = asString(row.priority);
  return {
    id: asString(row.id),
    familyId,
    personId,
    priority: isEmergencyPriority(priority) ? priority : "alternate",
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
    return contacts.sort(
      (left, right) =>
        EMERGENCY_PRIORITY_ORDER[left.priority] - EMERGENCY_PRIORITY_ORDER[right.priority] ||
        left.person.displayName.localeCompare(right.person.displayName),
    );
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

