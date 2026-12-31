import {
  ADDRESS_MAX_PER_PERSON,
  AddressInputError,
  normalizeAddress,
  type Address,
  type AddressDraft,
  type AddressInput,
} from "@/lib/addresses";
import type { Actor } from "@/server/auth/actor";
import {
  createAddress,
  deleteAddress,
  findAddress,
  linkAddress,
  listAddresses,
  listFamilyAddresses,
  promotePrimaryAddress,
  updateAddress,
} from "@/server/db/contact-records";
import { findExtendedFamilyContactByPerson, listExtendedFamilyContacts } from "@/server/db/extended-family-records";
import {
  findFamilyForUser,
  getDefaultFamilyForUser,
  getFamilyForUser,
  getMembership,
  getMembershipForUser,
  listFamilyMembers,
} from "@/server/db/family-records";
import { findCurrentPerson } from "@/server/db/profile-records";
import { canManageFamilyMembers } from "@/server/family/constants";
import type { Family, FamilyMember } from "@/server/family/types";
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
  const directoryPerson = await findExtendedFamilyContactByPerson(userId, family.id, personId);
  if (!member && !directoryPerson) {
    throw new NotFoundError("Person not found");
  }
  if (!write) {
    return { userId, familyId: family.id };
  }
  if (!canManageFamilyMembers(actorMembership)) {
    throw new ForbiddenError("You cannot change this address");
  }
  if (member?.person.userId && member.personId !== actorMembership.personId) {
    throw new ForbiddenError("Claimed members update their own addresses");
  }
  if (directoryPerson?.person.userId && directoryPerson.personId !== actorMembership.personId) {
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
  const contacts = await listExtendedFamilyContacts(userId, familyId);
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
      throw new ValidationError("Choose family members or extended family people for this address");
    }
    if (!next.includes(id)) {
      next.push(id);
    }
  }
  return next;
}

export function createContactsService() {
  return {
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
      const contacts = await listExtendedFamilyContacts(userId, family.id);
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
