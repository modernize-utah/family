import { CHILD_KINSHIPS, PARENT_KINSHIPS } from "@/server/family/constants";
import type { Person } from "@/server/profile/types";

export type ProxyMembership = {
  familyId: string;
  familyName: string;
  personId: string;
  kinship: string;
};

export type ProxyTarget = {
  personId: string;
  displayName: string;
  slug: string;
  username: string | null;
  hasAccount: boolean;
  familyNames: string[];
};

export type ProxyState = {
  active: boolean;
  actingPerson: Person | null;
  targets: ProxyTarget[];
};

export function proxyTargetsFor(
  actorPersonId: string,
  memberships: Array<ProxyMembership & { displayName: string; slug: string; userId: string | null; username?: string | null }>,
): ProxyTarget[] {
  const actorFamilies = new Map<string, string>();
  for (const membership of memberships) {
    if (membership.personId === actorPersonId && PARENT_KINSHIPS.has(membership.kinship)) {
      actorFamilies.set(membership.familyId, membership.familyName);
    }
  }
  if (actorFamilies.size === 0) {
    return [];
  }

  const targets = new Map<string, ProxyTarget>();
  for (const membership of memberships) {
    if (membership.personId === actorPersonId) {
      continue;
    }
    if (!actorFamilies.has(membership.familyId) || !CHILD_KINSHIPS.has(membership.kinship)) {
      continue;
    }
    const existing = targets.get(membership.personId);
    const familyName = actorFamilies.get(membership.familyId) ?? membership.familyName;
    if (existing) {
      if (!existing.familyNames.includes(familyName)) {
        existing.familyNames.push(familyName);
      }
      continue;
    }
    targets.set(membership.personId, {
      personId: membership.personId,
      displayName: membership.displayName,
      slug: membership.slug,
      username: membership.username ?? null,
      hasAccount: Boolean(membership.userId || membership.username),
      familyNames: [familyName],
    });
  }

  return [...targets.values()].sort((left, right) => left.displayName.localeCompare(right.displayName));
}

export function canActAsChild(
  actorPersonId: string,
  childPersonId: string,
  memberships: ProxyMembership[],
): boolean {
  if (actorPersonId === childPersonId) {
    return false;
  }
  const parentFamilies = new Set(
    memberships
      .filter((membership) => membership.personId === actorPersonId && PARENT_KINSHIPS.has(membership.kinship))
      .map((membership) => membership.familyId),
  );
  return memberships.some(
    (membership) =>
      membership.personId === childPersonId &&
      parentFamilies.has(membership.familyId) &&
      CHILD_KINSHIPS.has(membership.kinship),
  );
}
