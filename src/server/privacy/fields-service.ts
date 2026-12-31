import type { ResolvedField } from "@/lib/ai";
import { householdName, visiblePersonName } from "@/lib/person-name";
import type { Favorite } from "@/lib/favorites";
import type { Interest } from "@/lib/interests";
import type { Milestone } from "@/lib/milestones";
import { listPublicMilestones } from "@/server/db/milestone-records";
import { listVisibleMilestones } from "@/server/milestones/access";
import { listPublicFavorites } from "@/server/db/favorite-records";
import { listPublicInterests } from "@/server/db/interest-records";
import { listVisibleFavorites } from "@/server/favorites/access";
import { listVisibleInterests } from "@/server/interests/access";
import type { Actor } from "@/server/auth/actor";
import { isProxying, signedInUserId } from "@/server/auth/actor";
import {
  authenticateMemberPincode,
  authenticateMuAuthPincode,
  memberHasMuAuthAccount,
  muAuthPincodeCheckForMember,
  muAuthPincodeStatus,
  saveMuAuthPincode,
} from "@/server/auth/mu-auth-credentials";
import { findFamilyForUser, findPersonById, listFamiliesForPerson, listFamilyMembers, listRelationshipsForPerson } from "@/server/db/family-records";
import { findCurrentPerson, findProfileByUserId, findPublicProfileBySlug, mapPerson } from "@/server/db/profile-records";
import {
  createCustomField,
  createTemplate,
  deleteCustomField,
  deleteTemplate,
  ensureDefaultVisibilities,
  findCustomField,
  findPersonBySlugPublic,
  findPin,
  findTemplate,
  listCustomFields,
  listProfileColors,
  listProfileImages,
  listPublicCustomFields,
  listTemplates,
  listVisibilities,
  listVisibilitiesPublic,
  recordSecretAccess,
  updateCustomField,
  updatePinAttempts,
  updateTemplate,
  updateVisibilities,
  upsertPin,
  type CustomFieldRecord,
} from "@/server/db/privacy-records";
import { sendSecretAccessEmail } from "@/server/email/secret-access-email";
import { CHILD_KINSHIPS, PARENT_KINSHIPS, canEditFamily } from "@/server/family/constants";
import type { Family, FamilyMember, Relationship } from "@/server/family/types";
import {
  LABEL_MAX,
  PIN_LENGTH,
  PIN_LOCKOUT_MS,
  PIN_MAX_ATTEMPTS,
  isBuiltinFieldKey,
  isValueKind,
  isVisibility,
  type BuiltinFieldKey,
  type ValueKind,
  type Visibility,
} from "@/server/privacy/constants";
import { decryptSecret, encryptSecret, fieldToken, hashPin, parseFieldToken, verifyPin } from "@/server/privacy/crypto";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { createUnlockGrant, readUnlockGrant } from "@/server/privacy/unlock";
import {
  canManageChildFields,
  canViewBuiltinField,
  canViewCustomField,
  type RelationshipIndex,
} from "@/server/privacy/visibility";
import { sanitizeBioHtml } from "@/lib/sanitize-bio";
import { normalizeFieldValue } from "@/lib/custom-field-values";
import type { Person, Profile } from "@/server/profile/types";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type PublicCustomField = {
  id: string;
  label: string;
  value: string | null;
  valueKind: ValueKind;
  visibility: Visibility;
  secret: boolean;
  locked: boolean;
  inherited: boolean;
  token?: string;
};

export type VisiblePersonPayload = {
  person: Person;
  profile: Pick<Profile, "preferredName" | "bio" | "image"> | null;
  families: Family[];
  relationships: Relationship[];
  customFields: PublicCustomField[];
  favorites: Favorite[];
  interests: Interest[];
  milestones: Milestone[];
  visibilities?: Record<BuiltinFieldKey, Visibility>;
  unlocked: boolean;
};

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

function requireSession(actor: Actor) {
  if (actor.method !== "session") {
    throw new ForbiddenError("A browser session is required");
  }
}

/** Secret fields and templates can only be changed from a browser session. */
function requireSessionForSecret(actor: Actor, ...secret: Array<boolean | undefined>) {
  if (actor.method !== "session" && secret.some(Boolean)) {
    throw new ForbiddenError("Secret fields can only be managed in the app");
  }
}

function normalizeLabel(label: string): string {
  const next = label.trim();
  if (!next) {
    throw new ValidationError("Label is required");
  }
  if (next.length > LABEL_MAX) {
    throw new ValidationError(`Label must be ${LABEL_MAX} characters or fewer`);
  }
  return next;
}

function normalizeValue(value: string, kind: ValueKind): string {
  try {
    return normalizeFieldValue(value, kind);
  } catch (error) {
    throw new ValidationError(error instanceof Error ? error.message : "Value is invalid");
  }
}

function assertSecretVisibility(secret: boolean, visibility: Visibility) {
  if (secret && visibility === "public") {
    throw new ValidationError("Secret fields cannot be public");
  }
}

function redactPerson(
  person: Person,
  visibilities: Record<BuiltinFieldKey, Visibility>,
  index: RelationshipIndex,
  extras: { preferredName?: string; bio?: string; image?: string | null },
): { person: Person; profile: Pick<Profile, "preferredName" | "bio" | "image"> | null } {
  const allow = (key: BuiltinFieldKey) => canViewBuiltinField(key, visibilities[key], person.id, index);
  const immediate = index.immediate.has(person.id);
  const preferredName = extras.preferredName || person.preferredName || "";
  return {
    person: {
      ...person,
      preferredName: allow("preferredName") ? preferredName : "",
      familyTitle: immediate ? (person.familyTitle ?? "") : "",
      ...(immediate ? { householdName: householdName({ ...person, preferredName }) } : {}),
      email: allow("email") ? person.email : null,
      username: allow("username") ? person.username : null,
      altEmail: allow("altEmail") ? person.altEmail : "",
      givenName: allow("givenName") ? person.givenName : "",
      middleName: allow("middleName") ? person.middleName : "",
      familyName: allow("familyName") ? person.familyName : "",
      suffix: allow("suffix") ? (person.suffix ?? "") : "",
      maidenName: allow("maidenName") ? (person.maidenName ?? "") : "",
      displayName: allow("displayName") || index.viewerPersonId === person.id ? person.displayName : person.displayName,
      birthDate: allow("birthDate") ? person.birthDate : null,
      sex: allow("sex") ? person.sex : null,
      phone: allow("phone") ? person.phone : "",
    },
    profile: {
      preferredName: allow("preferredName") ? preferredName : "",
      bio: allow("bio") ? extras.bio ?? "" : "",
      image: allow("image") ? extras.image ?? null : null,
    },
  };
}

function presentField(
  field: CustomFieldRecord,
  index: RelationshipIndex,
  unlocked: boolean,
  tokenize: boolean,
): PublicCustomField | null {
  if (!canViewCustomField(field.visibility, field.secret, field.personId, index)) {
    return null;
  }
  const token = fieldToken(field.personId, field.id, field.tokenNonce);
  if (tokenize) {
    return {
      id: field.id,
      label: field.label,
      value: null,
      valueKind: field.valueKind,
      visibility: field.visibility,
      secret: field.secret,
      locked: field.secret,
      inherited: Boolean(field.templateId),
      token,
    };
  }
  if (field.secret && !unlocked) {
    return {
      id: field.id,
      label: field.label,
      value: null,
      valueKind: field.valueKind,
      visibility: field.visibility,
      secret: true,
      locked: true,
      inherited: Boolean(field.templateId),
    };
  }
  const value = field.secret ? (field.valueCipher ? decryptSecret(field.valueCipher) : "") : field.valueText;
  return {
    id: field.id,
    label: field.label,
    value,
    valueKind: field.valueKind,
    visibility: field.visibility,
    secret: field.secret,
    locked: false,
    inherited: Boolean(field.templateId),
  };
}

async function notifySecretAccess(owner: Person, viewer: Person, field: CustomFieldRecord, index: RelationshipIndex) {
  if (owner.id === viewer.id) {
    return;
  }
  if (index.parentedChildren.has(owner.id)) {
    return;
  }
  if (!owner.email) {
    return;
  }
  const immediate = index.immediate.has(owner.id);
  const nameOf = (person: Person) =>
    immediate
      ? householdName(person, "A family member")
      : person.displayName || person.givenName || "A family member";
  await sendSecretAccessEmail({
    to: owner.email,
    ownerName: nameOf(owner),
    viewerName: nameOf(viewer),
    fieldLabel: field.label,
  }).catch(() => undefined);
}

export function createFieldsService() {
  return {
    async visiblePerson(
      actor: Actor,
      personId: string,
      cookieHeader: string | null,
      options?: { tokenize?: boolean },
    ): Promise<VisiblePersonPayload> {
      const userId = requireUser(actor);
      const index = await loadRelationshipIndex(userId);
      const person = await findPersonById(userId, personId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      const own = index.viewerPersonId === person.id;
      if (!own && !index.extended.has(person.id) && !index.parentedChildren.has(person.id)) {
        const families = await listFamiliesForPerson(userId, personId);
        if (families.length === 0) {
          throw new NotFoundError("Person not found");
        }
      }
      const visibilities = own
        ? await ensureDefaultVisibilities(userId, person.id)
        : await listVisibilities(userId, person.id);
      const unlocked =
        actor.method === "session" &&
        Boolean(actor.userId) &&
        Boolean(index.viewerPersonId) &&
        readUnlockGrant(cookieHeader, userId, index.viewerPersonId ?? "");
      const extras = person.userId ? await findProfileByUserId(userId, person.userId) : null;
      const redacted = redactPerson(person, visibilities, index, {
        preferredName: extras?.preferredName,
        bio: extras?.bio ? sanitizeBioHtml(extras.bio) : "",
        image: extras?.image,
      });
      const families = canViewBuiltinField("families", visibilities.families, person.id, index)
        ? await listFamiliesForPerson(userId, personId)
        : [];
      const relationships = canViewBuiltinField("relationships", visibilities.relationships, person.id, index)
        ? await listRelationshipsForPerson(userId, personId)
        : [];
      const fields = (await listCustomFields(userId, person.id))
        .map((field) => presentField(field, index, unlocked, Boolean(options?.tokenize)))
        .filter((field): field is PublicCustomField => Boolean(field));
      return {
        person: redacted.person,
        profile: redacted.profile,
        families,
        relationships,
        customFields: fields,
        favorites: await listVisibleFavorites(userId, person.id, index),
        interests: await listVisibleInterests(userId, person.id, index),
        milestones: await listVisibleMilestones(userId, person.id, index),
        visibilities: own ? visibilities : undefined,
        unlocked,
      };
    },

    /** The viewer and their linked family, named only as the viewer may see them. */
    async visiblePeople(actor: Actor) {
      const userId = requireUser(actor);
      const index = await loadRelationshipIndex(userId);
      if (!index.viewerPersonId) {
        throw new NotFoundError("Person not found");
      }
      const people: Array<{ personId: string; name: string; displayName: string; self: boolean }> = [];
      for (const personId of new Set([index.viewerPersonId, ...index.extended, ...index.parentedChildren])) {
        const person = await findPersonById(userId, personId);
        if (!person) {
          continue;
        }
        const visibilities = await listVisibilities(userId, person.id);
        const extras = person.userId && !person.preferredName ? await findProfileByUserId(userId, person.userId) : null;
        const redacted = redactPerson(person, visibilities, index, { preferredName: extras?.preferredName });
        people.push({
          personId: person.id,
          name: visiblePersonName(redacted.person),
          displayName: visiblePersonName({ ...redacted.person, householdName: "" }),
          self: person.id === index.viewerPersonId,
        });
      }
      return people.sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name));
    },

    /** Finds immediate and extended family by any name the viewer may see. */
    async searchPeople(actor: Actor, query = "") {
      const userId = requireUser(actor);
      const index = await loadRelationshipIndex(userId);
      if (!index.viewerPersonId) {
        throw new NotFoundError("Person not found");
      }
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const results = [];
      for (const personId of new Set([index.viewerPersonId, ...index.extended, ...index.parentedChildren])) {
        const person = await findPersonById(userId, personId);
        if (!person) {
          continue;
        }
        const visibilities = await listVisibilities(userId, person.id);
        const extras = person.userId && !person.preferredName ? await findProfileByUserId(userId, person.userId) : null;
        const visible = redactPerson(person, visibilities, index, { preferredName: extras?.preferredName }).person;
        const [family] = canViewBuiltinField("families", visibilities.families, person.id, index)
          ? await listFamiliesForPerson(userId, personId)
          : [];
        const haystack = [
          visible.householdName,
          visible.displayName,
          visible.givenName,
          visible.middleName,
          visible.familyName,
          visible.suffix,
          visible.maidenName,
          visible.preferredName,
          visible.familyTitle,
          family?.name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!words.every((word) => haystack.includes(word))) {
          continue;
        }
        const self = person.id === index.viewerPersonId;
        results.push({
          personId: person.id,
          name: visiblePersonName(visible),
          displayName: visiblePersonName({ ...visible, householdName: "" }),
          relation: self ? "self" : index.immediate.has(person.id) ? "immediate" : "extended",
          familyName: family?.name ?? "",
        });
      }
      const order = ["self", "immediate", "extended"];
      return results.sort((a, b) => order.indexOf(a.relation) - order.indexOf(b.relation) || a.name.localeCompare(b.name));
    },

    /** Chosen profile colors for the given people. */
    async profileColors(actor: Actor, personIds: string[]): Promise<Map<string, string>> {
      const userId = requireUser(actor);
      return personIds.length === 0 ? new Map() : listProfileColors(userId, [...new Set(personIds)]);
    },

    /** Profile images for the given people, limited to those the viewer may see. */
    async visibleImages(actor: Actor, personIds: string[]): Promise<Map<string, string>> {
      const userId = requireUser(actor);
      const images = new Map<string, string>();
      if (personIds.length === 0) {
        return images;
      }
      const stored = await listProfileImages(userId, [...new Set(personIds)]);
      if (stored.length === 0) {
        return images;
      }
      const index = await loadRelationshipIndex(userId);
      for (const { personId, image, visibility } of stored) {
        if (canViewBuiltinField("image", visibility, personId, index)) {
          images.set(personId, image);
        }
      }
      return images;
    },

    async publicProfile(slug: string) {
      const row = await findPersonBySlugPublic(slug);
      if (!row) {
        throw new NotFoundError("Profile not found");
      }
      const person = mapPerson(row);
      const extras = person.userId ? await findPublicProfileBySlug(slug, person.userId) : null;
      const visibilities = await listVisibilitiesPublic(slug, person.id);
      const fields = (await listPublicCustomFields(slug, person.id)).map((field) => ({
        id: field.id,
        label: field.label,
        value: field.valueText,
        valueKind: field.valueKind,
        visibility: field.visibility,
        secret: false,
        locked: false,
        inherited: Boolean(field.templateId),
      }));
      const show = (key: BuiltinFieldKey) => visibilities[key] === "public";
      return {
        slug: person.slug,
        displayName: person.displayName || [person.givenName, person.familyName].filter(Boolean).join(" ") || "Family member",
        givenName: show("givenName") ? person.givenName : "",
        middleName: show("middleName") ? person.middleName : "",
        familyName: show("familyName") ? person.familyName : "",
        suffix: show("suffix") ? (person.suffix ?? "") : "",
        maidenName: show("maidenName") ? (person.maidenName ?? "") : "",
        bio: show("bio") ? sanitizeBioHtml(extras?.bio ?? "") : "",
        birthDate: show("birthDate") ? person.birthDate : null,
        sex: show("sex") ? person.sex : null,
        phone: show("phone") ? person.phone : "",
        altEmail: show("altEmail") ? person.altEmail : "",
        email: show("email") ? person.email : null,
        image: null,
        customFields: fields,
        favorites: await listPublicFavorites(slug, person.id),
        interests: await listPublicInterests(slug, person.id),
        milestones: await listPublicMilestones(slug, person.id),
      };
    },

    async listOwnFields(actor: Actor, cookieHeader: string | null) {
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      if (!personId) {
        throw new NotFoundError("Person not found");
      }
      return this.visiblePerson(actor, personId, cookieHeader);
    },

    async saveVisibility(actor: Actor, patch: Record<string, string>) {
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      if (!personId) {
        throw new NotFoundError("Person not found");
      }
      const next: Partial<Record<BuiltinFieldKey, Visibility>> = {};
      for (const [key, value] of Object.entries(patch)) {
        if (!isBuiltinFieldKey(key) || !isVisibility(value)) {
          throw new ValidationError("Each visibility must be public, immediate, extended, or private");
        }
        next[key] = value;
      }
      return updateVisibilities(userId, personId, next);
    },

    async createOwnField(
      actor: Actor,
      input: {
        label: string;
        value: string;
        valueKind?: string;
        visibility?: string;
        secret?: boolean;
        copyToFamilyMembers?: boolean;
      },
    ) {
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      if (!personId) {
        throw new NotFoundError("Person not found");
      }
      const valueKind = input.valueKind && isValueKind(input.valueKind) ? input.valueKind : "short";
      const visibility = input.visibility && isVisibility(input.visibility) ? input.visibility : "immediate";
      const secret = Boolean(input.secret);
      requireSessionForSecret(actor, secret);
      assertSecretVisibility(secret, visibility);
      const value = normalizeValue(input.value ?? "", valueKind);
      const label = normalizeLabel(input.label);
      const field = await createCustomField(userId, {
        personId,
        label,
        valueKind,
        visibility,
        secret,
        valueText: value,
        valueCipher: secret ? encryptSecret(value) : "",
      });
      if (input.copyToFamilyMembers) {
        await this.copyFieldToFamilyMembers(actor, {
          personId,
          label,
          valueKind,
          visibility,
          secret,
        });
      }
      return field;
    },

    async copyFieldToFamilyMembers(
      actor: Actor,
      input: { personId: string; label: string; valueKind: ValueKind; visibility: Visibility; secret: boolean },
    ) {
      const userId = requireUser(actor);
      const viewer = await findPersonById(userId, input.personId);
      if (!viewer) {
        throw new NotFoundError("Person not found");
      }
      if (viewer.username) {
        throw new ForbiddenError("Children cannot copy fields to other family members");
      }
      const families = await listFamiliesForPerson(userId, input.personId);
      const targets = new Set<string>();
      for (const family of families) {
        const members = await listFamilyMembers(userId, family.id);
        const self = members.find((member) => member.personId === input.personId);
        if (!self || CHILD_KINSHIPS.has(self.kinship)) {
          continue;
        }
        for (const member of members) {
          if (member.personId !== input.personId) {
            targets.add(member.personId);
          }
        }
      }
      if (targets.size === 0) {
        throw new ValidationError("Join a family as an adult member before copying a field");
      }
      const labelKey = input.label.toLowerCase();
      for (const targetId of targets) {
        const existing = await listCustomFields(userId, targetId);
        if (existing.some((field) => field.label.toLowerCase() === labelKey)) {
          continue;
        }
        await createCustomField(userId, {
          personId: targetId,
          label: input.label,
          valueKind: input.valueKind,
          visibility: input.visibility,
          secret: input.secret,
          valueText: "",
          valueCipher: "",
        });
      }
    },

    async updateOwnField(
      actor: Actor,
      fieldId: string,
      input: { label?: string; value?: string; valueKind?: string; visibility?: string; secret?: boolean },
      cookieHeader: string | null,
    ) {
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      const field = await findCustomField(userId, fieldId);
      if (!field || !personId) {
        throw new NotFoundError("Field not found");
      }
      const index = await loadRelationshipIndex(userId);
      const managing = canManageChildFields(field.personId, index);
      if (field.personId !== personId && !managing) {
        throw new ForbiddenError("You can only edit your own fields");
      }
      if (field.templateId && field.personId === personId && !managing) {
        if (input.label !== undefined || input.visibility !== undefined || input.secret !== undefined || input.valueKind !== undefined) {
          throw new ForbiddenError("Inherited fields can only change the value");
        }
      }
      const secret = input.secret ?? field.secret;
      requireSessionForSecret(actor, field.secret, secret);
      const visibility = input.visibility && isVisibility(input.visibility) ? input.visibility : field.visibility;
      assertSecretVisibility(secret, visibility);
      if (field.secret && input.value !== undefined) {
        requireSession(actor);
        const unlocked = readUnlockGrant(cookieHeader, userId, personId);
        if (!unlocked && !managing) {
          throw new ForbiddenError("Unlock secret fields before editing them");
        }
      }
      const valueKind = input.valueKind && isValueKind(input.valueKind) ? input.valueKind : field.valueKind;
      const data: Record<string, unknown> = {};
      if (input.label !== undefined && (!field.templateId || managing)) {
        data.label = normalizeLabel(input.label);
      }
      if (!field.templateId || managing) {
        data.visibility = visibility;
        data.secret = secret;
        data.valueKind = valueKind;
      }
      if (input.value !== undefined) {
        const value = normalizeValue(input.value, valueKind);
        data.valueText = secret ? "" : value;
        data.valueCipher = secret ? encryptSecret(value) : "";
      } else if (valueKind !== field.valueKind) {
        const current = field.secret ? (field.valueCipher ? decryptSecret(field.valueCipher) : "") : field.valueText;
        const value = current ? normalizeValue(current, valueKind) : "";
        data.valueText = secret ? "" : value;
        data.valueCipher = secret && value ? encryptSecret(value) : "";
      } else if (secret !== field.secret) {
        const current = field.secret ? (field.valueCipher ? decryptSecret(field.valueCipher) : "") : field.valueText;
        data.valueText = secret ? "" : current;
        data.valueCipher = secret ? encryptSecret(current) : "";
      }
      return updateCustomField(userId, fieldId, data);
    },

    async deleteOwnField(actor: Actor, fieldId: string) {
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      const field = await findCustomField(userId, fieldId);
      if (!field || !personId) {
        throw new NotFoundError("Field not found");
      }
      requireSessionForSecret(actor, field.secret);
      if (field.templateId) {
        throw new ForbiddenError("Inherited fields cannot be deleted");
      }
      if (field.personId !== personId) {
        throw new ForbiddenError("You can only delete your own fields");
      }
      await deleteCustomField(userId, fieldId);
    },

    async requireParentEditor(actor: Actor, familyIdOrSlug: string) {
      const userId = requireUser(actor);
      const family = await findFamilyForUser(userId, familyIdOrSlug);
      if (!family) {
        throw new NotFoundError("Family not found");
      }
      const familyId = family.id;
      const viewerId = await loadViewerPersonId(userId);
      if (!viewerId) {
        throw new NotFoundError("Person not found");
      }
      const members = await listFamilyMembers(userId, familyId);
      const self = members.find((member) => member.personId === viewerId);
      if (!self || !PARENT_KINSHIPS.has(self.kinship) || !canEditFamily(self.accessRole)) {
        throw new ForbiddenError("Only a parent owner or editor can change inherited fields");
      }
      return { userId, viewerId, members, familyId };
    },

    async listFamilyTemplates(actor: Actor, familyId: string) {
      const { userId, familyId: resolvedFamilyId } = await this.requireParentEditor(actor, familyId);
      return listTemplates(userId, resolvedFamilyId);
    },

    async createFamilyTemplate(
      actor: Actor,
      familyId: string,
      input: { label: string; valueKind?: string; visibility?: string; secret?: boolean },
    ) {
      const { userId, viewerId, members, familyId: resolvedFamilyId } = await this.requireParentEditor(actor, familyId);
      const valueKind = input.valueKind && isValueKind(input.valueKind) ? input.valueKind : "short";
      const visibility = input.visibility && isVisibility(input.visibility) ? input.visibility : "immediate";
      const secret = Boolean(input.secret);
      requireSessionForSecret(actor, secret);
      assertSecretVisibility(secret, visibility);
      const template = await createTemplate(userId, {
        familyId: resolvedFamilyId,
        createdByPersonId: viewerId,
        label: normalizeLabel(input.label),
        valueKind,
        visibility,
        secret,
      });
      for (const member of members) {
        if (!CHILD_KINSHIPS.has(member.kinship)) {
          continue;
        }
        await createCustomField(userId, {
          personId: member.personId,
          templateId: template.id,
          label: template.label,
          valueKind: template.valueKind,
          visibility: template.visibility,
          secret: template.secret,
          valueText: "",
          valueCipher: "",
        });
      }
      return template;
    },

    async updateFamilyTemplate(
      actor: Actor,
      familyId: string,
      templateId: string,
      input: { label?: string; valueKind?: string; visibility?: string; secret?: boolean },
    ) {
      const { userId, familyId: resolvedFamilyId } = await this.requireParentEditor(actor, familyId);
      const template = await findTemplate(userId, resolvedFamilyId, templateId);
      if (!template) {
        throw new NotFoundError("Template not found");
      }
      const visibility = input.visibility && isVisibility(input.visibility) ? input.visibility : template.visibility;
      const secret = input.secret ?? template.secret;
      requireSessionForSecret(actor, template.secret, secret);
      assertSecretVisibility(secret, visibility);
      return updateTemplate(userId, resolvedFamilyId, templateId, {
        ...(input.label !== undefined ? { label: normalizeLabel(input.label) } : {}),
        ...(input.valueKind && isValueKind(input.valueKind) ? { valueKind: input.valueKind } : {}),
        visibility,
        secret,
      });
    },

    async deleteFamilyTemplate(actor: Actor, familyId: string, templateId: string) {
      const { userId, familyId: resolvedFamilyId } = await this.requireParentEditor(actor, familyId);
      if (actor.method !== "session") {
        const template = await findTemplate(userId, resolvedFamilyId, templateId);
        if (!template) {
          throw new NotFoundError("Template not found");
        }
        requireSessionForSecret(actor, template.secret);
      }
      await deleteTemplate(userId, resolvedFamilyId, templateId);
    },

    async inheritTemplatesForChild(userId: string, familyId: string, personId: string, kinship: string) {
      if (!CHILD_KINSHIPS.has(kinship)) {
        return;
      }
      const family = await findFamilyForUser(userId, familyId);
      if (!family) {
        throw new NotFoundError("Family not found");
      }
      const templates = await listTemplates(userId, family.id);
      const existing = await listCustomFields(userId, personId);
      const have = new Set(existing.map((field) => field.templateId).filter(Boolean));
      for (const template of templates) {
        if (have.has(template.id)) {
          continue;
        }
        await createCustomField(userId, {
          personId,
          templateId: template.id,
          label: template.label,
          valueKind: template.valueKind,
          visibility: template.visibility,
          secret: template.secret,
          valueText: "",
          valueCipher: "",
        });
      }
    },

    async setChildFieldValue(
      actor: Actor,
      personId: string,
      fieldId: string,
      value: string,
      cookieHeader: string | null,
    ) {
      return this.updateOwnField(actor, fieldId, { value }, cookieHeader);
    },

    async pinStatus(actor: Actor) {
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      if (!personId) {
        throw new NotFoundError("Person not found");
      }
      const pin = await findPin(userId, personId);
      return { hasPin: Boolean(pin) };
    },

    async setPin(actor: Actor, pin: string, currentPin?: string) {
      requireSession(actor);
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      if (!personId) {
        throw new NotFoundError("Person not found");
      }
      if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) {
        throw new ValidationError("PIN must be 6 digits");
      }
      const existing = await findPin(userId, personId);
      if (existing) {
        if (!currentPin || !verifyPin(currentPin, existing.pinHash)) {
          throw new ForbiddenError("Current PIN is incorrect");
        }
      }
      await upsertPin(userId, personId, hashPin(pin));
      return { hasPin: true };
    },

    async credentialTarget(actor: Actor) {
      const userId = requireUser(actor);
      const person = await findCurrentPerson(userId);
      if (!person) {
        throw new NotFoundError("Person not found");
      }
      const tokenUserId = signedInUserId(actor) ?? userId;
      if (!isProxying(actor)) {
        return { tokenUserId, target: undefined, person };
      }
      const check = muAuthPincodeCheckForMember(tokenUserId, person);
      return {
        tokenUserId: check?.tokenUserId ?? tokenUserId,
        target: check?.target,
        person,
      };
    },

    async pincodeStatus(actor: Actor) {
      requireSession(actor);
      const { tokenUserId, target, person } = await this.credentialTarget(actor);
      if (isProxying(actor) && !memberHasMuAuthAccount(person)) {
        return { hasPincode: false };
      }
      return muAuthPincodeStatus(tokenUserId, target);
    },

    async setPincode(actor: Actor, pincode: string, currentPincode?: string) {
      requireSession(actor);
      const { tokenUserId, target, person } = await this.credentialTarget(actor);
      if (isProxying(actor) && !memberHasMuAuthAccount(person)) {
        throw new ValidationError("This member needs a Modernize Utah account before a pincode can be saved");
      }
      return saveMuAuthPincode(tokenUserId, { pincode, currentPincode }, target);
    },

    async unlock(actor: Actor, input: { pin?: string }) {
      requireSession(actor);
      const userId = requireUser(actor);
      const personId = await loadViewerPersonId(userId);
      if (!personId) {
        throw new NotFoundError("Person not found");
      }
      if (input.pin) {
        const person = await findCurrentPerson(userId);
        const actorUserId = signedInUserId(actor) ?? userId;
        const check = isProxying(actor)
          ? person
            ? muAuthPincodeCheckForMember(actorUserId, person)
            : null
          : { tokenUserId: actorUserId };
        if (check) {
          try {
            if (isProxying(actor) && person) {
              await authenticateMemberPincode(actorUserId, person, input.pin);
            } else {
              await authenticateMuAuthPincode(check.tokenUserId, input.pin, check.target);
            }
            await this.auditUnlockedSecrets(actor);
            return createUnlockGrant(userId, personId);
          } catch (error) {
            if (!(error instanceof ValidationError) || !/pincode/i.test(error.message)) {
              throw error;
            }
          }
        }
        const pin = await findPin(userId, personId);
        if (!pin) {
          throw new ValidationError("Set a 6-digit pincode in Settings before unlocking with a pincode");
        }
        if (pin.lockedUntil && new Date(pin.lockedUntil).getTime() > Date.now()) {
          throw new ForbiddenError("PIN unlock is temporarily locked");
        }
        if (!verifyPin(input.pin, pin.pinHash)) {
          const failed = pin.failedAttempts + 1;
          const lockedUntil = failed >= PIN_MAX_ATTEMPTS ? new Date(Date.now() + PIN_LOCKOUT_MS) : null;
          await updatePinAttempts(userId, personId, failed, lockedUntil);
          throw new ForbiddenError("PIN is incorrect");
        }
        await updatePinAttempts(userId, personId, 0, null);
        await this.auditUnlockedSecrets(actor);
        return createUnlockGrant(userId, personId);
      }
      throw new ValidationError("Enter a pincode");
    },

    async auditUnlockedSecrets(actor: Actor) {
      const userId = requireUser(actor);
      const index = await loadRelationshipIndex(userId);
      const viewer = index.viewerPersonId ? await findPersonById(userId, index.viewerPersonId) : null;
      if (!viewer) {
        return;
      }
      const ownerIds = new Set([...index.extended, ...index.parentedChildren]);
      ownerIds.delete(viewer.id);
      for (const ownerId of ownerIds) {
        const owner = await findPersonById(userId, ownerId);
        if (!owner) {
          continue;
        }
        for (const field of await listCustomFields(userId, ownerId)) {
          if (!field.secret || !canViewCustomField(field.visibility, field.secret, field.personId, index)) {
            continue;
          }
          await recordSecretAccess(userId, {
            fieldId: field.id,
            ownerPersonId: owner.id,
            viewerPersonId: viewer.id,
          }).catch(() => undefined);
          await notifySecretAccess(owner, viewer, field, index);
        }
      }
    },

    /** Resolves tokens for display in the browser. Secret values need an unlock grant. */
    async resolveTokens(actor: Actor, tokens: string[], cookieHeader: string | null) {
      requireSession(actor);
      const userId = requireUser(actor);
      const index = await loadRelationshipIndex(userId);
      const unlocked = Boolean(index.viewerPersonId) && readUnlockGrant(cookieHeader, userId, index.viewerPersonId ?? "");
      const fields: Record<string, ResolvedField> = {};
      for (const token of new Set(tokens.slice(0, 100))) {
        const parsed = parseFieldToken(token);
        const field = parsed ? await findCustomField(userId, parsed.fieldId) : null;
        if (!parsed || !field || field.personId !== parsed.personId || field.tokenNonce !== parsed.nonce) {
          continue;
        }
        const shown = presentField(field, index, unlocked, false);
        if (shown) {
          fields[token] = {
            fieldId: shown.id,
            label: shown.label,
            secret: shown.secret,
            locked: shown.locked,
            value: shown.value,
            valueKind: shown.valueKind,
          };
        }
      }
      return { unlocked, fields };
    },

    async interpolateTokens(actor: Actor, tokens: string[]) {
      const userId = requireUser(actor);
      const index = await loadRelationshipIndex(userId);
      const values: Record<string, string> = {};
      for (const token of tokens.slice(0, 100)) {
        const parsed = parseFieldToken(token);
        if (!parsed) {
          continue;
        }
        const field = await findCustomField(userId, parsed.fieldId);
        if (!field || field.personId !== parsed.personId || field.tokenNonce !== parsed.nonce) {
          continue;
        }
        if (field.secret) {
          continue;
        }
        if (!canViewCustomField(field.visibility, field.secret, field.personId, index)) {
          continue;
        }
        values[token] = field.valueText;
      }
      return values;
    },
  };
}

export type FieldsService = ReturnType<typeof createFieldsService>;

export async function redactMemberPerson(actor: Actor, member: FamilyMember): Promise<FamilyMember> {
  const userId = actor.userId;
  if (!userId) {
    return member;
  }
  const index = await loadRelationshipIndex(userId);
  const visibilities = await listVisibilities(userId, member.personId);
  const redacted = redactPerson(member.person, visibilities, index, {});
  return { ...member, person: redacted.person };
}

/** Applies visibility rules to the suffix and maiden name on members that are otherwise returned unfiltered. */
export async function redactMemberSuffixAndMaidenName(userId: string, members: FamilyMember[]): Promise<FamilyMember[]> {
  const people = members.map((member) => member.person).filter((person) => person.suffix || person.maidenName);
  if (!people.length) return members;
  const redacted = await redactPeople(userId, people);
  return members.map((member) => {
    const visible = redacted.get(member.person.id)?.person;
    return visible ? { ...member, person: { ...member.person, suffix: visible.suffix, maidenName: visible.maidenName } } : member;
  });
}

export { findCurrentPerson };

/** Applies the same visibility rules as redactMemberPerson to several people, loading the viewer's graph once. */
export async function redactPeople(
  userId: string,
  people: Person[],
): Promise<Map<string, { person: Person; relationships: boolean }>> {
  const result = new Map<string, { person: Person; relationships: boolean }>();
  if (!people.length) return result;
  const index = await loadRelationshipIndex(userId);
  for (const person of people) {
    const visibilities = await listVisibilities(userId, person.id);
    result.set(person.id, {
      person: redactPerson(person, visibilities, index, {}).person,
      relationships: canViewBuiltinField("relationships", visibilities.relationships, person.id, index),
    });
  }
  return result;
}
