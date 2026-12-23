import type { Actor } from "@/server/auth/actor";
import {
  completeOnboarding,
  ensurePersonForUser,
  ensureProfile,
  findPersonForUser,
  findProfile,
  updateProfile,
} from "@/server/db/profile-records";
import { countFamiliesForUser } from "@/server/db/family-records";
import type { Person, Profile, ProfileInput } from "@/server/profile/types";
import { normalizeAltEmail, normalizeGender } from "@/server/family/person-fields";
import { isSlug, toKebabCase } from "@/lib/slug";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/tenancy/errors";
import { isUniqueConflict } from "@/server/db/map";

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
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
    preferredName: trim(input.preferredName, 80, "Preferred name"),
    displayName: trim(input.displayName, 160, "Display name"),
    bio: trim(input.bio, 2000, "Bio"),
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
      const profile = (await findProfile(userId)) ?? (await ensureProfile({ id: userId }));
      const person = (await findPersonForUser(userId)) ?? (await ensurePersonForUser({ id: userId }));
      return {
        userId,
        profile,
        person,
        onboardingComplete: Boolean(profile.onboardingCompletedAt),
        familyCount: await countFamiliesForUser(userId),
      };
    },

    async get(actor: Actor): Promise<Profile> {
      const userId = requireUser(actor);
      return (await findProfile(userId)) ?? (await ensureProfile({ id: userId }));
    },

    async update(actor: Actor, input: ProfileInput): Promise<Profile> {
      const userId = requireUser(actor);
      await ensureProfile({ id: userId });
      const next = normalizeProfileInput(input);
      assertSlug(next.slug);
      try {
        return await updateProfile(userId, next);
      } catch (error) {
        if (isUniqueConflict(error)) {
          throw new ConflictError("That slug is already in use");
        }
        throw error;
      }
    },

    async complete(actor: Actor, input: ProfileInput): Promise<Profile> {
      const userId = requireUser(actor);
      await ensureProfile({ id: userId });
      await ensurePersonForUser({ id: userId });
      const next = normalizeProfileInput(input, { completing: true });
      assertSlug(next.slug);
      return completeOnboarding(userId, next);
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
