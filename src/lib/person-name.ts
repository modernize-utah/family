import { personFullName } from "@/lib/slug";

type NamedPerson = {
  familyTitle?: string | null;
  preferredName?: string | null;
  givenName?: string | null;
  middleName?: string | null;
  familyName?: string | null;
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

/** The household name for immediate family, and the full display name for everyone else. */
export function visiblePersonName(person: NamedPerson, fallback = "Family member"): string {
  return (
    person.householdName?.trim() ||
    person.displayName ||
    personFullName({
      givenName: person.givenName ?? "",
      middleName: person.middleName ?? "",
      familyName: person.familyName ?? "",
    }) ||
    fallback
  );
}
