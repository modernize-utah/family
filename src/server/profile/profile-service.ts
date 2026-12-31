import type { Actor } from "@/server/auth/actor";
import { isProxying } from "@/server/auth/actor";
import {
  completeOnboarding,
  ensurePersonForUser,
  ensureProfile,
  findCurrentPerson,
  findPersonForUser,
  findProfile,
  updateCurrentPersonProfile,
  updateProfile,
  updateProfileImage,
} from "@/server/db/profile-records";
import { validateAvatarFile } from "@/server/profile/avatar";
import { deleteAvatarBlob, putAvatarBlob } from "@/server/profile/avatar-store";
import { countFamiliesForUser } from "@/server/db/family-records";
import type { Person, Profile, ProfileInput } from "@/server/profile/types";
import { normalizeAltEmail, normalizeGender } from "@/server/family/person-fields";
import { profileColorOrNull } from "@/lib/person-avatar";
import { isSlug, toKebabCase } from "@/lib/slug";
import { BIO_HTML_MAX, sanitizeBioHtml } from "@/lib/sanitize-bio";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/tenancy/errors";
import { isUniqueConflict } from "@/server/db/map";

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

function profileFromPerson(person: Person, userId: string): Profile {
  return {
    id: person.userId ?? person.id,
    userId: person.userId ?? userId,
    givenName: person.givenName,
    middleName: person.middleName,
    familyName: person.familyName,
    suffix: person.suffix ?? "",
    maidenName: person.maidenName ?? "",
    preferredName: person.preferredName ?? "",
    familyTitle: person.familyTitle ?? "",
    profileColor: person.profileColor ?? null,
    displayName: person.displayName,
    bio: "",
    birthDate: person.birthDate,
    sex: person.sex,
    phone: person.phone,
    altEmail: person.altEmail,
    image: null,
    onboardingCompletedAt: new Date(0).toISOString(),
  };
}

function trim(value: string | undefined, max: number, label: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const next = value.trim();
  if (next.length > max) {
    throw new ValidationError(`${label} must be ${max} characters or fewer`);
  }
  return next;
}

function normalizeProfileColor(value: string | null | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!value?.trim()) {
    return null;
  }
  const color = profileColorOrNull(value.trim());
  if (!color) {
    throw new ValidationError("Profile color must be a hex color such as #2563eb");
  }
  return color;
}

export function normalizeProfileInput(input: ProfileInput, { completing = false } = {}): ProfileInput {
  const givenName = trim(input.givenName, 80, "Given name");
  const familyName = trim(input.familyName, 80, "Family name");
  if (completing && !givenName) {
    throw new ValidationError("Given name is required");
  }
  if (completing && !familyName) {
    throw new ValidationError("Family name is required");
  }
  if (input.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
    throw new ValidationError("Birth date must be YYYY-MM-DD");
  }
  return {
    givenName,
    middleName: trim(input.middleName, 80, "Middle name"),
    familyName,
    suffix: trim(input.suffix, 80, "Suffix"),
    maidenName: trim(input.maidenName, 80, "Maiden name"),
    preferredName: trim(input.preferredName, 80, "Preferred name"),
    familyTitle: trim(input.familyTitle, 80, "Family title"),
    profileColor: normalizeProfileColor(input.profileColor),
    displayName: trim(input.displayName, 160, "Display name"),
    bio: input.bio === undefined ? undefined : sanitizeBioHtml(trim(input.bio, BIO_HTML_MAX, "Biography") ?? ""),
    birthDate: input.birthDate === undefined ? undefined : input.birthDate,
    sex: input.sex === undefined ? undefined : normalizeGender(input.sex) ?? null,
    phone: trim(input.phone, 40, "Phone"),
    altEmail: input.altEmail === undefined ? undefined : normalizeAltEmail(input.altEmail) ?? "",
    slug: input.slug === undefined ? undefined : toKebabCase(input.slug),
    image: input.image,
  };
}

function assertSlug(slug: string | undefined) {
  if (slug !== undefined && slug !== "" && !isSlug(slug)) {
    throw new ValidationError("Slug must be kebab-case");
  }
}

export function createProfileService() {
  return {
    async me(actor: Actor): Promise<{
      userId: string;
      profile: Profile;
      person: Person;
      onboardingComplete: boolean;
      familyCount: number;
    }> {
      const userId = requireUser(actor);
      if (isProxying(actor)) {
        const person = await findCurrentPerson(userId);
        if (!person) {
          throw new ForbiddenError("That child could not be loaded");
        }
        const profile = person.userId
          ? ((await findProfile(person.userId)) ?? profileFromPerson(person, person.userId))
          : profileFromPerson(person, userId);
        return {
          userId: person.userId ?? userId,
          profile,
          person,
          onboardingComplete: true,
          familyCount: await countFamiliesForUser(userId),
        };
      }
      const profile = (await findProfile(userId)) ?? (await ensureProfile({ id: userId }));
      const person = (await findPersonForUser(userId)) ?? (await ensurePersonForUser({ id: userId }));
      return {
        userId,
        // The profile may have been loaded before this person was claimed.
        profile: { ...profile, suffix: person.suffix ?? "", maidenName: person.maidenName ?? "" },
        person,
        onboardingComplete: Boolean(profile.onboardingCompletedAt),
        familyCount: await countFamiliesForUser(userId),
      };
    },

    async get(actor: Actor): Promise<Profile> {
      const userId = requireUser(actor);
      if (isProxying(actor)) {
        const me = await this.me(actor);
        return me.profile;
      }
      return (await findProfile(userId)) ?? (await ensureProfile({ id: userId }));
    },

    async update(actor: Actor, input: ProfileInput): Promise<Profile> {
      const userId = requireUser(actor);
      const next = normalizeProfileInput(input);
      assertSlug(next.slug);
      try {
        if (isProxying(actor) && !actor.actingUserId) {
          return await updateCurrentPersonProfile(userId, next);
        }
        await ensureProfile({ id: userId });
        if (next.familyTitle !== undefined || next.profileColor !== undefined || next.suffix !== undefined || next.maidenName !== undefined) {
          await ensurePersonForUser({ id: userId });
        }
        return await updateProfile(userId, next);
      } catch (error) {
        if (isUniqueConflict(error)) {
          throw new ConflictError("That slug is already in use");
        }
        throw error;
      }
    },

    async uploadAvatar(actor: Actor, file: File): Promise<Profile> {
      const userId = requireUser(actor);
      if (isProxying(actor) && !actor.actingUserId) {
        throw new ForbiddenError("A signed-in account is required to save a photo");
      }
      const contentType = validateAvatarFile(file);
      await ensureProfile({ id: userId });
      const current = (await findProfile(userId)) ?? (await ensureProfile({ id: userId }));
      const url = await putAvatarBlob(userId, file, contentType);
      const profile = await updateProfileImage(userId, url);
      if (current.image && current.image !== url) {
        await deleteAvatarBlob(current.image);
      }
      return profile;
    },

    async deleteAvatar(actor: Actor): Promise<Profile> {
      const userId = requireUser(actor);
      if (isProxying(actor) && !actor.actingUserId) {
        throw new ForbiddenError("A signed-in account is required to save a photo");
      }
      await ensureProfile({ id: userId });
      const current = (await findProfile(userId)) ?? (await ensureProfile({ id: userId }));
      const profile = await updateProfileImage(userId, null);
      await deleteAvatarBlob(current.image);
      return profile;
    },

    async complete(actor: Actor, input: ProfileInput): Promise<Profile> {
      const userId = requireUser(actor);
      const next = normalizeProfileInput(input, { completing: true });
      assertSlug(next.slug);
      if (isProxying(actor) && !actor.actingUserId) {
        return updateCurrentPersonProfile(userId, next);
      }
      await ensureProfile({ id: userId });
      await ensurePersonForUser({ id: userId });
      // Blank onboarding fields keep the suffix and maiden name the family already set.
      next.suffix = next.suffix || undefined;
      next.maidenName = next.maidenName || undefined;
      if (!next.preferredName) {
        // Onboarding starts blank, so keep a preferred name the family already set.
        const person = await findPersonForUser(userId);
        if (person?.preferredName) {
          return completeOnboarding(userId, { ...next, preferredName: person.preferredName });
        }
      }
      return completeOnboarding(userId, next);
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
