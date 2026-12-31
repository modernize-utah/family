export const FAMILY_SECTIONS = ["members", "tree", "important-info", "extensions", "inherited-fields", "settings"] as const;

export type FamilySection = (typeof FAMILY_SECTIONS)[number];

export function isFamilySection(value: string): value is FamilySection {
  return (FAMILY_SECTIONS as readonly string[]).includes(value);
}

export function familySectionTabs(familySlug: string): Array<{
  id: FamilySection;
  label: string;
  href: string;
  icon: "users" | "list-plus" | "settings" | "clipboard-list" | "git-branch";
}> {
  const base = `/families/${familySlug}`;
  return [
    { id: "members", label: "Members", href: `${base}/members`, icon: "users" },
    { id: "tree", label: "Tree", href: `${base}/tree`, icon: "git-branch" },
    { id: "important-info", label: "Important Info", href: `${base}/important-info`, icon: "clipboard-list" },
    { id: "extensions", label: "Extended Family", href: `${base}/extensions`, icon: "users" },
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
