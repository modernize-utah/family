type NamedPerson = {
  familyTitle?: string | null;
  preferredName?: string | null;
  givenName?: string | null;
  middleName?: string | null;
  familyName?: string | null;
  suffix?: string | null;
  displayName?: string | null;
  householdName?: string | null;
};

/** The name used for a person inside their immediate family. */
export function householdName(person: NamedPerson | null | undefined, fallback = "Family member"): string {
  if (!person) {
    return fallback;
  }
  return (
    person.householdName?.trim() ||
    person.familyTitle?.trim() ||
    person.preferredName?.trim() ||
    person.givenName?.trim() ||
    person.displayName?.trim().split(/\s+/)[0] ||
    person.middleName?.trim() ||
    person.familyName?.trim() ||
    fallback
  );
}

/** The given, middle, and family names followed by any suffix. */
export function fullNameWithSuffix(person: NamedPerson): string {
  const name = [person.givenName, person.middleName, person.familyName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  const suffix = person.suffix?.trim();
  return name && suffix ? `${name} ${suffix}` : name;
}

/** The household name for immediate family, and the full display name for everyone else. */
export function visiblePersonName(person: NamedPerson, fallback = "Family member"): string {
  return (
    person.householdName?.trim() ||
    person.displayName ||
    fullNameWithSuffix(person) ||
    fallback
  );
}
