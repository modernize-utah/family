import {
  ADDRESS_MAX_PER_PERSON,
  AddressInputError,
  normalizeAddress,
  type Address,
  type AddressDraft,
  type AddressInput,
} from "@/lib/addresses";
import {
  CONTACT_NOTES_MAX,
  CONTACT_RELATIONSHIP_MAX,
  isEmergencyPriority,
  isExclusiveEmergencyPriority,
  type EmergencyPriority,
} from "@/lib/emergency-contacts";
import type { Actor } from "@/server/auth/actor";
import {
  createAddress,
  createEmergencyContactRecord,
  deleteAddress,
  deleteEmergencyContactRecord,
  findAddress,
  findEmergencyContact,
  findEmergencyContactByPerson,
  findEmergencyContactByPriority,
  linkAddress,
  listAddresses,
  listEmergencyContacts,
  listFamilyAddresses,
  promotePrimaryAddress,
  replaceEmergencyContactRelationships,
  updateAddress,
  updateEmergencyContactRecord,
} from "@/server/db/contact-records";
import { getPersonMembership } from "@/server/db/connection-records";
import {
  addMembershipRecord,
  createInviteRecord,
  createPersonRecord,
  findFamilyForUser,
  findPendingInvite,
  findPersonById,
  getDefaultFamilyForUser,
  getFamilyForUser,
  getMembership,
  getMembershipForUser,
  listFamilyMembers,
  updatePersonDetailsRecord,
} from "@/server/db/family-records";
import { findCurrentPerson, findPersonByEmail, findUserByEmail, ensurePersonForUser } from "@/server/db/profile-records";
import { sendFamilyInviteEmail } from "@/server/email/invite-email";
import { canManageFamilyMembers, isChildMember } from "@/server/family/constants";
import { normalizeEmail } from "@/server/family/email";
import { normalizePersonDetails } from "@/server/family/person-fields";
import type { Family, FamilyMember } from "@/server/family/types";
import { householdName } from "@/lib/person-name";
import type { EmergencyContact, EmergencyContactInput } from "@/server/contacts/types";
import { isUniqueConflict } from "@/server/db/map";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import type { Person } from "@/server/profile/types";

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

async function requireOwner(userId: string, familyId: string): Promise<FamilyMember> {
  const membership = await requireMember(userId, familyId);
  if (membership.accessRole !== "owner" || isChildMember(membership)) {
    throw new ForbiddenError("Only an owner can do that");
  }
  return membership;
}

function validateAddress(input: AddressInput, current?: AddressDraft): AddressDraft {
  try {
    return normalizeAddress(input, current);
  } catch (error) {
    if (error instanceof AddressInputError) {
      throw new ValidationError(error.message);
    }
    throw error;
  }
}

function normalizeNotes(value: string | null | undefined): string {
  const notes = value?.trim() ?? "";
  if (notes.length > CONTACT_NOTES_MAX) {
    throw new ValidationError(`Notes must be ${CONTACT_NOTES_MAX} characters or fewer`);
  }
  return notes;
}

function normalizeRelationships(
  relationships: EmergencyContactInput["relationships"],
  members: FamilyMember[],
): Array<{ memberPersonId: string; relationship: string }> {
  if (!relationships) {
    return [];
  }
  const memberIds = new Set(members.map((member) => member.personId));
  const seen = new Set<string>();
  const next: Array<{ memberPersonId: string; relationship: string }> = [];
  for (const entry of relationships) {
    const memberPersonId = entry.memberPersonId?.trim() ?? "";
    const relationship = entry.relationship?.trim() ?? "";
    if (!memberPersonId && !relationship) {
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
    if (seen.has(memberPersonId)) {
      throw new ValidationError("Each family member can have one relationship to this contact");
    }
    seen.add(memberPersonId);
    next.push({ memberPersonId, relationship });
  }
  return next;
}

async function deliverInvite(userId: string, family: Family, person: Person, email: string) {
  const inviter = await findCurrentPerson(userId);
  try {
    await sendFamilyInviteEmail({
      to: email,
      familyName: family.name,
      inviteeName: householdName(person, email),
      inviterName: householdName(inviter, "A family member"),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The email could not be sent";
    throw new ValidationError(message);
  }
}

async function resolveContactPerson(
  userId: string,
  familyId: string,
  input: EmergencyContactInput,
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

async function maybeUpdateContactPerson(
  userId: string,
  familyId: string,
  contact: EmergencyContact,
  input: Partial<EmergencyContactInput>,
) {
  if (contact.person.userId) {
    return;
  }
  const wantsDetails =
    input.givenName !== undefined ||
    input.middleName !== undefined ||
    input.familyName !== undefined ||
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
      preferredName: details.preferredName,
      email: input.email === undefined ? undefined : normalizeEmail(input.email),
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

async function requireAddressAccess(
  actor: Actor,
  personId: string,
  familyId: string | undefined,
  write: boolean,
): Promise<{ userId: string; familyId?: string }> {
  const userId = requireUser(actor);
  const self = await findCurrentPerson(userId);
  if (self?.id === personId) {
    if (familyId) {
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      return { userId, familyId: family.id };
    }
    return { userId };
  }
  if (!familyId) {
    throw new ForbiddenError("You cannot change this address");
  }
  const family = await resolveFamily(userId, familyId);
  const actorMembership = await requireMember(userId, family.id);
  const member = await getMembership(userId, family.id, personId);
  const contact = await findEmergencyContactByPerson(userId, family.id, personId);
  if (!member && !contact) {
    throw new NotFoundError("Person not found");
  }
  if (!write) {
    return { userId, familyId: family.id };
  }
  if (contact && !member) {
    if (actorMembership.accessRole !== "owner" || isChildMember(actorMembership)) {
      throw new ForbiddenError("Only an owner can do that");
    }
  } else if (!canManageFamilyMembers(actorMembership)) {
    throw new ForbiddenError("You cannot change this address");
  }
  if (member?.person.userId && member.personId !== actorMembership.personId) {
    throw new ForbiddenError("Claimed members update their own addresses");
  }
  if (contact?.person.userId && contact.personId !== actorMembership.personId) {
    throw new ForbiddenError("Claimed contacts update their own addresses");
  }
  return { userId, familyId: family.id };
}

async function ownAddressFamilyId(userId: string): Promise<string | undefined> {
  const family = await getDefaultFamilyForUser(userId);
  return family?.id;
}

async function resolveSharePersonIds(
  userId: string,
  familyId: string | undefined,
  personId: string,
  personIds: string[] | undefined,
): Promise<string[]> {
  if (!personIds || personIds.length === 0) {
    return [];
  }
  if (!familyId) {
    throw new ValidationError("Connect people to an address from a family");
  }
  const members = await listFamilyMembers(userId, familyId);
  const contacts = await listEmergencyContacts(userId, familyId);
  const allowed = new Set([
    ...members.map((member) => member.personId),
    ...contacts.map((contact) => contact.personId),
  ]);
  const next: string[] = [];
  for (const occupantId of personIds) {
    const id = occupantId.trim();
    if (!id || id === personId) {
      continue;
    }
    if (!allowed.has(id)) {
      throw new ValidationError("Choose family members or emergency contacts for this address");
    }
    if (!next.includes(id)) {
      next.push(id);
    }
  }
  return next;
}

export function createContactsService() {
  return {
    async listContacts(actor: Actor, familyId: string): Promise<EmergencyContact[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      return listEmergencyContacts(userId, family.id);
    },

    async getContact(actor: Actor, familyId: string, contactId: string): Promise<EmergencyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      const contact = await findEmergencyContact(userId, family.id, contactId);
      if (!contact) {
        throw new NotFoundError("Emergency contact not found");
      }
      return contact;
    },

    async createContact(actor: Actor, familyId: string, input: EmergencyContactInput): Promise<EmergencyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireOwner(userId, familyId);
      if (!isEmergencyPriority(input.priority)) {
        throw new ValidationError("Choose a primary, secondary, or alternate contact");
      }
      if (isExclusiveEmergencyPriority(input.priority)) {
        const existingSlot = await findEmergencyContactByPriority(userId, familyId, input.priority);
        if (existingSlot) {
          throw new ConflictError(`This family already has a ${input.priority} emergency contact`);
        }
      }
      const members = await listFamilyMembers(userId, familyId);
      const relationships = normalizeRelationships(input.relationships, members);
      const person = await resolveContactPerson(userId, familyId, input);
      const existingPerson = await findEmergencyContactByPerson(userId, familyId, person.id);
      if (existingPerson) {
        throw new ConflictError("That person is already an emergency contact");
      }
      const created = await createEmergencyContactRecord(userId, familyId, {
        personId: person.id,
        priority: input.priority,
        notes: normalizeNotes(input.notes),
      });
      await replaceEmergencyContactRelationships(userId, familyId, created.id, relationships);
      return (await findEmergencyContact(userId, familyId, created.id)) ?? created;
    },

    async updateContact(
      actor: Actor,
      familyId: string,
      contactId: string,
      input: Partial<EmergencyContactInput>,
    ): Promise<EmergencyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireOwner(userId, familyId);
      const contact = await findEmergencyContact(userId, familyId, contactId);
      if (!contact) {
        throw new NotFoundError("Emergency contact not found");
      }
      let priority: EmergencyPriority | undefined;
      if (input.priority !== undefined) {
        if (!isEmergencyPriority(input.priority)) {
          throw new ValidationError("Choose a primary, secondary, or alternate contact");
        }
        if (isExclusiveEmergencyPriority(input.priority)) {
          const existingSlot = await findEmergencyContactByPriority(userId, familyId, input.priority);
          if (existingSlot && existingSlot.id !== contact.id) {
            throw new ConflictError(`This family already has a ${input.priority} emergency contact`);
          }
        }
        priority = input.priority;
      }
      await maybeUpdateContactPerson(userId, familyId, contact, input);
      if (input.relationships) {
        const members = await listFamilyMembers(userId, familyId);
        await replaceEmergencyContactRelationships(
          userId,
          familyId,
          contact.id,
          normalizeRelationships(input.relationships, members),
        );
      }
      const updated = await updateEmergencyContactRecord(userId, familyId, contact.id, {
        priority,
        notes: input.notes === undefined ? undefined : normalizeNotes(input.notes),
      });
      if (!updated) {
        throw new NotFoundError("Emergency contact not found");
      }
      return updated;
    },

    async removeContact(actor: Actor, familyId: string, contactId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireOwner(userId, family.id);
      const removed = await deleteEmergencyContactRecord(userId, family.id, contactId);
      if (!removed) {
        throw new NotFoundError("Emergency contact not found");
      }
    },

    async inviteContact(actor: Actor, familyId: string, contactId: string): Promise<EmergencyContact> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireOwner(userId, familyId);
      const contact = await findEmergencyContact(userId, familyId, contactId);
      if (!contact) {
        throw new NotFoundError("Emergency contact not found");
      }
      const email = normalizeEmail(contact.person.email);
      if (!email) {
        throw new ValidationError("Add an email before inviting this contact");
      }
      if (contact.person.userId && contact.member) {
        throw new ValidationError("That contact is already a family member");
      }
      if (!contact.member) {
        const otherMembership = await getPersonMembership(userId, contact.personId);
        if (otherMembership && otherMembership.familyId !== familyId) {
          throw new ConflictError("That person already has an immediate family. Attach their family instead.");
        }
        await addMembershipRecord(userId, familyId, {
          personId: contact.personId,
          kinship: "other",
          accessRole: "viewer",
        });
      }
      if (!contact.person.userId) {
        const pending = await findPendingInvite(userId, familyId, contact.personId);
        if (!pending) {
          await createInviteRecord(userId, familyId, { personId: contact.personId, email });
        }
        await deliverInvite(userId, family, contact.person, email);
      }
      const updated = await findEmergencyContact(userId, familyId, contactId);
      if (!updated) {
        throw new NotFoundError("Emergency contact not found");
      }
      return updated;
    },

    async listOwnAddresses(actor: Actor): Promise<Address[]> {
      const userId = requireUser(actor);
      const person = await findCurrentPerson(userId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      return listAddresses(userId, person.id);
    },

    async listPersonAddresses(actor: Actor, familyId: string, personId: string): Promise<Address[]> {
      const access = await requireAddressAccess(actor, personId, familyId, false);
      return listAddresses(access.userId, personId, access.familyId);
    },

    async listFamilyAddresses(actor: Actor, familyId: string): Promise<Address[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      const members = await listFamilyMembers(userId, family.id);
      const contacts = await listEmergencyContacts(userId, family.id);
      const personIds = [...new Set([...members.map((member) => member.personId), ...contacts.map((contact) => contact.personId)])];
      return listFamilyAddresses(userId, family.id, personIds);
    },

    async createOwnAddress(actor: Actor, input: AddressInput): Promise<Address> {
      const userId = requireUser(actor);
      const person = await findCurrentPerson(userId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      return this.createAddressFor(userId, person.id, input, await ownAddressFamilyId(userId));
    },

    async createPersonAddress(actor: Actor, familyId: string, personId: string, input: AddressInput): Promise<Address> {
      const access = await requireAddressAccess(actor, personId, familyId, true);
      return this.createAddressFor(access.userId, personId, input, access.familyId);
    },

    async createAddressFor(
      userId: string,
      personId: string,
      input: AddressInput,
      familyId?: string,
    ): Promise<Address> {
      const existing = await listAddresses(userId, personId, familyId);
      if (existing.length >= ADDRESS_MAX_PER_PERSON) {
        throw new ValidationError(`A person can have at most ${ADDRESS_MAX_PER_PERSON} addresses`);
      }
      const personIds = await resolveSharePersonIds(userId, familyId, personId, input.personIds);
      if (input.addressId) {
        if (existing.some((address) => address.id === input.addressId)) {
          throw new ConflictError("This person is already connected to that address");
        }
        const linked = await linkAddress(
          userId,
          personId,
          input.addressId,
          existing.length === 0 ? true : Boolean(input.isPrimary),
          familyId,
          personIds,
        );
        if (!linked) {
          throw new NotFoundError("Address not found");
        }
        return linked;
      }
      const draft = validateAddress({
        ...input,
        isPrimary: existing.length === 0 ? true : Boolean(input.isPrimary),
      });
      return createAddress(userId, personId, draft, familyId, personIds);
    },

    async updateOwnAddress(actor: Actor, addressId: string, input: AddressInput): Promise<Address> {
      const userId = requireUser(actor);
      const person = await findCurrentPerson(userId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      return this.updateAddressFor(userId, person.id, addressId, input, await ownAddressFamilyId(userId));
    },

    async updatePersonAddress(
      actor: Actor,
      familyId: string,
      personId: string,
      addressId: string,
      input: AddressInput,
    ): Promise<Address> {
      const access = await requireAddressAccess(actor, personId, familyId, true);
      return this.updateAddressFor(access.userId, personId, addressId, input, access.familyId);
    },

    async updateAddressFor(
      userId: string,
      personId: string,
      addressId: string,
      input: AddressInput,
      familyId?: string,
    ): Promise<Address> {
      const current = await findAddress(userId, addressId, familyId, personId);
      if (!current) {
        throw new NotFoundError("Address not found");
      }
      const draft = validateAddress(input, current);
      if (current.isPrimary && !draft.isPrimary) {
        const others = (await listAddresses(userId, personId, familyId)).filter((address) => address.id !== addressId);
        if (others.length === 0) {
          draft.isPrimary = true;
        } else {
          throw new ValidationError("Choose another primary address first");
        }
      }
      const personIds =
        input.personIds === undefined
          ? undefined
          : await resolveSharePersonIds(userId, familyId, personId, input.personIds);
      const updated = await updateAddress(userId, personId, addressId, draft, familyId, personIds);
      if (!updated) {
        throw new NotFoundError("Address not found");
      }
      return updated;
    },

    async removeOwnAddress(actor: Actor, addressId: string): Promise<void> {
      const userId = requireUser(actor);
      const person = await findCurrentPerson(userId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      const family = await getDefaultFamilyForUser(userId);
      await this.removeAddressFor(userId, person.id, addressId, family?.id);
    },

    async removePersonAddress(actor: Actor, familyId: string, personId: string, addressId: string): Promise<void> {
      const access = await requireAddressAccess(actor, personId, familyId, true);
      await this.removeAddressFor(access.userId, personId, addressId, access.familyId);
    },

    async removeAddressFor(userId: string, personId: string, addressId: string, familyId?: string): Promise<void> {
      const current = await findAddress(userId, addressId, familyId, personId);
      if (!current) {
        throw new NotFoundError("Address not found");
      }
      await deleteAddress(userId, personId, addressId, familyId);
      if (current.isPrimary) {
        await promotePrimaryAddress(userId, personId, familyId);
      }
    },
  };
}

export type ContactsService = ReturnType<typeof createContactsService>;
