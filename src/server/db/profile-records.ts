import { findPersonRowInScope } from "@/server/db/current-person";
import { createId, withScope } from "@/server/db/scoped";
import { asDateOnly, asIso, asString, asStringOrNull, isUniqueConflict } from "@/server/db/map";
import { normalizeEmail } from "@/server/family/email";
import { displayNameFrom } from "@/server/family/person-fields";
import type { Person, Profile, ProfileInput } from "@/server/profile/types";
import { ConflictError } from "@/server/tenancy/errors";
import { personFullName, slugCandidate, slugFromName } from "@/lib/slug";

function mapProfile(row: Record<string, unknown>): Profile {
  return {
    id: asString(row.id),
    userId: asString(row.userId),
    givenName: asString(row.givenName),
    middleName: asString(row.middleName),
    familyName: asString(row.familyName),
    preferredName: asString(row.preferredName),
    displayName: asString(row.displayName),
    bio: asString(row.bio),
    birthDate: asDateOnly(row.birthDate),
    sex: asStringOrNull(row.sex),
    phone: asString(row.phone),
    altEmail: asString(row.altEmail),
    image: asStringOrNull(row.image),
    onboardingCompletedAt: asIso(row.onboardingCompletedAt),
  };
}

export function mapPerson(row: Record<string, unknown>): Person {
  return {
    id: asString(row.id),
    userId: asStringOrNull(row.userId),
    email: asStringOrNull(row.email),
    username: asStringOrNull(row.username),
    slug: asString(row.slug),
    altEmail: asString(row.altEmail),
    givenName: asString(row.givenName),
    middleName: asString(row.middleName),
    familyName: asString(row.familyName),
    suffix: asString(row.suffix),
    maidenName: asString(row.maidenName),
    preferredName: asString(row.preferredName),
    familyTitle: asString(row.familyTitle),
    profileColor: asStringOrNull(row.profileColor),
    displayName: asString(row.displayName),
    birthDate: asDateOnly(row.birthDate),
    sex: asStringOrNull(row.sex),
    phone: asString(row.phone),
    living: row.living !== false,
  };
}

/** Profile fields stored only on the person row. */
function personOnlyFields(person: Record<string, unknown> | null | undefined) {
  return {
    suffix: asString(person?.suffix),
    maidenName: asString(person?.maidenName),
    familyTitle: asString(person?.familyTitle),
    profileColor: asStringOrNull(person?.profileColor),
  };
}

export async function findProfile(userId: string): Promise<Profile | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.profile.findFirst({ where: { userId } });
    if (!row) {
      return null;
    }
    const person = await db.person.findFirst({ where: { userId } });
    return { ...mapProfile(row), ...personOnlyFields(person) };
  });
}

export async function findProfileByUserId(viewerUserId: string, ownerUserId: string): Promise<Profile | null> {
  return withScope({ type: "user", userId: viewerUserId }, async (db) => {
    const row = await db.profile.findFirst({ where: { userId: ownerUserId } });
    return row ? mapProfile(row) : null;
  });
}

export async function findPublicProfileBySlug(slug: string, ownerUserId: string): Promise<Profile | null> {
  return withScope({ type: "public-profile", slug }, async (db) => {
    const row = await db.profile.findFirst({ where: { userId: ownerUserId } });
    return row ? mapProfile(row) : null;
  });
}

export async function findPersonForUser(userId: string): Promise<Person | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.person.findFirst({ where: { userId } });
    return row ? mapPerson(row) : null;
  });
}

export async function findCurrentPerson(userId: string): Promise<Person | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await findPersonRowInScope(db, userId);
    return row ? mapPerson(row) : null;
  });
}

export async function updatePersonSignIn(
  userId: string,
  input: { username: string; email?: string | null },
): Promise<Person | null> {
  try {
    return await withScope({ type: "user", userId }, async (db) => {
      await db.person.updateMany({
        where: { userId },
        data: {
          username: input.username,
          ...(input.email !== undefined ? { email: input.email } : {}),
        },
      });
      const row = await db.person.findFirst({ where: { userId } });
      return row ? mapPerson(row) : null;
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("That username is already taken");
    }
    throw error;
  }
}

export async function ensureProfile(user: {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}): Promise<Profile> {
  const existing = await findProfile(user.id);
  if (existing) {
    return existing;
  }
  return withScope({ type: "user", userId: user.id }, async (db) => {
    const again = await db.profile.findFirst({ where: { userId: user.id } });
    if (again) {
      return mapProfile(again);
    }
    const person = await db.person.findFirst({ where: { userId: user.id } });
    const created = await db.profile.create({
      data: {
        id: createId("profile"),
        userId: user.id,
        displayName: user.name ?? "",
        preferredName: asString(person?.preferredName),
        image: user.image ?? null,
        updatedAt: new Date(),
      },
    });
    return { ...mapProfile(created), ...personOnlyFields(person) };
  });
}

export async function ensurePersonForUser(user: {
  id: string;
  name?: string | null;
  email?: string | null;
}): Promise<Person> {
  const existing = await findPersonForUser(user.id);
  if (existing) {
    return existing;
  }
  const email = normalizeEmail(user.email);
  if (email) {
    const claimed = await claimPersonByEmail(user.id, email);
    if (claimed) {
      return claimed;
    }
  }
  const base = slugFromName(user.name || email?.split("@")[0] || "member", "member");
  let lastError: unknown;
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = slugCandidate(base, attempt);
    try {
      return await withScope({ type: "user", userId: user.id }, async (db) => {
        const again = await db.person.findFirst({ where: { userId: user.id } });
        if (again) {
          return mapPerson(again);
        }
        const created = await db.person.create({
          data: {
            id: createId("person"),
            userId: user.id,
            email,
            slug,
            displayName: user.name ?? "",
            createdByUserId: user.id,
            updatedAt: new Date(),
          },
        });
        await db.user.updateMany({
          where: { id: user.id },
          data: { slug },
        });
        return mapPerson(created);
      });
    } catch (error) {
      lastError = error;
      if (!isUniqueConflict(error)) {
        throw error;
      }
    }
  }
  throw lastError;
}

export async function updateProfileImage(userId: string, image: string | null): Promise<Profile> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.profile.findFirst({ where: { userId } });
    if (!current) {
      throw new Error("Profile is missing");
    }
    await db.profile.updateMany({ where: { userId }, data: { image } });
    await db.user.updateMany({ where: { id: userId }, data: { image } });
    const updated = await db.profile.findFirst({ where: { userId } });
    const person = await db.person.findFirst({ where: { userId } });
    return { ...mapProfile(updated ?? current), ...personOnlyFields(person) };
  });
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<Profile> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.profile.findFirst({ where: { userId } });
    if (!current) {
      throw new Error("Profile is missing");
    }
    const person = await db.person.findFirst({ where: { userId } });
    const suffix = input.suffix ?? asString(person?.suffix);
    const maidenName = input.maidenName ?? asString(person?.maidenName);
    const next = {
      givenName: input.givenName ?? asString(current.givenName),
      middleName: input.middleName ?? asString(current.middleName),
      familyName: input.familyName ?? asString(current.familyName),
      preferredName: input.preferredName ?? asString(current.preferredName),
      displayName:
        input.displayName ??
        displayNameFrom({
          preferredName: input.preferredName ?? asString(current.preferredName),
          givenName: input.givenName ?? asString(current.givenName),
          middleName: input.middleName ?? asString(current.middleName),
          familyName: input.familyName ?? asString(current.familyName),
          suffix,
        }),
      bio: input.bio ?? asString(current.bio),
      birthDate: input.birthDate === undefined ? current.birthDate : input.birthDate ? new Date(input.birthDate) : null,
      sex: input.sex === undefined ? current.sex : input.sex,
      phone: input.phone ?? asString(current.phone),
      altEmail: input.altEmail ?? asString(current.altEmail),
      image: input.image === undefined ? current.image : input.image,
    };
    await db.profile.updateMany({ where: { userId }, data: next });
    const nextSlug =
      (input.slug ? slugFromName(input.slug, "member") : "") ||
      asString(person?.slug) ||
      slugFromName(
        personFullName({
          givenName: next.givenName,
          middleName: next.middleName,
          familyName: next.familyName,
          displayName: next.displayName,
        }),
        "member",
      );
    await db.person.updateMany({
      where: { userId },
      data: {
        givenName: next.givenName,
        middleName: next.middleName,
        familyName: next.familyName,
        preferredName: next.preferredName,
        suffix,
        maidenName,
        ...(input.familyTitle !== undefined ? { familyTitle: input.familyTitle } : {}),
        ...(input.profileColor !== undefined ? { profileColor: input.profileColor } : {}),
        displayName: next.displayName,
        slug: nextSlug,
        birthDate: next.birthDate,
        sex: next.sex,
        phone: next.phone,
        altEmail: next.altEmail,
      },
    });
    await db.user.updateMany({
      where: { id: userId },
      data: { slug: nextSlug },
    });
    const updated = await db.profile.findFirst({ where: { userId } });
    return {
      ...mapProfile(updated ?? current),
      suffix,
      maidenName,
      familyTitle: input.familyTitle ?? asString(person?.familyTitle),
      profileColor: input.profileColor !== undefined ? input.profileColor : asStringOrNull(person?.profileColor),
    };
  });
}

export async function updateCurrentPersonProfile(userId: string, input: ProfileInput): Promise<Profile> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      throw new Error("Person is missing");
    }
    const givenName = input.givenName ?? asString(person.givenName);
    const middleName = input.middleName ?? asString(person.middleName);
    const familyName = input.familyName ?? asString(person.familyName);
    const suffix = input.suffix ?? asString(person.suffix);
    const maidenName = input.maidenName ?? asString(person.maidenName);
    const preferredName = input.preferredName ?? asString(person.preferredName);
    const familyTitle = input.familyTitle ?? asString(person.familyTitle);
    const displayName =
      input.displayName ??
      displayNameFrom({
        preferredName,
        givenName,
        middleName,
        familyName,
        suffix,
      });
    const nextSlug =
      (input.slug ? slugFromName(input.slug, "member") : "") ||
      asString(person.slug) ||
      slugFromName(personFullName({ givenName, middleName, familyName, displayName }), "member");
    await db.person.updateMany({
      where: { id: asString(person.id) },
      data: {
        givenName,
        middleName,
        familyName,
        suffix,
        maidenName,
        preferredName,
        familyTitle,
        ...(input.profileColor !== undefined ? { profileColor: input.profileColor } : {}),
        displayName,
        slug: nextSlug,
        birthDate: input.birthDate === undefined ? person.birthDate : input.birthDate ? new Date(input.birthDate) : null,
        sex: input.sex === undefined ? person.sex : input.sex,
        phone: input.phone ?? asString(person.phone),
        altEmail: input.altEmail ?? asString(person.altEmail),
      },
    });
    const updated = await db.person.findFirst({ where: { id: asString(person.id) } });
    const mapped = mapPerson(updated ?? person);
    return {
      id: mapped.userId ?? mapped.id,
      userId: mapped.userId ?? userId,
      givenName: mapped.givenName,
      middleName: mapped.middleName,
      familyName: mapped.familyName,
      suffix: mapped.suffix ?? "",
      maidenName: mapped.maidenName ?? "",
      preferredName: mapped.preferredName ?? "",
      familyTitle: mapped.familyTitle ?? "",
      profileColor: mapped.profileColor ?? null,
      displayName: mapped.displayName,
      bio: input.bio ?? "",
      birthDate: mapped.birthDate,
      sex: mapped.sex,
      phone: mapped.phone,
      altEmail: mapped.altEmail,
      image: input.image ?? null,
      onboardingCompletedAt: new Date(0).toISOString(),
    };
  });
}

export async function completeOnboarding(userId: string, input: ProfileInput): Promise<Profile> {
  await updateProfile(userId, input);
  return withScope({ type: "user", userId }, async (db) => {
    await db.profile.updateMany({
      where: { userId },
      data: { onboardingCompletedAt: new Date() },
    });
    const updated = await db.profile.findFirst({ where: { userId } });
    if (!updated) {
      throw new Error("Profile is missing");
    }
    const person = await db.person.findFirst({ where: { userId } });
    return { ...mapProfile(updated), ...personOnlyFields(person) };
  });
}

export async function findUserByEmail(email: string): Promise<{ id: string; email: string | null; name: string | null } | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }
  return withScope({ type: "lookup", email: normalized }, async (db) => {
    const row = await db.user.findFirst({ where: { email: normalized } });
    if (!row) {
      return null;
    }
    return {
      id: asString(row.id),
      email: asStringOrNull(row.email),
      name: asStringOrNull(row.name),
    };
  });
}

export async function findPersonByEmail(email: string): Promise<Person | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }
  return withScope({ type: "lookup", email: normalized }, async (db) => {
    const row = await db.person.findFirst({ where: { email: normalized } });
    return row ? mapPerson(row) : null;
  });
}

export async function claimPersonByEmail(userId: string, email: string): Promise<Person | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }
  return withScope({ type: "lookup", email: normalized, userId }, async (db) => {
    const person = await db.person.findFirst({ where: { email: normalized } });
    if (!person) {
      return null;
    }
    if (person.userId && person.userId !== userId) {
      return mapPerson(person);
    }
    await db.person.updateMany({
      where: { email: normalized },
      data: { userId },
    });
    const invites = await db.familyInvite.findMany({ where: { email: normalized, status: "pending" } });
    for (const invite of invites) {
      await db.familyInvite.updateMany({
        where: { id: invite.id },
        data: { status: "claimed" },
      });
    }
    const updated = await db.person.findFirst({ where: { email: normalized } });
    return updated ? mapPerson(updated) : mapPerson(person);
  });
}

export async function claimInvitesForUser(user: { id: string; email?: string | null }): Promise<void> {
  const email = normalizeEmail(user.email);
  if (!email) {
    return;
  }
  await claimPersonByEmail(user.id, email);
}
