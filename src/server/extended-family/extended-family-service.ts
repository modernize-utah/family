import {
  CONTACT_NOTES_MAX,
  CONTACT_RELATIONSHIP_MAX,
  isDirectoryEmergencyPriority,
  isExclusiveEmergencyPriority,
  type DirectoryEmergencyPriority,
} from "@/lib/emergency-contacts";
import type { Actor } from "@/server/auth/actor";
import {
  createExtendedFamilyContactRecord,
  deleteExtendedFamilyContactRecord,
  findExtendedFamilyContact,
  findExtendedFamilyContactByEmergencyPriority,
  findExtendedFamilyContactByPerson,
  listExtendedFamilyContacts,
  replaceExtendedFamilyContactRelationships,
  updateExtendedFamilyContactRecord,
} from "@/server/db/extended-family-records";
import { getPersonMembership } from "@/server/db/connection-records";
import {
  createPersonRecord,
  findFamilyForUser,
  findPersonById,
  getFamilyForUser,
  getMembership,
  getMembershipForUser,
  listFamilyMembers,
  updatePersonDetailsRecord,
} from "@/server/db/family-records";
import { isUniqueConflict } from "@/server/db/map";
import { ensurePersonForUser, findPersonByEmail, findUserByEmail } from "@/server/db/profile-records";
import type { ExtendedFamilyContact, ExtendedFamilyContactInput } from "@/server/extended-family/types";
import { canManageFamilyMembers, isConnectionRelationship, type ConnectionRelationship } from "@/server/family/constants";
import { normalizeEmail } from "@/server/family/email";
import { normalizePersonDetails } from "@/server/family/person-fields";
import type { FamilyService } from "@/server/family/family-service";
import type { Family, FamilyMember } from "@/server/family/types";
import type { Person } from "@/server/profile/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

async function resolveFamily(userId: string, idOrSlug: string): Promise<Family> {
  const family = (await findFamilyForUser(userId, idOrSlug)) ?? (await getFamilyForUser(userId, idOrSlug));
  if (!family) {
    throw new NotFoundError("Family not found");
  }
  return family;
}

async function requireMember(userId: string, familyId: string): Promise<FamilyMember> {
  const membership = await getMembershipForUser(userId, familyId);
  if (!membership) {
    throw new NotFoundError("Family not found");
  }
  return membership;
}

async function requireEditor(userId: string, familyId: string): Promise<FamilyMember> {
  const membership = await requireMember(userId, familyId);
  if (!canManageFamilyMembers(membership)) {
    throw new ForbiddenError("You cannot change this family");
  }
  return membership;
}

function normalizeNotes(value: string | null | undefined): string {
  const notes = value?.trim() ?? "";
  if (notes.length > CONTACT_NOTES_MAX) {
    throw new ValidationError(`Notes must be ${CONTACT_NOTES_MAX} characters or fewer`);
  }
  return notes;
}

function normalizeRelationship(value: string | undefined): ConnectionRelationship {
  const relationship = value?.trim() || "other";
  if (!isConnectionRelationship(relationship)) {
    throw new ValidationError("Unknown relationship");
  }
  return relationship;
}

function normalizeEmergencyPriority(value: string | undefined): DirectoryEmergencyPriority {
  const priority = value?.trim() || "none";
  if (!isDirectoryEmergencyPriority(priority)) {
    throw new ValidationError("Choose none, primary, secondary, or alternate");
  }
  return priority;
}

function normalizeRelationships(
  relationships: ExtendedFamilyContactInput["relationships"],
  members: FamilyMember[],
): Array<{ memberPersonId: string; relationship: string; relatedThrough: string }> {
  if (!relationships) {
    return [];
  }
  const memberIds = new Set(members.map((member) => member.personId));
  const seen = new Set<string>();
  const next: Array<{ memberPersonId: string; relationship: string; relatedThrough: string }> = [];
  for (const entry of relationships) {
    const memberPersonId = entry.memberPersonId?.trim() ?? "";
    const relationship = entry.relationship?.trim() ?? "";
    const relatedThrough = entry.relatedThrough?.trim() ?? "";
    if (!memberPersonId && !relationship && !relatedThrough) {
      continue;
    }
    if (!memberIds.has(memberPersonId)) {
      throw new ValidationError("Choose a family member for each relationship");
    }
    if (!relationship) {
      throw new ValidationError("Relationship is required");
    }
    if (relationship.length > CONTACT_RELATIONSHIP_MAX) {
      throw new ValidationError(`Relationship must be ${CONTACT_RELATIONSHIP_MAX} characters or fewer`);
    }
    if (relatedThrough.length > CONTACT_RELATIONSHIP_MAX) {
      throw new ValidationError(`Related through must be ${CONTACT_RELATIONSHIP_MAX} characters or fewer`);
    }
    if (seen.has(memberPersonId)) {
      throw new ValidationError("Each family member can have one relationship to this person");
    }
    seen.add(memberPersonId);
    next.push({ memberPersonId, relationship, relatedThrough });
  }
  return next;
}

async function resolveDirectoryPerson(
  userId: string,
  familyId: string,
  input: ExtendedFamilyContactInput,
): Promise<Person> {
  if (input.personId) {
    const member = await getMembership(userId, familyId, input.personId);
    if (member) {
      return member.person;
    }
    const existing = await findPersonById(userId, input.personId, familyId);
    if (existing) {
      return existing;
    }
    throw new NotFoundError("Person not found");
  }

  const details = normalizePersonDetails(input, { requireGivenName: true });
  const email = normalizeEmail(input.email);
  if (email) {
    let person = await findPersonByEmail(email);
    if (!person) {
      const user = await findUserByEmail(email);
      if (user) {
        person = await ensurePersonForUser({ id: user.id, name: user.name, email: user.email });
      }
    }
    if (person) {
      return person;
    }
  }

  try {
    return await createPersonRecord(userId, familyId, {
      givenName: details.givenName ?? "",
      middleName: details.middleName,
      familyName: details.familyName ?? "",
      suffix: details.suffix,
      maidenName: details.maidenName,
      email,
      altEmail: details.altEmail,
      phone: details.phone,
      birthDate: details.birthDate,
      sex: details.sex,
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("That email is already in use");
    }
    throw error;
  }
}

async function maybeUpdateDirectoryPerson(
  userId: string,
  familyId: string,
  contact: ExtendedFamilyContact,
  input: Partial<ExtendedFamilyContactInput>,
) {
  if (contact.person.userId) {
    return;
  }
  const wantsDetails =
    input.givenName !== undefined ||
    input.middleName !== undefined ||
    input.familyName !== undefined ||
    input.suffix !== undefined ||
    input.maidenName !== undefined ||
    input.preferredName !== undefined ||
    input.email !== undefined ||
    input.altEmail !== undefined ||
    input.phone !== undefined ||
    input.birthDate !== undefined ||
    input.sex !== undefined;
  if (!wantsDetails) {
    return;
  }
  const details = normalizePersonDetails({ ...input, email: input.email ?? contact.person.email });
  try {
    await updatePersonDetailsRecord(userId, familyId, contact.personId, {
      givenName: details.givenName,
      middleName: details.middleName,
      familyName: details.familyName,
      suffix: details.suffix,
      maidenName: details.maidenName,
      preferredName: details.preferredName,
      email: input.email === undefined || contact.contactEmail ? undefined : normalizeEmail(input.email),
      altEmail: details.altEmail,
      phone: details.phone,
      birthDate: details.birthDate,
      sex: details.sex,
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("That email is already in use");
    }
    throw error;
  }
}

async function assertExclusivePriority(
  userId: string,
  familyId: string,
  priority: DirectoryEmergencyPriority,
  currentId?: string,
) {
  if (priority !== "primary" && priority !== "secondary") {
    return;
  }
  if (!isExclusiveEmergencyPriority(priority)) {
    return;
  }
  const existingSlot = await findExtendedFamilyContactByEmergencyPriority(userId, familyId, priority);
  if (existingSlot && existingSlot.id !== currentId) {
    throw new ConflictError(`This family already has a ${priority} emergency contact`);
  }
}

export function createExtendedFamilyService(families: FamilyService) {
  return {
    async listContacts(actor: Actor, familyId: string): Promise<ExtendedFamilyContact[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      return listExtendedFamilyContacts(userId, family.id);
    },

    async getContact(actor: Actor, familyId: string, contactId: string): Promise<ExtendedFamilyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      const contact = await findExtendedFamilyContact(userId, family.id, contactId);
      if (!contact) {
        throw new NotFoundError("Extended family person not found");
      }
      return contact;
    },

    async createContact(
      actor: Actor,
      familyId: string,
      input: ExtendedFamilyContactInput,
    ): Promise<ExtendedFamilyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireEditor(userId, familyId);
      const relationship = normalizeRelationship(input.relationship);
      const emergencyPriority = normalizeEmergencyPriority(input.emergencyPriority);
      await assertExclusivePriority(userId, familyId, emergencyPriority);
      const members = await listFamilyMembers(userId, familyId);
      const relationships = normalizeRelationships(input.relationships, members);
      const person = await resolveDirectoryPerson(userId, familyId, input);
      const existingPerson = await findExtendedFamilyContactByPerson(userId, familyId, person.id);
      if (existingPerson) {
        throw new ConflictError("That person is already in the extended family directory");
      }
      const created = await createExtendedFamilyContactRecord(userId, familyId, {
        personId: person.id,
        relationship,
        emergencyPriority,
        notes: normalizeNotes(input.notes),
        deceased: input.deceased === true,
      });
      await replaceExtendedFamilyContactRelationships(userId, familyId, created.id, relationships);
      return (await findExtendedFamilyContact(userId, familyId, created.id)) ?? created;
    },

    async updateContact(
      actor: Actor,
      familyId: string,
      contactId: string,
      input: Partial<ExtendedFamilyContactInput>,
    ): Promise<ExtendedFamilyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireEditor(userId, familyId);
      const contact = await findExtendedFamilyContact(userId, familyId, contactId);
      if (!contact) {
        throw new NotFoundError("Extended family person not found");
      }
      const relationship = input.relationship === undefined ? undefined : normalizeRelationship(input.relationship);
      let emergencyPriority: DirectoryEmergencyPriority | undefined;
      if (input.emergencyPriority !== undefined) {
        emergencyPriority = normalizeEmergencyPriority(input.emergencyPriority);
        await assertExclusivePriority(userId, familyId, emergencyPriority, contact.id);
      }
      await maybeUpdateDirectoryPerson(userId, familyId, contact, input);
      if (input.relationships) {
        const members = await listFamilyMembers(userId, familyId);
        await replaceExtendedFamilyContactRelationships(
          userId,
          familyId,
          contact.id,
          normalizeRelationships(input.relationships, members),
        );
      }
      const updated = await updateExtendedFamilyContactRecord(userId, familyId, contact.id, {
        relationship,
        emergencyPriority,
        notes: input.notes === undefined ? undefined : normalizeNotes(input.notes),
        ...(input.deceased !== undefined ? { deceased: input.deceased } : {}),
        ...(contact.contactEmail && input.email !== undefined && !contact.person.userId
          ? { contactEmail: normalizeEmail(input.email) ?? "" }
          : {}),
      });
      if (!updated) {
        throw new NotFoundError("Extended family person not found");
      }
      return updated;
    },

    async removeContact(actor: Actor, familyId: string, contactId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireEditor(userId, family.id);
      const removed = await deleteExtendedFamilyContactRecord(userId, family.id, contactId);
      if (!removed) {
        throw new NotFoundError("Extended family person not found");
      }
    },

    async inviteContact(actor: Actor, familyId: string, contactId: string): Promise<ExtendedFamilyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireEditor(userId, familyId);
      const contact = await findExtendedFamilyContact(userId, familyId, contactId);
      if (!contact) {
        throw new NotFoundError("Extended family person not found");
      }
      if (contact.member) {
        throw new ValidationError("That person is already in this family");
      }
      if (contact.connected) {
        throw new ValidationError("That person's family is already connected");
      }
      const email = normalizeEmail(contact.person.email);
      const otherMembership = await getPersonMembership(userId, contact.personId);
      if (otherMembership && otherMembership.familyId !== familyId) {
        if (email) {
          await families.inviteConnection(actor, familyId, {
            email,
            relationship: contact.relationship,
          });
        } else {
          throw new ValidationError("Add an email before inviting this person");
        }
      } else {
        if (!email) {
          throw new ValidationError("Add an email before inviting this person");
        }
        await families.inviteConnection(actor, familyId, {
          email,
          relationship: contact.relationship,
        });
      }
      const updated = await findExtendedFamilyContact(userId, familyId, contactId);
      if (!updated) {
        throw new NotFoundError("Extended family person not found");
      }
      return updated;
    },
  };
}

export type ExtendedFamilyService = ReturnType<typeof createExtendedFamilyService>;
