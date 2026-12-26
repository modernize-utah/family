export const KINSHIPS = [
  "mother",
  "father",
  "parent",
  "spouse",
  "partner",
  "child",
  "son",
  "daughter",
  "sibling",
  "guardian",
  "step_parent",
  "other",
] as const;

export const ACCESS_ROLES = ["owner", "editor", "viewer"] as const;

export const PARENT_KINSHIPS = new Set(["mother", "father", "parent", "guardian", "step_parent"]);
export const CHILD_KINSHIPS = new Set(["child", "son", "daughter"]);
export const COUPLE_KINSHIPS = new Set(["spouse", "partner", "mother", "father"]);

export type Kinship = (typeof KINSHIPS)[number];
export type AccessRole = (typeof ACCESS_ROLES)[number];

export function isKinship(value: string): value is Kinship {
  return (KINSHIPS as readonly string[]).includes(value);
}

export function isAccessRole(value: string): value is AccessRole {
  return (ACCESS_ROLES as readonly string[]).includes(value);
}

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

export function parentSubtype(kinship: string): string {
  if (kinship === "step_parent") {
    return "step";
  }
  if (kinship === "guardian") {
    return "guardian";
  }
  return "biological";
}

export function coupleSubtype(kinship: string): string {
  return kinship === "partner" ? "partnered" : "married";
}
