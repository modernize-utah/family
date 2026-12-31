export const CHILD_KINSHIPS = new Set(["child", "son", "daughter"]);

export function canEditFamily(role: string): boolean {
  return role === "owner" || role === "editor";
}

export function isChildMember(member: {
  kinship: string;
  person?: { username?: string | null } | null;
}): boolean {
  return CHILD_KINSHIPS.has(member.kinship) || Boolean(member.person?.username);
}

export function canManageFamilyMembers(member: {
  kinship: string;
  accessRole: string;
  person?: { username?: string | null } | null;
}): boolean {
  return canEditFamily(member.accessRole) && !isChildMember(member);
}
