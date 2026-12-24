import type { Actor } from "@/server/auth/actor";
import {
  addMembershipRecord,
  createFamilyRecord,
  createInviteRecord,
  createPersonRecord,
  deleteFamilyRecord,
  findFamilyForUser,
  findPersonById,
  getDefaultFamilyForUser,
  getFamilyForUser,
  getMembership,
  getMembershipByIdOrSlug,
  getMembershipForUser,
  listAllParentChild,
  listFamiliesForPerson,
  listFamiliesForUser,
  listFamilyMembers,
  listInvites,
  listRelationshipsForFamily,
  listRelationshipsForPerson,
  removeMembershipRecord,
  revokeInvite,
  setDefaultFamilyForUser,
  updateFamilyRecord,
  updateMembershipRecord,
  updatePersonDetailsRecord,
  upsertRelationship,
} from "@/server/db/family-records";
import { addClaimedMemberToFamilyConversation, ensureFamilyConversation } from "@/server/db/chat-records";
import {
  ensurePersonForUser,
  findPersonByEmail,
  findPersonForUser,
  findUserByEmail,
  updateProfile,
} from "@/server/db/profile-records";
import { canEditFamily, isAccessRole, isKinship } from "@/server/family/constants";
import { normalizeEmail } from "@/server/family/email";
import { displayNameFrom, normalizePersonDetails } from "@/server/family/person-fields";
import {
  isSlug,
  personFullName,
  RESERVED_FAMILY_SLUGS,
  RESERVED_MEMBER_SLUGS,
  slugFromName,
} from "@/lib/slug";
import { assertNoCycle, edgesForMemberships } from "@/server/family/relationships";
import type { Family, FamilyInvite, FamilyMember, FamilyTreeNode, Relationship } from "@/server/family/types";
import type { Person, PersonDetailsPatch } from "@/server/profile/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import { isUniqueConflict } from "@/server/db/map";

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

function normalizeFamilySlug(value: string | undefined, fallback: string): string {
  const slug = slugFromName(value || fallback, "family");
  if (!isSlug(slug) || RESERVED_FAMILY_SLUGS.has(slug)) {
    throw new ValidationError("Family slug must be kebab-case");
  }
  return slug;
}

function normalizeMemberSlug(value: string | undefined, fallback: string): string {
  const slug = slugFromName(value || fallback, "member");
  if (!isSlug(slug) || RESERVED_MEMBER_SLUGS.has(slug)) {
    throw new ValidationError("Member slug must be kebab-case");
  }
  return slug;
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
  if (!canEditFamily(membership.accessRole)) {
    throw new ForbiddenError("You cannot change this family");
  }
  return membership;
}

async function requireOwner(userId: string, familyId: string): Promise<FamilyMember> {
  const membership = await requireMember(userId, familyId);
  if (membership.accessRole !== "owner") {
    throw new ForbiddenError("Only an owner can do that");
  }
  return membership;
}

async function syncRelationships(userId: string, familyId: string) {
  const members = await listFamilyMembers(userId, familyId);
  const existing = await listAllParentChild(userId);
  for (const edge of edgesForMemberships(members)) {
    assertNoCycle(existing, edge);
    await upsertRelationship(userId, familyId, edge);
    if (edge.type === "parent_child") {
      existing.push({
        id: "pending",
        fromPersonId: edge.fromPersonId,
        toPersonId: edge.toPersonId,
        type: edge.type,
        subtype: edge.subtype,
        familyId,
      });
    }
  }
}

export function createFamilyService() {
  return {
    async list(actor: Actor): Promise<Family[]> {
      return listFamiliesForUser(requireUser(actor));
    },

    async getDefault(actor: Actor): Promise<Family | null> {
      return getDefaultFamilyForUser(requireUser(actor));
    },

    async setDefault(actor: Actor, familyId: string): Promise<Family> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      const updated = await setDefaultFamilyForUser(userId, family.id);
      if (!updated) {
        throw new NotFoundError("Family not found");
      }
      return updated;
    },

    async create(actor: Actor, input: { name: string; description?: string; slug?: string }): Promise<Family> {
      const userId = requireUser(actor);
      const name = input.name.trim();
      const description = (input.description ?? "").trim();
      if (!name || name.length > 120) {
        throw new ValidationError("Family name is required and must be 120 characters or fewer");
      }
      if (description.length > 2000) {
        throw new ValidationError("Description must be 2000 characters or fewer");
      }
      const slug = input.slug ? normalizeFamilySlug(input.slug, name) : undefined;
      const person = (await findPersonForUser(userId)) ?? (await ensurePersonForUser({ id: userId }));
      try {
        const family = await createFamilyRecord(userId, person.id, { name, description, slug });
        await ensureFamilyConversation(userId, family.id, person.id);
        return this.setDefault(actor, family.id);
      } catch (error) {
        if (isUniqueConflict(error)) {
          throw new ConflictError("That family slug is already in use");
        }
        throw error;
      }
    },

    async get(actor: Actor, familyId: string): Promise<Family> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      return family;
    },

    async update(
      actor: Actor,
      familyId: string,
      input: { name?: string; description?: string; slug?: string },
    ): Promise<Family> {
      const userId = requireUser(actor);
      const current = await resolveFamily(userId, familyId);
      await requireOwner(userId, current.id);
      const slug = input.slug !== undefined ? normalizeFamilySlug(input.slug, input.name || current.name) : undefined;
      try {
        const family = await updateFamilyRecord(userId, current.id, {
          name: input.name?.trim(),
          description: input.description?.trim(),
          slug,
        });
        if (!family) {
          throw new NotFoundError("Family not found");
        }
        return family;
      } catch (error) {
        if (isUniqueConflict(error)) {
          throw new ConflictError("That family slug is already in use");
        }
        throw error;
      }
    },

    async remove(actor: Actor, familyId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireOwner(userId, family.id);
      await deleteFamilyRecord(userId, family.id);
      await getDefaultFamilyForUser(userId);
    },

    async listMembers(actor: Actor, familyId: string): Promise<FamilyMember[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      return listFamilyMembers(userId, family.id);
    },

    async getMember(actor: Actor, familyId: string, personId: string): Promise<FamilyMember> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      const member = await getMembershipByIdOrSlug(userId, family.id, personId);
      if (!member) {
        throw new NotFoundError("Member not found");
      }
      return member;
    },

    async addMember(
      actor: Actor,
      familyId: string,
      input: {
        givenName: string;
        middleName?: string;
        familyName: string;
        email?: string | null;
        altEmail?: string | null;
        phone?: string | null;
        kinship: string;
        accessRole?: string;
        birthDate?: string | null;
        sex?: string | null;
        slug?: string;
      },
    ): Promise<FamilyMember> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireEditor(userId, familyId);
      const details = normalizePersonDetails(input, { requireGivenName: true });
      const givenName = details.givenName ?? "";
      const middleName = details.middleName ?? "";
      const familyName = details.familyName ?? "";
      if (!isKinship(input.kinship)) {
        throw new ValidationError("Unknown kinship");
      }
      const accessRole = input.accessRole ?? (input.kinship === "child" || input.kinship === "son" || input.kinship === "daughter" ? "viewer" : "editor");
      if (!isAccessRole(accessRole)) {
        throw new ValidationError("Unknown access role");
      }
      if (accessRole === "owner") {
        await requireOwner(userId, familyId);
      }

      const email = normalizeEmail(input.email);
      let person: Person | null = null;
      if (email) {
        person = await findPersonByEmail(email);
        if (!person) {
          const user = await findUserByEmail(email);
          if (user) {
            person = await ensurePersonForUser({ id: user.id, name: user.name, email: user.email });
          }
        }
      }
      if (!person) {
        try {
          person = await createPersonRecord(userId, familyId, {
            givenName,
            middleName,
            familyName,
            slug: input.slug ? normalizeMemberSlug(input.slug, personFullName({ givenName, middleName, familyName })) : undefined,
            email,
            altEmail: details.altEmail,
            phone: details.phone,
            birthDate: details.birthDate,
            sex: details.sex,
          });
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new ConflictError("That member slug is already in use");
          }
          throw error;
        }
      }
      if (person && !person.slug) {
        await updatePersonDetailsRecord(userId, familyId, person.id, {
          slug: normalizeMemberSlug(input.slug, personFullName(person)),
        });
        person = (await findPersonById(userId, person.id, familyId)) ?? person;
      } else if (person && input.slug) {
        const slug = normalizeMemberSlug(input.slug, personFullName(person));
        if (slug !== person.slug) {
          try {
            await updatePersonDetailsRecord(userId, familyId, person.id, { slug });
            person = (await findPersonById(userId, person.id, familyId)) ?? person;
          } catch (error) {
            if (isUniqueConflict(error)) {
              throw new ConflictError("That member slug is already in use");
            }
            throw error;
          }
        }
      }

      const existing = await getMembership(userId, familyId, person.id);
      if (existing) {
        throw new ConflictError("That person is already in this family");
      }

      await addMembershipRecord(userId, familyId, {
        personId: person.id,
        kinship: input.kinship,
        accessRole,
      });

      if (email && !person.userId) {
        await createInviteRecord(userId, familyId, { personId: person.id, email });
      }

      await addClaimedMemberToFamilyConversation(userId, familyId, person.id);
      await syncRelationships(userId, familyId);
      const member = await getMembership(userId, familyId, person.id);
      if (!member) {
        throw new NotFoundError("Member not found");
      }
      return member;
    },

    async updateMember(
      actor: Actor,
      familyId: string,
      personId: string,
      input: { kinship?: string; accessRole?: string } & PersonDetailsPatch,
    ): Promise<FamilyMember> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      const actorMembership = await requireMember(userId, familyId);
      const target = await getMembershipByIdOrSlug(userId, familyId, personId);
      if (!target) {
        throw new NotFoundError("Member not found");
      }
      personId = target.personId;
      const editingSelf = actorMembership.personId === personId;
      if (!editingSelf && !canEditFamily(actorMembership.accessRole)) {
        throw new ForbiddenError("You cannot change this member");
      }
      if (input.kinship !== undefined && !isKinship(input.kinship)) {
        throw new ValidationError("Unknown kinship");
      }
      const details = normalizePersonDetails(
        { ...input, email: target.person.email },
      );
      const wantsDetails =
        input.givenName !== undefined ||
        input.middleName !== undefined ||
        input.familyName !== undefined ||
        input.altEmail !== undefined ||
        input.phone !== undefined ||
        input.birthDate !== undefined ||
        input.sex !== undefined;
      const wantsSlug = input.slug !== undefined;
      if (wantsDetails) {
        if (target.person.userId && !editingSelf) {
          throw new ForbiddenError("Claimed members update their own profile");
        }
        if (!editingSelf && !canEditFamily(actorMembership.accessRole)) {
          throw new ForbiddenError("You cannot change this member");
        }
      }
      if (wantsSlug && !editingSelf && !canEditFamily(actorMembership.accessRole)) {
        throw new ForbiddenError("You cannot change this member");
      }
      const nextSlug = wantsSlug
        ? normalizeMemberSlug(
            input.slug,
            personFullName({
              givenName: details.givenName ?? target.person.givenName,
              middleName: details.middleName ?? target.person.middleName,
              familyName: details.familyName ?? target.person.familyName,
              displayName: target.person.displayName,
            }),
          )
        : undefined;
      if (editingSelf && (wantsDetails || wantsSlug)) {
        try {
          await updateProfile(userId, {
            ...(wantsDetails
              ? {
                  givenName: details.givenName,
                  middleName: details.middleName,
                  familyName: details.familyName,
                  altEmail: details.altEmail,
                  phone: details.phone,
                  birthDate: details.birthDate,
                  sex: details.sex,
                }
              : {}),
            ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
          });
        } catch (error) {
          if (isUniqueConflict(error)) {
            throw new ConflictError("That member slug is already in use");
          }
          throw error;
        }
      } else {
        if (wantsDetails) {
          await updatePersonDetailsRecord(userId, familyId, personId, {
            givenName: details.givenName,
            middleName: details.middleName,
            familyName: details.familyName,
            altEmail: details.altEmail,
            phone: details.phone,
            birthDate: details.birthDate,
            sex: details.sex,
            displayName: displayNameFrom({
              givenName: details.givenName ?? target.person.givenName,
              middleName: details.middleName ?? target.person.middleName,
              familyName: details.familyName ?? target.person.familyName,
            }),
          });
        }
        if (nextSlug !== undefined) {
          try {
            await updatePersonDetailsRecord(userId, familyId, personId, { slug: nextSlug });
          } catch (error) {
            if (isUniqueConflict(error)) {
              throw new ConflictError("That member slug is already in use");
            }
            throw error;
          }
        }
      }
      if (input.accessRole !== undefined) {
        if (actorMembership.accessRole !== "owner") {
          throw new ForbiddenError("Only an owner can change access roles");
        }
        if (!isAccessRole(input.accessRole)) {
          throw new ValidationError("Unknown access role");
        }
        if (target.accessRole === "owner" && input.accessRole !== "owner") {
          const owners = (await listFamilyMembers(userId, familyId)).filter((member) => member.accessRole === "owner");
          if (owners.length < 2) {
            throw new ConflictError("A family must keep at least one owner");
          }
        }
      }
      if (editingSelf && input.accessRole !== undefined && actorMembership.accessRole !== "owner") {
        throw new ForbiddenError("Only an owner can change access roles");
      }
      await updateMembershipRecord(userId, familyId, personId, input);
      await syncRelationships(userId, familyId);
      const member = await getMembership(userId, familyId, personId);
      if (!member) {
        throw new NotFoundError("Member not found");
      }
      return member;
    },

    async removeMember(actor: Actor, familyId: string, personId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireEditor(userId, familyId);
      const target = await getMembershipByIdOrSlug(userId, familyId, personId);
      if (!target) {
        throw new NotFoundError("Member not found");
      }
      personId = target.personId;
      if (target.accessRole === "owner") {
        const owners = (await listFamilyMembers(userId, familyId)).filter((member) => member.accessRole === "owner");
        if (owners.length < 2) {
          throw new ConflictError("A family must keep at least one owner");
        }
      }
      await removeMembershipRecord(userId, familyId, personId);
    },

    async listInvites(actor: Actor, familyId: string): Promise<FamilyInvite[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireEditor(userId, family.id);
      return listInvites(userId, family.id);
    },

    async revokeInvite(actor: Actor, familyId: string, inviteId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireEditor(userId, family.id);
      const revoked = await revokeInvite(userId, family.id, inviteId);
      if (!revoked) {
        throw new NotFoundError("Invite not found");
      }
    },

    async tree(actor: Actor, familyId: string, depth = 1): Promise<FamilyTreeNode> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      familyId = family.id;
      await requireMember(userId, familyId);
      const members = await listFamilyMembers(userId, familyId);
      const linked = new Map<string, Family>();
      const hops = Math.min(Math.max(depth, 1), 3);
      let frontier = members.map((member) => member.personId);
      for (let hop = 0; hop < hops; hop += 1) {
        const next: string[] = [];
        for (const personId of frontier) {
          const families = await listFamiliesForPerson(userId, personId);
          for (const linkedFamily of families) {
            if (linkedFamily.id !== familyId && !linked.has(linkedFamily.id)) {
              linked.set(linkedFamily.id, linkedFamily);
              const linkedMembers = await listFamilyMembers(userId, linkedFamily.id).catch(() => []);
              for (const member of linkedMembers) {
                next.push(member.personId);
              }
            }
          }
        }
        frontier = next;
      }
      return { family, members, linkedFamilies: [...linked.values()] };
    },

    async getPerson(actor: Actor, personId: string): Promise<{
      person: Person;
      families: Family[];
      relationships: Relationship[];
    }> {
      const userId = requireUser(actor);
      const own = await findPersonForUser(userId);
      const families = await listFamiliesForPerson(userId, personId);
      if (families.length === 0 && own?.id !== personId) {
        throw new NotFoundError("Person not found");
      }
      const person = (await findPersonById(userId, personId, families[0]?.id)) ?? own;
      if (!person || person.id !== personId) {
        throw new NotFoundError("Person not found");
      }
      return {
        person,
        families,
        relationships: await listRelationshipsForPerson(userId, personId),
      };
    },

    async listPersonFamilies(actor: Actor, personId: string): Promise<Family[]> {
      const detail = await this.getPerson(actor, personId);
      return detail.families;
    },

    async listPersonRelationships(actor: Actor, personId: string): Promise<Relationship[]> {
      const detail = await this.getPerson(actor, personId);
      return detail.relationships;
    },

    async familyRelationships(actor: Actor, familyId: string): Promise<Relationship[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyId);
      await requireMember(userId, family.id);
      return listRelationshipsForFamily(userId, family.id);
    },
  };
}

export type FamilyService = ReturnType<typeof createFamilyService>;
