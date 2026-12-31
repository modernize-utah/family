import { ADDRESS_MAX_PER_PERSON } from "@/lib/addresses";
import { addressKey, applyEdits, cleanAddress, cleanEmail, emptyContact, line, phoneKey, text } from "@/lib/contacts/normalize";
import type { ContactAddress, ContactDetails } from "@/lib/contacts/types";
import { CONTACT_NOTES_MAX } from "@/lib/emergency-contacts";

export const MERGE_FIELDS = ["givenName", "middleName", "familyName", "preferredName", "suffix", "maidenName", "email", "altEmail", "phone", "birthDate", "sex", "relatedTo", "relationship", "relatedThrough", "notes"] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];
export type MergeChanges = Partial<ContactDetails>;

export const MERGE_LABELS: Record<MergeField | "deceased", string> = {
  givenName: "First name",
  middleName: "Middle name",
  familyName: "Last name",
  preferredName: "Preferred name",
  suffix: "Suffix",
  maidenName: "Maiden name",
  email: "Email",
  altEmail: "Alternate email",
  phone: "Phone",
  birthDate: "Birth date",
  sex: "Gender",
  relatedTo: "Related to",
  relationship: "Relationship",
  relatedThrough: "Related through",
  notes: "Notes",
  deceased: "Deceased",
};

/** `lockEmail` keeps a household member's sign-in email. `directory` adds notes, relationship, and deceased. */
export type MergeRules = { lockEmail: boolean; directory: boolean };

const DIRECTORY_FIELDS = new Set<MergeField>(["notes", "relatedTo", "relationship", "relatedThrough"]);
export const fieldsFor = (rules: MergeRules) => MERGE_FIELDS.filter((f) => rules.directory || !DIRECTORY_FIELDS.has(f));

export function sameValue(field: MergeField, a: string, b: string) {
  if (field === "phone") return (phoneKey(a) || a.trim()) === (phoneKey(b) || b.trim());
  if (field === "email" || field === "altEmail") return a.trim().toLowerCase() === b.trim().toLowerCase();
  return a.trim() === b.trim();
}

export function combinedNotes(existing: string, incoming: string) {
  if (!existing || !incoming || existing.includes(incoming)) return existing || incoming;
  return `${existing}\n\n${incoming}`;
}

/** The imported value offered for each field. New emails fill whichever email slot is free. */
export function offeredValues(existing: ContactDetails, incoming: ContactDetails, rules: MergeRules): Record<MergeField, string> {
  const offered = Object.fromEntries(MERGE_FIELDS.map((f) => [f, incoming[f]])) as Record<MergeField, string>;
  const have = [existing.email, existing.altEmail].map((e) => e.toLowerCase()).filter(Boolean);
  const fresh = [...new Set([incoming.email, incoming.altEmail].map((e) => e.trim().toLowerCase()))].filter((e) => e && !have.includes(e));
  if (rules.lockEmail) {
    offered.email = "";
    offered.altEmail = fresh[0] ?? "";
  } else {
    offered.email = fresh[0] ?? "";
    offered.altEmail = fresh[1] ?? (existing.email && !existing.altEmail ? (fresh[0] ?? "") : "");
  }
  return offered;
}

export function newAddresses(existing: ContactAddress[], incoming: ContactAddress[]) {
  const seen = new Set(existing.map(addressKey));
  return incoming.filter((a) => {
    const key = addressKey(a);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Keeps what is already there, fills gaps, and adds new emails, notes, and addresses. */
export function defaultMerge(existing: ContactDetails, incoming: ContactDetails, rules: MergeRules): MergeChanges {
  const offered = offeredValues(existing, incoming, rules);
  const changes: Record<string, unknown> = {};
  for (const f of fieldsFor(rules)) {
    if (offered[f] && !existing[f]) changes[f] = offered[f];
  }
  if (changes.email && changes.email === changes.altEmail) delete changes.altEmail;
  if (rules.directory) {
    const both = combinedNotes(existing.notes, incoming.notes);
    if (existing.notes && both !== existing.notes && both.length <= CONTACT_NOTES_MAX) changes.notes = both;
    if (incoming.deceased && !existing.deceased) changes.deceased = true;
  }
  const room = Math.max(0, ADDRESS_MAX_PER_PERSON - existing.addresses.length);
  changes.addresses = newAddresses(existing.addresses, incoming.addresses).slice(0, room);
  return changes as MergeChanges;
}

/** Drops choices that would leave a field as it is. */
export function effectiveChanges(existing: ContactDetails, changes: MergeChanges, rules: MergeRules): MergeChanges {
  const out: Record<string, unknown> = {};
  for (const f of fieldsFor(rules)) {
    const value = changes[f];
    if (value === undefined || (f === "email" && rules.lockEmail)) continue;
    if (!sameValue(f, value, existing[f])) out[f] = value;
  }
  if (rules.directory && typeof changes.deceased === "boolean" && changes.deceased !== existing.deceased) out.deceased = changes.deceased;
  const addresses = newAddresses(existing.addresses, changes.addresses ?? []);
  if (addresses.length) out.addresses = addresses;
  return out as MergeChanges;
}

export function applyMerge(existing: ContactDetails, changes: MergeChanges): ContactDetails {
  return { ...existing, ...changes, addresses: [...existing.addresses, ...newAddresses(existing.addresses, changes.addresses ?? [])] };
}

/**
 * Validates only the fields being changed, so older values already saved never block a merge.
 * Returns the cleaned changes, or an error message.
 */
export function validateMerge(existing: ContactDetails, input: MergeChanges | undefined, rules: MergeRules): MergeChanges | string {
  const raw: MergeChanges = input && typeof input === "object" ? input : {};
  const given = fieldsFor(rules).filter((f) => raw[f] !== undefined);
  const values = Object.fromEntries(given.map((f) => [f, f === "notes" ? text(raw[f]) : line(raw[f])])) as Record<MergeField, string>;
  const changes = effectiveChanges(
    existing,
    { ...values, deceased: raw.deceased, addresses: Array.isArray(raw.addresses) ? raw.addresses.filter((a) => a && typeof a === "object").map(cleanAddress) : [] } as MergeChanges,
    { ...rules, lockEmail: false },
  );
  if (rules.lockEmail && changes.email !== undefined) return "A household member's email is changed from their profile";

  const { email, altEmail, ...rest } = changes;
  const checked = applyEdits({ ...emptyContact(), givenName: "-" }, rest);
  if (typeof checked === "string") return checked;
  const clean: Record<string, unknown> = {};
  for (const f of Object.keys(rest) as Array<keyof typeof rest>) clean[f] = checked[f];

  for (const [f, value] of [["email", email], ["altEmail", altEmail]] as const) {
    if (value === undefined) continue;
    const cleaned = cleanEmail(value);
    if (value && !cleaned) return "Email is invalid";
    clean[f] = cleaned;
  }
  const finalEmail = (clean.email as string | undefined) ?? existing.email;
  const finalAlt = (clean.altEmail as string | undefined) ?? existing.altEmail;
  if (finalEmail && finalEmail === finalAlt) return "Alternate email must be different from the email";
  if (existing.addresses.length + checked.addresses.length > ADDRESS_MAX_PER_PERSON && checked.addresses.length) {
    return `A person can have at most ${ADDRESS_MAX_PER_PERSON} addresses`;
  }
  return clean as MergeChanges;
}
