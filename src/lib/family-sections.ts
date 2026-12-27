export const FAMILY_SECTIONS = ["members", "assignments", "inherited-fields", "settings"] as const;

export type FamilySection = (typeof FAMILY_SECTIONS)[number];

export function isFamilySection(value: string): value is FamilySection {
  return (FAMILY_SECTIONS as readonly string[]).includes(value);
}

export function familySectionTabs(familySlug: string): Array<{
  id: FamilySection;
  label: string;
  href: string;
  icon: "users" | "clipboard-list" | "list-plus" | "settings";
}> {
  const base = `/families/${familySlug}`;
  return [
    { id: "members", label: "Members", href: `${base}/members`, icon: "users" },
    { id: "assignments", label: "Assignments", href: `${base}/assignments`, icon: "clipboard-list" },
    { id: "inherited-fields", label: "Inherited Child Fields", href: `${base}/inherited-fields`, icon: "list-plus" },
    { id: "settings", label: "Settings", href: `${base}/settings`, icon: "settings" },
  ];
}

export function familySectionFromPath(pathname: string): FamilySection {
  const segment = pathname.split("/").filter(Boolean)[2] ?? "members";
  if (segment === "identity") {
    return "settings";
  }
  return isFamilySection(segment) ? segment : "members";
}

export function isFamilyWorkspacePath(pathname: string): boolean {
  return /^\/families\/(?!new$)[^/]+(?:\/.*)?$/.test(pathname);
}
