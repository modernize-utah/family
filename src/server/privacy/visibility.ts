import { CHILD_KINSHIPS, COUPLE_KINSHIPS, PARENT_KINSHIPS, canEditFamily } from "@/server/family/constants";
import type { Visibility } from "@/server/privacy/constants";

export type GraphMembership = {
  familyId: string;
  personId: string;
  kinship: string;
  accessRole: string;
  userId: string | null;
};

export type RelationshipIndex = {
  viewerPersonId: string | null;
  immediate: Set<string>;
  extended: Set<string>;
  parentedChildren: Set<string>;
  unclaimedParentedChildren: Set<string>;
};

function addAll(target: Set<string>, values: Iterable<string>) {
  for (const value of values) {
    target.add(value);
  }
}

function membersByFamily(memberships: GraphMembership[]): Map<string, GraphMembership[]> {
  const map = new Map<string, GraphMembership[]>();
  for (const membership of memberships) {
    const list = map.get(membership.familyId) ?? [];
    list.push(membership);
    map.set(membership.familyId, list);
  }
  return map;
}

function familiesByPerson(memberships: GraphMembership[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const membership of memberships) {
    const list = map.get(membership.personId) ?? [];
    list.push(membership.familyId);
    map.set(membership.personId, list);
  }
  return map;
}

export function walkLinkedPersonIds(startPersonId: string, memberships: GraphMembership[]): Set<string> {
  const byFamily = membersByFamily(memberships);
  const byPerson = familiesByPerson(memberships);
  const seenPeople = new Set<string>([startPersonId]);
  const seenFamilies = new Set<string>();
  const queue = [...(byPerson.get(startPersonId) ?? [])];
  while (queue.length > 0) {
    const familyId = queue.shift();
    if (!familyId || seenFamilies.has(familyId)) {
      continue;
    }
    seenFamilies.add(familyId);
    for (const member of byFamily.get(familyId) ?? []) {
      if (seenPeople.has(member.personId)) {
        continue;
      }
      seenPeople.add(member.personId);
      for (const nextFamily of byPerson.get(member.personId) ?? []) {
        if (!seenFamilies.has(nextFamily)) {
          queue.push(nextFamily);
        }
      }
    }
  }
  return seenPeople;
}

function isChildLike(kinship: string): boolean {
  return CHILD_KINSHIPS.has(kinship);
}

function isSiblingLike(kinship: string): boolean {
  return kinship === "sibling" || CHILD_KINSHIPS.has(kinship);
}

export function immediatePersonIds(viewerPersonId: string, memberships: GraphMembership[]): Set<string> {
  const immediate = new Set<string>([viewerPersonId]);
  const byFamily = membersByFamily(memberships);
  const viewerFamilies = memberships.filter((membership) => membership.personId === viewerPersonId);
  for (const viewerMembership of viewerFamilies) {
    const members = byFamily.get(viewerMembership.familyId) ?? [];
    for (const other of members) {
      if (other.personId === viewerPersonId) {
        continue;
      }
      const parentChild =
        (PARENT_KINSHIPS.has(viewerMembership.kinship) && isChildLike(other.kinship)) ||
        (isChildLike(viewerMembership.kinship) && PARENT_KINSHIPS.has(other.kinship));
      const couple = COUPLE_KINSHIPS.has(viewerMembership.kinship) && COUPLE_KINSHIPS.has(other.kinship);
      const siblings = isSiblingLike(viewerMembership.kinship) && isSiblingLike(other.kinship);
      if (parentChild || couple || siblings) {
        immediate.add(other.personId);
      }
    }
  }
  return immediate;
}

export function parentedChildIds(
  viewer: GraphMembership[],
  memberships: GraphMembership[],
): { all: Set<string>; unclaimed: Set<string> } {
  const all = new Set<string>();
  const unclaimed = new Set<string>();
  const byFamily = membersByFamily(memberships);
  for (const viewerMembership of viewer) {
    if (!PARENT_KINSHIPS.has(viewerMembership.kinship) || !canEditFamily(viewerMembership.accessRole)) {
      continue;
    }
    for (const other of byFamily.get(viewerMembership.familyId) ?? []) {
      if (!isChildLike(other.kinship) || other.personId === viewerMembership.personId) {
        continue;
      }
      all.add(other.personId);
      if (!other.userId) {
        unclaimed.add(other.personId);
      }
    }
  }
  return { all, unclaimed };
}

export function buildRelationshipIndex(
  viewerPersonId: string | null,
  memberships: GraphMembership[],
): RelationshipIndex {
  if (!viewerPersonId) {
    return {
      viewerPersonId: null,
      immediate: new Set(),
      extended: new Set(),
      parentedChildren: new Set(),
      unclaimedParentedChildren: new Set(),
    };
  }
  const immediate = immediatePersonIds(viewerPersonId, memberships);
  const extended = walkLinkedPersonIds(viewerPersonId, memberships);
  addAll(extended, immediate);
  const viewerMemberships = memberships.filter((membership) => membership.personId === viewerPersonId);
  const parented = parentedChildIds(viewerMemberships, memberships);
  return {
    viewerPersonId,
    immediate,
    extended,
    parentedChildren: parented.all,
    unclaimedParentedChildren: parented.unclaimed,
  };
}

export function canViewVisibility(
  visibility: Visibility,
  ownerPersonId: string,
  index: RelationshipIndex,
  options?: { publicOnly?: boolean },
): boolean {
  if (index.viewerPersonId === ownerPersonId) {
    return true;
  }
  if (options?.publicOnly) {
    return visibility === "public";
  }
  if (visibility === "public") {
    return true;
  }
  if (visibility === "immediate") {
    return index.immediate.has(ownerPersonId);
  }
  if (visibility === "extended") {
    return index.extended.has(ownerPersonId);
  }
  return false;
}

export function canViewBuiltinField(
  fieldKey: string,
  visibility: Visibility,
  ownerPersonId: string,
  index: RelationshipIndex,
  options?: { publicOnly?: boolean },
): boolean {
  if (canViewVisibility(visibility, ownerPersonId, index, options)) {
    return true;
  }
  if (options?.publicOnly) {
    return false;
  }
  if (index.unclaimedParentedChildren.has(ownerPersonId)) {
    return true;
  }
  if (index.parentedChildren.has(ownerPersonId) && (visibility === "immediate" || visibility === "extended")) {
    return true;
  }
  return fieldKey === "displayName" && visibility === "public";
}

export function canViewCustomField(
  visibility: Visibility,
  secret: boolean,
  ownerPersonId: string,
  index: RelationshipIndex,
  options?: { publicOnly?: boolean },
): boolean {
  if (secret && visibility === "public") {
    return index.viewerPersonId === ownerPersonId;
  }
  if (canViewVisibility(visibility, ownerPersonId, index, options)) {
    return true;
  }
  if (options?.publicOnly) {
    return false;
  }
  return index.parentedChildren.has(ownerPersonId);
}

export function canManageChildFields(ownerPersonId: string, index: RelationshipIndex): boolean {
  return index.unclaimedParentedChildren.has(ownerPersonId);
}
