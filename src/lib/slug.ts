const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const RESERVED_FAMILY_SLUGS = new Set(["new", "default"]);
export const RESERVED_MEMBER_SLUGS = new Set([
  "members",
  "assignments",
  "turns",
  "responsibilities",
  "chat",
  "tree",
  "identity",
  "inherited-fields",
  "important-info",
  "extensions",
  "settings",
  "calendar",
  "meals",
  "lists",
  "tasks",
  "new",
]);

export function toKebabCase(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export function isSlug(value: string): boolean {
  return SLUG_PATTERN.test(value) && value.length <= 80;
}

export function slugFromName(value: string, fallback = "item"): string {
  return toKebabCase(value) || toKebabCase(fallback) || "item";
}

export function slugCandidate(base: string, attempt: number): string {
  if (attempt <= 1) {
    return base;
  }
  const suffix = `-${attempt}`;
  return `${base.slice(0, Math.max(1, 80 - suffix.length))}${suffix}`;
}

export function familyPath(family: { slug?: string; id: string }, suffix = ""): string {
  return `/families/${family.slug || family.id}${suffix}`;
}

export function memberPath(
  family: { slug?: string; id: string },
  member: { slug?: string; personId?: string; id?: string },
): string {
  const memberSlug = member.slug || member.personId || member.id || "";
  return `${familyPath(family)}/${memberSlug}`;
}

export function personFullName(person: {
  givenName?: string;
  middleName?: string;
  familyName?: string;
  displayName?: string;
}): string {
  return (
    [person.givenName, person.middleName, person.familyName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ")
      .trim() ||
    person.displayName?.trim() ||
    ""
  );
}
