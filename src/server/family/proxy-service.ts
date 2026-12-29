import { householdName } from "@/lib/person-name";
import type { Actor } from "@/server/auth/actor";
import { signedInUserId } from "@/server/auth/actor";
import { runWithoutActingPerson } from "@/server/auth/acting-context";
import { authenticateMemberPincode, muAuthPincodeCheckForMember } from "@/server/auth/mu-auth-credentials";
import { isPersonId } from "@/server/auth/proxy-cookie";
import {
  findPersonById,
  listFamiliesForUser,
  listFamilyMembers,
} from "@/server/db/family-records";
import { findPersonForUser } from "@/server/db/profile-records";
import { findTenantIdForUser } from "@/server/db/records";
import { canSwitchToMember, proxyTargetsFor, type ProxyState } from "@/server/family/proxy";
import type { createFieldsService } from "@/server/privacy/fields-service";
import type { Person } from "@/server/profile/types";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

function requireSignedIn(actor: Actor): string {
  const userId = signedInUserId(actor);
  if (!userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return userId;
}

async function membershipsForUser(userId: string) {
  const person = await findPersonForUser(userId);
  if (!person) {
    return { person: null, memberships: [] as Array<{
      familyId: string;
      familyName: string;
      personId: string;
      kinship: string;
      displayName: string;
      slug: string;
      userId: string | null;
      username: string | null;
      birthDate: string | null;
      profileColor: string | null;
    }> };
  }
  const families = await listFamiliesForUser(userId);
  const memberships = [];
  for (const family of families) {
    const members = await listFamilyMembers(userId, family.id);
    for (const member of members) {
      memberships.push({
        familyId: family.id,
        familyName: family.name,
        personId: member.personId,
        kinship: member.kinship,
        displayName: householdName(member.person),
        slug: member.person.slug,
        userId: member.person.userId,
        username: member.person.username,
        birthDate: member.person.birthDate,
        profileColor: member.person.profileColor ?? null,
      });
    }
  }
  return { person, memberships };
}

type ProxyDeps = {
  fields?: Pick<ReturnType<typeof createFieldsService>, "visibleImages">;
};

export async function listProxyState(actor: Actor, deps: ProxyDeps = {}): Promise<ProxyState> {
  const userId = requireSignedIn(actor);
  return runWithoutActingPerson(async () => {
    const { person, memberships } = await membershipsForUser(userId);
    const targets = person ? proxyTargetsFor(person.id, memberships) : [];
    let actingPerson: Person | null = null;
    if (actor.actingPersonId) {
      actingPerson = (await findPersonById(userId, actor.actingPersonId)) ?? null;
    }
    const active = Boolean(actor.actingPersonId && actingPerson);
    if (!person || !deps.fields || (targets.length === 0 && !active)) {
      return { active, actingPerson, targets };
    }
    // The switcher belongs to the signed-in user, so check photo visibility as them.
    const viewer: Actor = { ...actor, userId, actingPersonId: null, actingUserId: null };
    const images = await deps.fields.visibleImages(viewer, [person.id, ...targets.map((target) => target.personId)]);
    return {
      active,
      actingPerson,
      targets: targets.map((target) => ({ ...target, image: images.get(target.personId) ?? null })),
      self: {
        displayName: householdName(person),
        image: images.get(person.id) ?? null,
        profileColor: person.profileColor ?? null,
      },
    };
  });
}

export async function resolveActingPerson(actor: Actor, personId: string): Promise<Person> {
  const userId = requireSignedIn(actor);
  if (!isPersonId(personId)) {
    throw new ValidationError("Choose a member to switch to");
  }
  return runWithoutActingPerson(async () => {
    const { person, memberships } = await membershipsForUser(userId);
    if (!person || !canSwitchToMember(person.id, personId, memberships)) {
      throw new ForbiddenError("You can only switch to a member of a family you belong to");
    }
    const member = await findPersonById(userId, personId);
    if (!member) {
      throw new NotFoundError("Family member not found");
    }
    return member;
  });
}

export async function verifySwitchCredentials(
  actor: Actor,
  person: Person,
  input: { pincode?: string },
) {
  const userId = requireSignedIn(actor);
  const check = muAuthPincodeCheckForMember(userId, person);
  if (!check) {
    throw new ValidationError("This member needs a Modernize Utah account before you can switch to them");
  }
  if (!input.pincode) {
    throw new ValidationError("Enter that member's pincode");
  }
  await authenticateMemberPincode(userId, person, input.pincode);
}

export async function applyProxyToActor(actor: Actor, personId: string | null): Promise<Actor> {
  if (actor.method !== "session") {
    return { ...actor, signedInUserId: actor.userId, actingPersonId: null, actingUserId: null };
  }
  return switchActor(actor, personId);
}

/** Applies a switched member named in a verified in-app agent token. Fails closed. */
export async function applyAgentProxy(actor: Actor, personId: string): Promise<Actor | null> {
  const switched = await switchActor(actor, personId);
  return switched.actingPersonId === personId ? switched : null;
}

async function switchActor(actor: Actor, personId: string | null): Promise<Actor> {
  if (!actor.userId || !personId) {
    return { ...actor, signedInUserId: actor.userId, actingPersonId: null, actingUserId: null };
  }
  try {
    const child = await resolveActingPerson(
      { ...actor, signedInUserId: actor.userId, actingPersonId: null, actingUserId: null },
      personId,
    );
    if (child.userId) {
      const tenantId = (await findTenantIdForUser(child.userId)) ?? actor.tenantId;
      return {
        tenantId,
        userId: child.userId,
        method: actor.method,
        signedInUserId: actor.userId,
        actingPersonId: child.id,
        actingUserId: child.userId,
      };
    }
    return {
      ...actor,
      signedInUserId: actor.userId,
      actingPersonId: child.id,
      actingUserId: null,
    };
  } catch {
    return { ...actor, signedInUserId: actor.userId, actingPersonId: null, actingUserId: null };
  }
}

export async function startProxy(
  actor: Actor,
  personId: string,
  credentials: { pincode?: string },
) {
  const child = await resolveActingPerson(actor, personId);
  await verifySwitchCredentials(actor, child, credentials);
  return child;
}

export function createProxyService(deps: ProxyDeps = {}) {
  return {
    state: (actor: Actor) => listProxyState(actor, deps),
    resolve: resolveActingPerson,
    start: startProxy,
  };
}

export type ProxyService = ReturnType<typeof createProxyService>;
