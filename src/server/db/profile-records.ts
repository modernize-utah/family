import { createId, withScope } from "@/server/db/scoped";
import { asDateOnly, asIso, asString, asStringOrNull } from "@/server/db/map";
import { normalizeEmail } from "@/server/family/email";
import type { Person, Profile, ProfileInput } from "@/server/profile/types";

function mapProfile(row: Record<string, unknown>): Profile {
  return {
    id: asString(row.id),
    userId: asString(row.userId),
    givenName: asString(row.givenName),
    familyName: asString(row.familyName),
    preferredName: asString(row.preferredName),
    displayName: asString(row.displayName),
    bio: asString(row.bio),
    birthDate: asDateOnly(row.birthDate),
    sex: asStringOrNull(row.sex),
    phone: asString(row.phone),
    image: asStringOrNull(row.image),
    onboardingCompletedAt: asIso(row.onboardingCompletedAt),
  };
}

export function mapPerson(row: Record<string, unknown>): Person {
  return {
    id: asString(row.id),
    userId: asStringOrNull(row.userId),
    email: asStringOrNull(row.email),
    givenName: asString(row.givenName),
    familyName: asString(row.familyName),
    displayName: asString(row.displayName),
    birthDate: asDateOnly(row.birthDate),
    sex: asStringOrNull(row.sex),
    living: row.living !== false,
  };
}

function displayNameFrom(input: { preferredName?: string; givenName?: string; familyName?: string; name?: string | null }) {
  if (input.preferredName?.trim()) {
    return input.preferredName.trim();
  }
  const combined = [input.givenName, input.familyName].filter(Boolean).join(" ").trim();
  return combined || input.name?.trim() || "";
}

export async function findProfile(userId: string): Promise<Profile | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.profile.findFirst({ where: { userId } });
    return row ? mapProfile(row) : null;
  });
}

export async function findPersonForUser(userId: string): Promise<Person | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.person.findFirst({ where: { userId } });
    return row ? mapPerson(row) : null;
  });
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
    const created = await db.profile.create({
      data: {
        id: createId("profile"),
        userId: user.id,
        displayName: user.name ?? "",
        image: user.image ?? null,
        updatedAt: new Date(),
      },
    });
    return mapProfile(created);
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
  return withScope({ type: "user", userId: user.id }, async (db) => {
    const again = await db.person.findFirst({ where: { userId: user.id } });
    if (again) {
      return mapPerson(again);
    }
    const created = await db.person.create({
      data: {
        id: createId("person"),
        userId: user.id,
        email,
        displayName: user.name ?? "",
        createdByUserId: user.id,
        updatedAt: new Date(),
      },
    });
    return mapPerson(created);
  });
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<Profile> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.profile.findFirst({ where: { userId } });
    if (!current) {
      throw new Error("Profile is missing");
    }
    const next = {
      givenName: input.givenName ?? asString(current.givenName),
      familyName: input.familyName ?? asString(current.familyName),
      preferredName: input.preferredName ?? asString(current.preferredName),
      displayName:
        input.displayName ??
        displayNameFrom({
          preferredName: input.preferredName ?? asString(current.preferredName),
          givenName: input.givenName ?? asString(current.givenName),
          familyName: input.familyName ?? asString(current.familyName),
        }),
      bio: input.bio ?? asString(current.bio),
      birthDate: input.birthDate === undefined ? current.birthDate : input.birthDate ? new Date(input.birthDate) : null,
      sex: input.sex === undefined ? current.sex : input.sex,
      phone: input.phone ?? asString(current.phone),
      image: input.image === undefined ? current.image : input.image,
    };
    await db.profile.updateMany({ where: { userId }, data: next });
    await db.person.updateMany({
      where: { userId },
      data: {
        givenName: next.givenName,
        familyName: next.familyName,
        displayName: next.displayName,
        birthDate: next.birthDate,
        sex: next.sex,
      },
    });
    const updated = await db.profile.findFirst({ where: { userId } });
    return mapProfile(updated ?? current);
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
    return mapProfile(updated);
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
