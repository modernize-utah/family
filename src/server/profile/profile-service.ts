import type { Actor } from "@/server/auth/actor";
import { isProxying } from "@/server/auth/actor";
import {
  completeOnboarding,
  ensurePersonForUser,
  ensureProfile,
  findCurrentPerson,
  findPersonForUser,
  findProfile,
  updateProfile,
} from "@/server/db/profile-records";
import { countFamiliesForUser } from "@/server/db/family-records";
import type { Person, Profile, ProfileInput } from "@/server/profile/types";
import { normalizeAltEmail, normalizeGender } from "@/server/family/person-fields";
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
    preferredName: "",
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

function assertNotProxying(actor: Actor) {
  if (isProxying(actor) && !actor.actingUserId) {
    throw new ForbiddenError("Stop acting as this child before changing a profile");
  }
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
        profile,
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
      assertNotProxying(actor);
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
      assertNotProxying(actor);
      if (isProxying(actor)) {
        throw new ForbiddenError("Stop acting as this child before finishing onboarding");
      }
      await ensureProfile({ id: userId });
      await ensurePersonForUser({ id: userId });
      const next = normalizeProfileInput(input, { completing: true });
      assertSlug(next.slug);
      return completeOnboarding(userId, next);
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
