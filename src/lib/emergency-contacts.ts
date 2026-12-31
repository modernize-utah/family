export const EMERGENCY_PRIORITIES = ["primary", "secondary", "alternate"] as const;
export type EmergencyPriority = (typeof EMERGENCY_PRIORITIES)[number];

export const DIRECTORY_EMERGENCY_PRIORITIES = ["none", "primary", "secondary", "alternate"] as const;
export type DirectoryEmergencyPriority = (typeof DIRECTORY_EMERGENCY_PRIORITIES)[number];

export const EMERGENCY_PRIORITY_LABELS: Record<EmergencyPriority, string> = {
  primary: "Primary",
  secondary: "Secondary",
  alternate: "Alternate",
};

export const DIRECTORY_EMERGENCY_PRIORITY_LABELS: Record<DirectoryEmergencyPriority, string> = {
  none: "None",
  primary: "Primary",
  secondary: "Secondary",
  alternate: "Alternate",
};

export const EMERGENCY_PRIORITY_ORDER: Record<DirectoryEmergencyPriority, number> = {
  primary: 0,
  secondary: 1,
  alternate: 2,
  none: 3,
};

export function isExclusiveEmergencyPriority(value: EmergencyPriority): boolean {
  return value === "primary" || value === "secondary";
}

export const CONTACT_RELATIONSHIPS = [
  "Mom",
  "Dad",
  "Parent",
  "Sister",
  "Brother",
  "Sibling",
  "Grandma",
  "Grandpa",
  "Grandparent",
  "Aunt",
  "Uncle",
  "Niece",
  "Nephew",
  "Cousin",
  "Son",
  "Daughter",
  "Wife",
  "Husband",
  "Spouse",
  "Partner",
  "Friend",
  "Neighbor",
  "Guardian",
  "Other",
] as const;

export const CONTACT_RELATIONSHIP_MAX = 40;
export const CONTACT_NOTES_MAX = 500;

export function isEmergencyPriority(value: string): value is EmergencyPriority {
  return (EMERGENCY_PRIORITIES as readonly string[]).includes(value);
}

export function isDirectoryEmergencyPriority(value: string): value is DirectoryEmergencyPriority {
  return (DIRECTORY_EMERGENCY_PRIORITIES as readonly string[]).includes(value);
}

export function relationshipLabel(memberName: string, relationship: string, relatedThrough = ""): string {
  const name = memberName.trim() || "Family member";
  const relation = relationship.trim();
  const through = relatedThrough.trim();
  const base = relation ? `${name}'s ${relation}` : name;
  return through ? `${base} through ${through}` : base;
}
