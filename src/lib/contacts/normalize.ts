import {
  ADDRESS_CITY_MAX,
  ADDRESS_COUNTRY_MAX,
  ADDRESS_LABEL_MAX,
  ADDRESS_LINE_MAX,
  ADDRESS_MAX_PER_PERSON,
  ADDRESS_POSTAL_MAX,
  ADDRESS_REGION_MAX,
} from "@/lib/addresses";
import { CONTACT_NOTES_MAX, CONTACT_RELATIONSHIP_MAX } from "@/lib/emergency-contacts";
import {
  CONTACT_NAME_MAX,
  CONTACT_PHONE_MAX,
  type ContactAddress,
  type ContactDetails,
  type DirectoryGroup,
  type DraftContact,
  type MatchReason,
  type RawContact,
} from "@/lib/contacts/types";
import { householdName } from "@/lib/person-name";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function text(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
}

export const line = (value: unknown) => text(value).replace(/\s+/g, " ");

export function contactName(contact: Pick<ContactDetails, "givenName" | "middleName" | "familyName" | "preferredName">) {
  return [contact.givenName, contact.middleName, contact.familyName].filter(Boolean).join(" ") || contact.preferredName;
}

export function emptyContact(): ContactDetails {
  return {
    givenName: "",
    middleName: "",
    familyName: "",
    preferredName: "",
    suffix: "",
    maidenName: "",
    email: "",
    altEmail: "",
    phone: "",
    birthDate: "",
    sex: "",
    deceased: false,
    notes: "",
    relationship: "",
    relatedTo: "",
    relatedThrough: "",
    addresses: [],
  };
}

/** Splits labels such as "Jason's Niece through Sister" into the related person, kinship, and connecting relative. */
export function splitRelationship(value: string): { relatedTo: string; relationship: string; relatedThrough: string } {
  const raw = line(value);
  const through = /^(.*?)\s+through\s+(.+)$/i.exec(raw);
  const body = through ? through[1].trim() : raw;
  const relatedThrough = through ? through[2].trim() : "";
  const possessive = /^(.+?)['’]s\s+(.+)$/.exec(body);
  if (possessive) return { relatedTo: possessive[1].trim(), relationship: possessive[2].trim(), relatedThrough };
  return { relatedTo: "", relationship: body, relatedThrough };
}

type RelatedMember = {
  personId: string;
  person: {
    givenName?: string | null;
    middleName?: string | null;
    familyName?: string | null;
    preferredName?: string | null;
    displayName?: string | null;
    householdName?: string | null;
    familyTitle?: string | null;
  };
};

/** Turns a related-to name or person id into a household member id, or the fallback when it is missing or ambiguous. */
export function resolveRelatedTo(value: string, members: RelatedMember[], fallback: string): string {
  const raw = line(value);
  if (!raw) return fallback;
  if (members.some((member) => member.personId === raw)) return raw;
  const folded = raw.toLowerCase();
  const hits = members.filter((member) => {
    const names = [
      householdName(member.person),
      member.person.givenName,
      member.person.preferredName,
      member.person.displayName,
      [member.person.givenName, member.person.familyName].filter(Boolean).join(" "),
    ];
    return names.some((name) => name && name.toLowerCase() === folded);
  });
  return hits.length === 1 ? hits[0].personId : fallback;
}

export function splitName(full: string): { givenName: string; middleName: string; familyName: string } {
  const value = line(full).replace(/^(mr|mrs|ms|miss|dr|mx)\.?\s+/i, "");
  const comma = /^([^,]+),\s*([^,]+)$/.exec(value);
  if (comma) {
    const [givenName = "", ...middle] = comma[2].trim().split(" ");
    return { givenName, middleName: middle.join(" "), familyName: comma[1].trim() };
  }
  const parts = value.split(" ").filter(Boolean);
  if (parts.length <= 1) return { givenName: parts[0] ?? "", middleName: "", familyName: "" };
  return { givenName: parts[0], middleName: parts.slice(1, -1).join(" "), familyName: parts[parts.length - 1] };
}

export function cleanEmail(value: unknown): string {
  const email = line(value).replace(/^mailto:/i, "").replace(/^.*<([^>]+)>.*$/, "$1").trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) ? email : "";
}

export function cleanPhone(value: unknown): string {
  const phone = line(value).replace(/^tel:/i, "");
  return phone.replace(/\D/g, "").length >= 5 ? phone : "";
}

export function phoneKey(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 7) return "";
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function isoDate(year: number, month: number, day: number): string {
  if (year < 1000 || year > new Date().getFullYear() || month < 1 || month > 12 || day < 1) return "";
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Returns YYYY-MM-DD for a complete date, or "" when the date is partial or unclear. */
export function parseBirthDate(value: unknown): string {
  const raw = line(value);
  if (!raw) return "";
  let m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?:[T\s].*)?$/.exec(raw);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
  if (m) return +m[1] > 12 ? isoDate(+m[3], +m[2], +m[1]) : isoDate(+m[3], +m[1], +m[2]);
  m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i.exec(raw);
  if (m) return isoDate(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(raw);
  if (m) return isoDate(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  return "";
}

export function parseSex(value: unknown): ContactDetails["sex"] {
  const sex = line(value).toLowerCase();
  if (sex === "m" || sex === "male" || sex === "man") return "Male";
  if (sex === "f" || sex === "female" || sex === "woman") return "Female";
  return "";
}

export function addressLabel(value: unknown): string {
  const label = line(value).replace(/^[*_]+|[*_]+$/g, "").trim();
  const lower = label.toLowerCase();
  if (!label || lower === "home" || lower === "dom" || lower === "postal") return "Home";
  if (lower === "work" || lower === "business" || lower === "office") return "Work";
  if (lower === "school") return "School";
  if (lower === "mailing") return "Mailing";
  if (lower === "other") return "Other";
  return label.slice(0, ADDRESS_LABEL_MAX);
}

export function cleanAddress(input: Partial<ContactAddress>): ContactAddress {
  const street = text(input.line1).split(/\r?\n/).map(line).filter(Boolean);
  const extra = [street.slice(1).join(", "), line(input.line2)].filter(Boolean).join(", ");
  return {
    label: addressLabel(input.label),
    line1: (street[0] ?? "").slice(0, ADDRESS_LINE_MAX),
    line2: extra.slice(0, ADDRESS_LINE_MAX),
    city: line(input.city).slice(0, ADDRESS_CITY_MAX),
    region: line(input.region).slice(0, ADDRESS_REGION_MAX),
    postalCode: line(input.postalCode).slice(0, ADDRESS_POSTAL_MAX),
    country: line(input.country).slice(0, ADDRESS_COUNTRY_MAX),
  };
}

export function hasAddress(address: ContactAddress) {
  return Boolean(address.line1 || address.line2 || address.city || address.region || address.postalCode || address.country);
}

export function missingAddressFields(address: ContactAddress): string[] {
  const required: Array<[keyof ContactAddress, string]> = [
    ["line1", "street"],
    ["city", "city"],
    ["region", "state or province"],
    ["postalCode", "postal code"],
    ["country", "country"],
  ];
  return required.filter(([key]) => !address[key]).map(([, label]) => label);
}

export function addressKey(address: Omit<ContactAddress, "label">) {
  return [address.line1, address.line2, address.city, address.region, address.postalCode, address.country]
    .map((part) => part.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim())
    .join("|");
}

const list = (value: unknown): string[] => (Array.isArray(value) ? value.slice(0, 50).map(line).filter(Boolean) : []);

/** Fits a source's loose contact to the fields this app stores, recording what was left out. */
export function normalizeContact(raw: RawContact, key: string): DraftContact {
  const dropped: string[] = [];
  const clip = (value: string, max: number, label: string) => {
    if (value.length <= max) return value;
    dropped.push(`${label} was shortened to ${max} characters`);
    return value.slice(0, max).trim();
  };

  let givenName = line(raw.givenName);
  let middleName = line(raw.middleName);
  let familyName = line(raw.familyName);
  const preferredName = line(raw.preferredName);
  if (!givenName && !familyName) {
    ({ givenName, middleName, familyName } = splitName(line(raw.fullName)));
  } else if (!givenName) {
    const split = splitName(line(raw.fullName));
    if (split.givenName && split.givenName !== familyName) givenName = split.givenName;
  }

  const emails: string[] = [];
  for (const value of list(raw.emails)) {
    const email = cleanEmail(value);
    if (!email) dropped.push(`Invalid email ${value.slice(0, 80)}`);
    else if (!emails.includes(email)) emails.push(email);
  }
  for (const extra of emails.slice(2)) dropped.push(`Extra email ${extra}`);

  const phones: string[] = [];
  const seenPhones = new Set<string>();
  for (const value of list(raw.phones)) {
    const phone = cleanPhone(value);
    if (!phone || phone.length > CONTACT_PHONE_MAX) {
      dropped.push(`Invalid phone ${value.slice(0, 60)}`);
      continue;
    }
    const id = phoneKey(phone) || phone;
    if (seenPhones.has(id)) continue;
    seenPhones.add(id);
    phones.push(phone);
  }
  for (const extra of phones.slice(1)) dropped.push(`Extra phone ${extra}`);

  const rawBirth = line(raw.birthDate);
  const birthDate = parseBirthDate(rawBirth);
  if (rawBirth && !birthDate && !/^0\/0\/00$/.test(rawBirth)) dropped.push(`Incomplete birth date ${rawBirth.slice(0, 40)}`);

  const rawSex = line(raw.sex);
  const sex = parseSex(rawSex);
  if (rawSex && !sex && !/^(u|unknown|unspecified)$/i.test(rawSex)) dropped.push(`Gender ${rawSex.slice(0, 40)}`);

  const split = splitRelationship(line(raw.relationship));
  const relatedTo = line(raw.relatedTo) || split.relatedTo;
  const relationship = split.relatedTo ? split.relationship : line(raw.relationship) || split.relationship;
  const relatedThrough = line(raw.relatedThrough) || split.relatedThrough;

  const addresses: ContactAddress[] = [];
  const seen = new Set<string>();
  for (const input of Array.isArray(raw.addresses) ? raw.addresses.slice(0, 30) : []) {
    if (!input || typeof input !== "object") continue;
    const address = cleanAddress(input);
    const id = addressKey(address);
    if (!hasAddress(address) || seen.has(id)) continue;
    seen.add(id);
    if (addresses.length >= ADDRESS_MAX_PER_PERSON) {
      dropped.push(`Extra address ${address.line1 || address.city}`);
      continue;
    }
    addresses.push(address);
  }

  return {
    key,
    givenName: clip(givenName, CONTACT_NAME_MAX, "First name"),
    middleName: clip(middleName, CONTACT_NAME_MAX, "Middle name"),
    familyName: clip(familyName, CONTACT_NAME_MAX, "Last name"),
    preferredName: preferredName === givenName ? "" : clip(preferredName, CONTACT_NAME_MAX, "Preferred name"),
    suffix: clip(line(raw.suffix), CONTACT_NAME_MAX, "Suffix"),
    maidenName: clip(line(raw.maidenName), CONTACT_NAME_MAX, "Maiden name"),
    email: emails[0] ?? "",
    altEmail: emails[1] ?? "",
    phone: phones[0] ?? "",
    birthDate,
    sex,
    deceased: raw.deceased === true,
    notes: clip(text(raw.notes), CONTACT_NOTES_MAX, "Notes"),
    relationship: clip(relationship, CONTACT_RELATIONSHIP_MAX, "Relationship"),
    relatedTo: clip(relatedTo, CONTACT_NAME_MAX, "Related to"),
    relatedThrough: clip(relatedThrough, CONTACT_RELATIONSHIP_MAX, "Related through"),
    addresses,
    groups: [...new Set(list(raw.groups).map((group) => group.slice(0, 60)))].slice(0, 10),
    dropped: dropped.slice(0, 12),
  };
}

export function isUsableContact(contact: ContactDetails) {
  return Boolean(contact.givenName || contact.familyName || contact.preferredName);
}

/** Applies an editor's changes. Returns an error message when a value is invalid. */
export function applyEdits(base: ContactDetails, edits: Partial<ContactDetails> | undefined): ContactDetails | string {
  const input = edits && typeof edits === "object" ? edits : {};
  const current = { ...emptyContact(), ...base };
  const pick = (key: Exclude<keyof ContactDetails, "addresses" | "deceased">) =>
    input[key] === undefined ? current[key] : key === "notes" ? text(input[key]) : line(input[key]);
  const next: ContactDetails = {
    givenName: pick("givenName"),
    middleName: pick("middleName"),
    familyName: pick("familyName"),
    preferredName: pick("preferredName"),
    suffix: pick("suffix"),
    maidenName: pick("maidenName"),
    email: pick("email"),
    altEmail: pick("altEmail"),
    phone: pick("phone"),
    birthDate: pick("birthDate"),
    sex: pick("sex") as ContactDetails["sex"],
    deceased: typeof input.deceased === "boolean" ? input.deceased : current.deceased,
    notes: pick("notes"),
    relationship: pick("relationship"),
    relatedTo: pick("relatedTo"),
    relatedThrough: pick("relatedThrough"),
    addresses: (Array.isArray(input.addresses) ? input.addresses : current.addresses)
      .filter((address) => address && typeof address === "object")
      .map(cleanAddress)
      .filter(hasAddress),
  };
  const split = splitRelationship(next.relationship);
  if (split.relatedTo) {
    if (!next.relatedTo) next.relatedTo = split.relatedTo;
    next.relationship = split.relationship;
    if (!next.relatedThrough && split.relatedThrough) next.relatedThrough = split.relatedThrough;
  }
  if (!next.givenName) return "First name is required";
  if ([next.givenName, next.middleName, next.familyName, next.preferredName, next.suffix, next.maidenName, next.relatedTo].some((v) => v.length > CONTACT_NAME_MAX)) {
    return `Names must be ${CONTACT_NAME_MAX} characters or fewer`;
  }
  for (const key of ["email", "altEmail"] as const) {
    if (!next[key]) continue;
    next[key] = cleanEmail(next[key]);
    if (!next[key]) return "Email is invalid";
  }
  if (!next.email && next.altEmail) [next.email, next.altEmail] = [next.altEmail, ""];
  if (next.altEmail === next.email) next.altEmail = "";
  if (next.phone.length > CONTACT_PHONE_MAX) return `Phone must be ${CONTACT_PHONE_MAX} characters or fewer`;
  if (next.birthDate) {
    next.birthDate = parseBirthDate(next.birthDate);
    if (!next.birthDate) return "Birth date must be a full date";
  }
  if (next.sex) {
    next.sex = parseSex(next.sex);
    if (!next.sex) return "Gender must be Male or Female";
  }
  if (next.notes.length > CONTACT_NOTES_MAX) return `Notes must be ${CONTACT_NOTES_MAX} characters or fewer`;
  if (next.relationship.length > CONTACT_RELATIONSHIP_MAX) {
    return `Relationship must be ${CONTACT_RELATIONSHIP_MAX} characters or fewer`;
  }
  if (next.relatedThrough.length > CONTACT_RELATIONSHIP_MAX) {
    return `Related through must be ${CONTACT_RELATIONSHIP_MAX} characters or fewer`;
  }
  if (next.addresses.length > ADDRESS_MAX_PER_PERSON) return `A person can have at most ${ADDRESS_MAX_PER_PERSON} addresses`;
  for (const address of next.addresses) {
    const missing = missingAddressFields(address);
    if (missing.length) return `Address is missing ${missing.join(", ")}. Complete it or skip it.`;
  }
  return next;
}

type Matchable = { givenName: string; familyName: string; email: string; altEmail: string; phone: string; birthDate: string };

const nameKey = (c: Matchable) => {
  const given = c.givenName.toLowerCase().trim();
  const family = c.familyName.toLowerCase().trim();
  return given && c.birthDate ? `${given}|${family}|${c.birthDate}` : "";
};
const emailsOf = (c: Matchable) => [c.email, c.altEmail].map((e) => e.toLowerCase()).filter(Boolean);

export function createMatcher<T extends Matchable>(people: T[]) {
  const byEmail = new Map<string, T>();
  const byPhone = new Map<string, T>();
  const byName = new Map<string, T>();
  for (const person of people) {
    for (const email of emailsOf(person)) if (!byEmail.has(email)) byEmail.set(email, person);
    const phone = phoneKey(person.phone);
    if (phone && !byPhone.has(phone)) byPhone.set(phone, person);
    const name = nameKey(person);
    if (name && !byName.has(name)) byName.set(name, person);
  }
  return (contact: Matchable): { person: T; reason: MatchReason } | null => {
    for (const email of emailsOf(contact)) {
      const person = byEmail.get(email);
      if (person) return { person, reason: "email" };
    }
    const named = byName.get(nameKey(contact));
    if (named) return { person: named, reason: "name-birthdate" };
    const phoned = byPhone.get(phoneKey(contact.phone));
    return phoned ? { person: phoned, reason: "phone" } : null;
  };
}

export function directoryGroupFor(relationship: string): DirectoryGroup {
  const r = relationship.toLowerCase().replace(/[^a-z]/g, "");
  if (/inlaw$/.test(r)) return "in_laws";
  if (/^(step)?(mom|mother|dad|father|parent|mama|papa)$/.test(r)) return "parents";
  if (/^(step)?(son|daughter|child)$/.test(r)) return "children";
  if (/^(half|step)?(brother|sister|sibling)$/.test(r)) return "siblings";
  if (/^(grandma|grandpa|grandmother|grandfather|grandparent|granny|nana)$/.test(r)) return "grandparents";
  if (/^(grandson|granddaughter|grandchild)$/.test(r)) return "grandchildren";
  return "other";
}
