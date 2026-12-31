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

export const HOUSEHOLD_KINSHIPS = ["spouse", "partner", "child", "son", "daughter", "other"] as const;

export const CONNECTION_RELATIONSHIPS = [
  "parents",
  "children",
  "siblings",
  "in_laws",
  "grandparents",
  "grandchildren",
  "other",
] as const;

export const ACCESS_ROLES = ["owner", "editor", "viewer"] as const;

// Database rules such as app_parent_of_child repeat this list, so changes need a migration.
export const PARENT_KINSHIPS = new Set(["mother", "father", "parent", "guardian", "step_parent", "spouse", "partner", "other"]);
export const MEAL_PARENT_KINSHIPS = new Set(["mother", "father", "parent", "guardian", "step_parent"]);
export const CHILD_KINSHIPS = new Set(["child", "son", "daughter"]);
export const COUPLE_KINSHIPS = new Set(["spouse", "partner", "mother", "father"]);
export const PARTNER_KINSHIPS = new Set(["spouse", "partner"]);

export type Kinship = (typeof KINSHIPS)[number];
export type HouseholdKinship = (typeof HOUSEHOLD_KINSHIPS)[number];
export type ConnectionRelationship = (typeof CONNECTION_RELATIONSHIPS)[number];
export type AccessRole = (typeof ACCESS_ROLES)[number];

export function isKinship(value: string): value is Kinship {
  return (KINSHIPS as readonly string[]).includes(value);
}

export function isHouseholdKinship(value: string): value is HouseholdKinship {
  return (HOUSEHOLD_KINSHIPS as readonly string[]).includes(value);
}

export function isConnectionRelationship(value: string): value is ConnectionRelationship {
  return (CONNECTION_RELATIONSHIPS as readonly string[]).includes(value);
}

export function inverseConnectionRelationship(value: string): ConnectionRelationship {
  if (value === "parents") {
    return "children";
  }
  if (value === "children") {
    return "parents";
  }
  if (value === "grandparents") {
    return "grandchildren";
  }
  if (value === "grandchildren") {
    return "grandparents";
  }
  if (isConnectionRelationship(value)) {
    return value;
  }
  return "other";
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

export function canManageMeals(member: {
  kinship: string;
  person?: { username?: string | null } | null;
}): boolean {
  return MEAL_PARENT_KINSHIPS.has(member.kinship) && !isChildMember(member);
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
