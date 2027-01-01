import {
  EMERGENCY_PRIORITY_ORDER,
  isDirectoryEmergencyPriority,
  relationshipLabel,
  type DirectoryEmergencyPriority,
} from "@/lib/emergency-contacts";
import { householdName } from "@/lib/person-name";
import { loadAddressesByPerson, loadPersonAddresses } from "@/server/db/contact-records";
import { listConnectionInvites, listConnectionsForFamily, getPersonMembership } from "@/server/db/connection-records";
import type { FamilyConnection, FamilyConnectionInvite } from "@/server/family/types";
import { asIso, asString } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { createId, withScope } from "@/server/db/scoped";
import type {
  ExtendedFamilyContact,
  ExtendedFamilyContactRelationship,
} from "@/server/extended-family/types";
import { isConnectionRelationship, type ConnectionRelationship } from "@/server/family/constants";

type Row = Record<string, unknown>;

type DirectoryDb = {
  person: {
    findFirst: (args?: object) => Promise<Row | null>;
    findMany: (args?: object) => Promise<Row[]>;
  };
  familyMembership: {
    findFirst: (args?: object) => Promise<Row | null>;
    findMany: (args?: object) => Promise<Row[]>;
  };
  extendedFamilyContact: { findMany: (args?: object) => Promise<Row[]> };
  extendedFamilyContactRelationship: { findMany: (args?: object) => Promise<Row[]> };
  address: { findMany: (args?: object) => Promise<Row[]> };
  personAddress: { findMany: (args?: object) => Promise<Row[]> };
};

async function connectionState(
  userId: string,
  familyId: string,
  personId: string,
  email: string | null,
  member: boolean,
  connections?: FamilyConnection[],
  invites?: FamilyConnectionInvite[],
): Promise<{ otherFamilyId: string | null; connected: boolean; pendingInvite: boolean }> {
  if (member) {
    return { otherFamilyId: familyId, connected: false, pendingInvite: false };
  }
  const membership = await getPersonMembership(userId, personId);
  const otherFamilyId = membership && membership.familyId !== familyId ? membership.familyId : null;
  const familyConnections = connections ?? (await listConnectionsForFamily(userId, familyId));
  const familyInvites = invites ?? (await listConnectionInvites(userId, familyId));
  const connected = Boolean(
    otherFamilyId && familyConnections.some((connection) => connection.otherFamilyId === otherFamilyId && connection.status === "accepted"),
  );
  const pendingConnection = Boolean(
    otherFamilyId && familyConnections.some((connection) => connection.otherFamilyId === otherFamilyId && connection.status === "pending"),
  );
  const pendingEmail = Boolean(email && familyInvites.some((invite) => invite.email === email && invite.status === "pending"));
  return {
    otherFamilyId,
    connected,
    pendingInvite: pendingConnection || pendingEmail,
  };
}

async function mapContact(db: DirectoryDb, userId: string, row: Row): Promise<ExtendedFamilyContact> {
  const personId = asString(row.personId);
  const familyId = asString(row.familyId);
  const personRow = await db.person.findFirst({ where: { id: personId } });
  const membership = await db.familyMembership.findFirst({ where: { familyId, personId } });
  const person = mapPerson(personRow ?? { id: personId });
  // Claimed accounts keep suffix and maiden name behind visibility. Directory people without an account are managed here.
  if (person.userId) {
    delete person.suffix;
    delete person.maidenName;
  }
  const contactEmail = asString(row.contactEmail);
  if (contactEmail && !person.email) {
    person.email = contactEmail;
  }
  const relationshipRows = await db.extendedFamilyContactRelationship.findMany({
    where: { extendedFamilyContactId: asString(row.id) },
    orderBy: { createdAt: "asc" },
  });
  const relationships: ExtendedFamilyContactRelationship[] = [];
  for (const relationship of relationshipRows) {
    const memberPersonId = asString(relationship.memberPersonId);
    const member = await db.person.findFirst({ where: { id: memberPersonId } });
    const memberName = householdName(member ? mapPerson(member) : null);
    const relation = asString(relationship.relationship);
    const relatedThrough = asString(relationship.relatedThrough);
    relationships.push({
      id: asString(relationship.id),
      memberPersonId,
      memberName,
      relationship: relation,
      relatedThrough,
      label: relationshipLabel(memberName, relation, relatedThrough),
    });
  }
  const member = Boolean(membership);
  const state = await connectionState(userId, familyId, personId, person.email, member);
  const relationship = asString(row.relationship, "other");
  const emergencyPriority = asString(row.emergencyPriority, "none");
  return {
    id: asString(row.id),
    familyId,
    personId,
    relationship: isConnectionRelationship(relationship) ? relationship : "other",
    emergencyPriority: isDirectoryEmergencyPriority(emergencyPriority) ? emergencyPriority : "none",
    notes: asString(row.notes),
    contactEmail,
    deceased: row.deceased === true,
    person,
    member,
    otherFamilyId: state.otherFamilyId,
    connected: state.connected,
    pendingInvite: state.pendingInvite,
    relationships,
    addresses: await loadPersonAddresses(db, personId),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

export async function listExtendedFamilyContacts(userId: string, familyId: string): Promise<ExtendedFamilyContact[]> {
  const [connections, invites] = await Promise.all([
    listConnectionsForFamily(userId, familyId),
    listConnectionInvites(userId, familyId),
  ]);
  const contacts = await withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.extendedFamilyContact.findMany({
      where: { familyId },
      orderBy: { createdAt: "asc" },
    });
    if (rows.length === 0) {
      return [];
    }
    const personIds = [...new Set(rows.map((row) => asString(row.personId)).filter(Boolean))];
    const contactIds = rows.map((row) => asString(row.id));
    const [peopleRows, membershipRows, relationshipRows, addressesByPerson] = await Promise.all([
      db.person.findMany({ where: { id: { in: personIds } } }),
      db.familyMembership.findMany({ where: { familyId, personId: { in: personIds } } }),
      db.extendedFamilyContactRelationship.findMany({
        where: { extendedFamilyContactId: { in: contactIds } },
        orderBy: { createdAt: "asc" },
      }),
      loadAddressesByPerson(db, personIds),
    ]);
    const peopleById = new Map(peopleRows.map((row) => [asString(row.id), row]));
    const memberIds = new Set(membershipRows.map((row) => asString(row.personId)));
    const relatedMemberIds = [...new Set(relationshipRows.map((row) => asString(row.memberPersonId)).filter(Boolean))];
    const relatedMemberRows = relatedMemberIds.length
      ? await db.person.findMany({ where: { id: { in: relatedMemberIds } } })
      : [];
    const relatedMembersById = new Map(relatedMemberRows.map((row) => [asString(row.id), row]));
    const relationshipsByContact = new Map<string, ExtendedFamilyContactRelationship[]>();
    for (const relationship of relationshipRows) {
      const contactId = asString(relationship.extendedFamilyContactId);
      const memberPersonId = asString(relationship.memberPersonId);
      const member = relatedMembersById.get(memberPersonId);
      const memberName = householdName(member ? mapPerson(member) : null);
      const relation = asString(relationship.relationship);
      const relatedThrough = asString(relationship.relatedThrough);
      const current = relationshipsByContact.get(contactId) ?? [];
      current.push({
        id: asString(relationship.id),
        memberPersonId,
        memberName,
        relationship: relation,
        relatedThrough,
        label: relationshipLabel(memberName, relation, relatedThrough),
      });
      relationshipsByContact.set(contactId, current);
    }
    const mapped: ExtendedFamilyContact[] = [];
    for (const row of rows) {
      const personId = asString(row.personId);
      const person = mapPerson(peopleById.get(personId) ?? { id: personId });
      if (person.userId) {
        delete person.suffix;
        delete person.maidenName;
      }
      const contactEmail = asString(row.contactEmail);
      if (contactEmail && !person.email) {
        person.email = contactEmail;
      }
      const member = memberIds.has(personId);
      const relationship = asString(row.relationship, "other");
      const emergencyPriority = asString(row.emergencyPriority, "none");
      mapped.push({
        id: asString(row.id),
        familyId,
        personId,
        relationship: isConnectionRelationship(relationship) ? relationship : "other",
        emergencyPriority: isDirectoryEmergencyPriority(emergencyPriority) ? emergencyPriority : "none",
        notes: asString(row.notes),
        contactEmail,
        deceased: row.deceased === true,
        person,
        member,
        otherFamilyId: member ? familyId : null,
        connected: false,
        pendingInvite: false,
        relationships: relationshipsByContact.get(asString(row.id)) ?? [],
        addresses: addressesByPerson.get(personId) ?? [],
        createdAt: asIso(row.createdAt) ?? "",
        updatedAt: asIso(row.updatedAt) ?? "",
      });
    }
    return mapped;
  });
  const withState = await Promise.all(
    contacts.map(async (contact) => {
      const state = await connectionState(
        userId,
        familyId,
        contact.personId,
        contact.person.email,
        contact.member,
        connections,
        invites,
      );
      return { ...contact, ...state };
    }),
  );
  return withState.sort(
    (left, right) =>
      EMERGENCY_PRIORITY_ORDER[left.emergencyPriority] - EMERGENCY_PRIORITY_ORDER[right.emergencyPriority] ||
      left.person.displayName.localeCompare(right.person.displayName),
  );
}

export async function findExtendedFamilyContact(
  userId: string,
  familyId: string,
  contactId: string,
): Promise<ExtendedFamilyContact | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.extendedFamilyContact.findFirst({ where: { id: contactId, familyId } });
    if (!row) {
      return null;
    }
    return mapContact(db, userId, row);
  });
}

export async function findExtendedFamilyContactByPerson(
  userId: string,
  familyId: string,
  personId: string,
): Promise<ExtendedFamilyContact | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.extendedFamilyContact.findFirst({ where: { familyId, personId } });
    if (!row) {
      return null;
    }
    return mapContact(db, userId, row);
  });
}

export async function findExtendedFamilyContactByEmergencyPriority(
  userId: string,
  familyId: string,
  emergencyPriority: DirectoryEmergencyPriority,
): Promise<ExtendedFamilyContact | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.extendedFamilyContact.findFirst({ where: { familyId, emergencyPriority } });
    if (!row) {
      return null;
    }
    return mapContact(db, userId, row);
  });
}

export async function createExtendedFamilyContactRecord(
  userId: string,
  familyId: string,
  input: {
    personId: string;
    relationship: ConnectionRelationship;
    emergencyPriority: DirectoryEmergencyPriority;
    notes: string;
    contactEmail?: string;
    deceased?: boolean;
  },
): Promise<ExtendedFamilyContact> {
  const id = createId("efc");
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.extendedFamilyContact.create({
      data: {
        id,
        familyId,
        personId: input.personId,
        relationship: input.relationship,
        emergencyPriority: input.emergencyPriority,
        notes: input.notes,
        contactEmail: input.contactEmail ?? "",
        deceased: input.deceased ?? false,
        updatedAt: new Date(),
      },
    });
  });
  const created = await findExtendedFamilyContact(userId, familyId, id);
  if (!created) {
    throw new Error("Extended family person was not saved");
  }
  return created;
}

export async function updateExtendedFamilyContactRecord(
  userId: string,
  familyId: string,
  contactId: string,
  input: {
    relationship?: ConnectionRelationship;
    emergencyPriority?: DirectoryEmergencyPriority;
    notes?: string;
    contactEmail?: string;
    deceased?: boolean;
  },
): Promise<ExtendedFamilyContact | null> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.extendedFamilyContact.updateMany({
      where: { id: contactId, familyId },
      data: {
        ...(input.relationship !== undefined ? { relationship: input.relationship } : {}),
        ...(input.emergencyPriority !== undefined ? { emergencyPriority: input.emergencyPriority } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
        ...(input.deceased !== undefined ? { deceased: input.deceased } : {}),
        updatedAt: new Date(),
      },
    });
  });
  return findExtendedFamilyContact(userId, familyId, contactId);
}

export async function replaceExtendedFamilyContactRelationships(
  userId: string,
  familyId: string,
  contactId: string,
  relationships: Array<{ memberPersonId: string; relationship: string; relatedThrough?: string }>,
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.extendedFamilyContactRelationship.deleteMany({
      where: { extendedFamilyContactId: contactId, familyId },
    });
    for (const relationship of relationships) {
      await db.extendedFamilyContactRelationship.create({
        data: {
          id: createId("efr"),
          familyId,
          extendedFamilyContactId: contactId,
          memberPersonId: relationship.memberPersonId,
          relationship: relationship.relationship,
          relatedThrough: relationship.relatedThrough ?? "",
          updatedAt: new Date(),
        },
      });
    }
  });
}

export async function deleteExtendedFamilyContactRecord(
  userId: string,
  familyId: string,
  contactId: string,
): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await db.extendedFamilyContact.findFirst({ where: { id: contactId, familyId } });
    if (!current) {
      return false;
    }
    await db.extendedFamilyContact.deleteMany({ where: { id: contactId, familyId } });
    return true;
  });
}
