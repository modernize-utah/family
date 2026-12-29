import type { AiChildControl } from "@/lib/ai";
import { householdName } from "@/lib/person-name";
import { startOfUtcDay } from "@/server/ai/config";
import { runWithActingContext, runWithoutActingPerson } from "@/server/auth/acting-context";
import { isProxying, signedInUserId, type Actor } from "@/server/auth/actor";
import { aiChatEnabled, listAiSafetyEvents, setAiChatEnabled, type PersonScope } from "@/server/db/ai-records";
import { listFamiliesForUser, listFamilyMembers } from "@/server/db/family-records";
import { findCurrentPerson, findPersonForUser } from "@/server/db/profile-records";
import { canManageMeals, isChildMember } from "@/server/family/constants";
import type { FamilyMember } from "@/server/family/types";
import type { Person } from "@/server/profile/types";
import { ForbiddenError } from "@/server/tenancy/errors";

export function isMinor(birthDate: string | null | undefined, now = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate ?? "");
  if (!match) {
    return false;
  }
  const adult = Date.UTC(Number(match[1]) + 18, Number(match[2]) - 1, Number(match[3]));
  return now.getTime() < adult;
}

export function isChildPerson(
  person: Pick<Person, "username" | "birthDate">,
  kinships: string[],
  now = new Date(),
): boolean {
  return (
    Boolean(person.username) ||
    isMinor(person.birthDate, now) ||
    kinships.some((kinship) => isChildMember({ kinship, person }))
  );
}

const isGuardian = (member: FamilyMember) =>
  canManageMeals(member) && (member.accessRole === "owner" || member.accessRole === "editor");

async function household(userId: string): Promise<FamilyMember[]> {
  const families = await listFamiliesForUser(userId);
  return (await Promise.all(families.map((family) => listFamilyMembers(userId, family.id)))).flat();
}

const childIn = (person: Person, members: FamilyMember[]) =>
  isChildPerson(
    person,
    members.filter((member) => member.personId === person.id).map((member) => member.kinship),
  );

export type AgentAccess = {
  scope: PersonScope;
  person: Person;
  child: boolean;
  chatEnabled: boolean;
  guardians: FamilyMember[];
};

/** Resolves who is using the agent. Child rules apply if either side of a member switch is a child. */
export async function resolveAgentAccess(actor: Actor): Promise<AgentAccess | null> {
  const userId = actor.userId;
  if (!userId) {
    return null;
  }
  const current = await runWithActingContext(actor, async () => {
    const person = await findCurrentPerson(userId);
    return person ? { person, members: await household(userId) } : null;
  });
  if (!current) {
    return null;
  }
  const { person, members } = current;
  const scope = { userId, personId: person.id };
  const child = childIn(person, members);
  let signedInChild = false;
  let signedInEnabled = true;
  const signedIn = signedInUserId(actor);
  if (isProxying(actor) && signedIn) {
    const original = await runWithoutActingPerson(async () => {
      const owner = await findPersonForUser(signedIn);
      return owner ? { owner, members: await household(signedIn) } : null;
    });
    if (original && childIn(original.owner, original.members)) {
      signedInChild = true;
      signedInEnabled = await aiChatEnabled({ userId: signedIn, personId: original.owner.id });
    }
  }
  return {
    scope,
    person,
    child: child || signedInChild,
    chatEnabled: signedInEnabled && (!child || (await aiChatEnabled(scope))),
    guardians: members.filter((member) => member.personId !== person.id && isGuardian(member)),
  };
}

async function managedChildren(actor: Actor) {
  // Controls belong to the signed-in parent only, so a switched session cannot change them.
  if (!actor.userId || isProxying(actor)) {
    return null;
  }
  const person = await findCurrentPerson(actor.userId);
  if (!person) {
    return null;
  }
  const members = await household(actor.userId);
  if (childIn(person, members)) {
    return null;
  }
  const guarded = new Set(members.filter((m) => m.personId === person.id && isGuardian(m)).map((m) => m.familyId));
  return {
    scope: { userId: actor.userId, personId: person.id },
    children: members.filter(
      (m) => guarded.has(m.familyId) && m.personId !== person.id && isChildPerson(m.person, [m.kinship]),
    ),
  };
}

export async function listChildControls(actor: Actor): Promise<AiChildControl[]> {
  const managed = await managedChildren(actor);
  if (!managed) {
    return [];
  }
  return Promise.all(
    managed.children.map(async (child) => ({
      personId: child.personId,
      name: householdName(child.person),
      chatEnabled: await aiChatEnabled(managed.scope, child.personId),
      blockedToday: (await listAiSafetyEvents(managed.scope, startOfUtcDay(), child.personId)).length,
    })),
  );
}

export async function setChildControl(actor: Actor, personId: string, enabled: boolean) {
  const managed = await managedChildren(actor);
  if (!managed?.children.some((child) => child.personId === personId)) {
    throw new ForbiddenError("Only a parent can change this setting");
  }
  await setAiChatEnabled(managed.scope, personId, enabled);
}
