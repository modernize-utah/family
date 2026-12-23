import { CHILD_KINSHIPS, COUPLE_KINSHIPS, PARENT_KINSHIPS, coupleSubtype, parentSubtype } from "@/server/family/constants";
import { ConflictError } from "@/server/tenancy/errors";

export type MemberKinship = {
  personId: string;
  kinship: string;
};

export type RelationshipEdge = {
  fromPersonId: string;
  toPersonId: string;
  type: "parent_child" | "couple";
  subtype: string;
};

export function edgesForMemberships(members: MemberKinship[]): RelationshipEdge[] {
  const parents = members.filter((member) => PARENT_KINSHIPS.has(member.kinship));
  const children = members.filter((member) => CHILD_KINSHIPS.has(member.kinship));
  const couples = members.filter((member) => COUPLE_KINSHIPS.has(member.kinship));
  const edges: RelationshipEdge[] = [];

  for (const parent of parents) {
    for (const child of children) {
      if (parent.personId === child.personId) {
        continue;
      }
      edges.push({
        fromPersonId: parent.personId,
        toPersonId: child.personId,
        type: "parent_child",
        subtype: parentSubtype(parent.kinship),
      });
    }
  }

  for (let i = 0; i < couples.length; i += 1) {
    for (let j = i + 1; j < couples.length; j += 1) {
      const left = couples[i];
      const right = couples[j];
      if (!left || !right) {
        continue;
      }
      const [fromPersonId, toPersonId] = [left.personId, right.personId].sort();
      edges.push({
        fromPersonId,
        toPersonId,
        type: "couple",
        subtype: coupleSubtype(left.kinship === "partner" || right.kinship === "partner" ? "partner" : "spouse"),
      });
    }
  }

  return edges;
}

export function wouldCycle(
  existing: Array<{ fromPersonId: string; toPersonId: string; type: string }>,
  next: { fromPersonId: string; toPersonId: string; type: string },
): boolean {
  if (next.type !== "parent_child") {
    return false;
  }
  if (next.fromPersonId === next.toPersonId) {
    return true;
  }
  const children = new Map<string, string[]>();
  for (const edge of existing) {
    if (edge.type !== "parent_child") {
      continue;
    }
    const list = children.get(edge.fromPersonId) ?? [];
    list.push(edge.toPersonId);
    children.set(edge.fromPersonId, list);
  }
  const stack = [next.toPersonId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || seen.has(current)) {
      continue;
    }
    if (current === next.fromPersonId) {
      return true;
    }
    seen.add(current);
    for (const child of children.get(current) ?? []) {
      stack.push(child);
    }
  }
  return false;
}

export function assertNoCycle(
  existing: Array<{ fromPersonId: string; toPersonId: string; type: string }>,
  next: { fromPersonId: string; toPersonId: string; type: string },
) {
  if (wouldCycle(existing, next)) {
    throw new ConflictError("That parent-child link would create a cycle");
  }
}
