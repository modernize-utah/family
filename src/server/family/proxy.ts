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
  /** Profile photo, when the signed-in user may see it. */
  image?: string | null;
  profileColor?: string | null;
};

export type ProxyState = {
  active: boolean;
  actingPerson: Person | null;
  targets: ProxyTarget[];
  /** The signed-in user, who stays the same while switched to another member. */
  self?: { displayName: string; image: string | null; profileColor?: string | null };
};

type RankedProxyTarget = ProxyTarget & { birthDate: string | null };

function compareProxyTargetsByAge(left: RankedProxyTarget, right: RankedProxyTarget) {
  if (left.birthDate && right.birthDate) {
    const byBirthDate = left.birthDate.localeCompare(right.birthDate);
    if (byBirthDate !== 0) {
      return byBirthDate;
    }
  } else if (left.birthDate) {
    return -1;
  } else if (right.birthDate) {
    return 1;
  }
  return left.displayName.localeCompare(right.displayName);
}

export function proxyTargetsFor(
  actorPersonId: string,
  memberships: Array<
    ProxyMembership & {
      displayName: string;
      slug: string;
      userId: string | null;
      username?: string | null;
      birthDate?: string | null;
      profileColor?: string | null;
    }
  >,
): ProxyTarget[] {
  const actorFamilies = new Map<string, string>();
  for (const membership of memberships) {
    if (membership.personId === actorPersonId) {
      actorFamilies.set(membership.familyId, membership.familyName);
    }
  }
  if (actorFamilies.size === 0) {
    return [];
  }

  const targets = new Map<string, RankedProxyTarget>();
  for (const membership of memberships) {
    if (membership.personId === actorPersonId) {
      continue;
    }
    if (!actorFamilies.has(membership.familyId)) {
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
      birthDate: membership.birthDate ?? null,
      profileColor: membership.profileColor ?? null,
    });
  }

  return [...targets.values()].sort(compareProxyTargetsByAge).map((target) => ({
    personId: target.personId,
    displayName: target.displayName,
    slug: target.slug,
    username: target.username,
    hasAccount: target.hasAccount,
    familyNames: target.familyNames,
    ...(target.profileColor ? { profileColor: target.profileColor } : {}),
  }));
}

export function canSwitchToMember(
  actorPersonId: string,
  targetPersonId: string,
  memberships: ProxyMembership[],
): boolean {
  if (actorPersonId === targetPersonId) {
    return false;
  }
  const actorFamilies = new Set(
    memberships.filter((membership) => membership.personId === actorPersonId).map((membership) => membership.familyId),
  );
  return memberships.some(
    (membership) => membership.personId === targetPersonId && actorFamilies.has(membership.familyId),
  );
}
