import { contactName, phoneKey } from "@/lib/contacts/normalize";
import type { DraftContact, MatchReason, RepeatMatch } from "@/lib/contacts/types";

export const MATCH_REASONS: Record<MatchReason, string> = {
  email: "same email",
  "name-birthdate": "same name and birthday",
  phone: "same phone",
  name: "same name",
};
const RANK: MatchReason[] = ["email", "name-birthdate", "phone", "name"];
const MAX_MATCHES = 5;

export type DuplicateCandidate = {
  givenName: string;
  middleName?: string;
  familyName: string;
  preferredName?: string;
  maidenName?: string;
  email: string;
  altEmail: string;
  phone: string;
  birthDate: string;
};

const fold = (value = "") =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

const emailsOf = (c: DuplicateCandidate) => [...new Set([c.email, c.altEmail].map((e) => e.trim().toLowerCase()).filter(Boolean))];

function nameKeys(c: DuplicateCandidate) {
  const firsts = [fold(c.givenName), fold(c.preferredName)].filter(Boolean);
  const lasts = [fold(c.familyName), fold(c.maidenName)].filter(Boolean);
  if (!lasts.length) return c.birthDate && fold(c.givenName) ? [`${fold(c.givenName)}|`] : [];
  return [...new Set(firsts.flatMap((first) => lasts.map((last) => `${first}|${last}`)))];
}

/** "A" agrees with "Ann", but "Ann" does not agree with "Beth". */
function middlesConflict(a = "", b = "") {
  const [x, y] = [fold(a), fold(b)];
  if (!x || !y) return false;
  return x.length === 1 || y.length === 1 ? x[0] !== y[0] : x !== y;
}

function nameReason(a: DuplicateCandidate, b: DuplicateCandidate, allowNameOnly: boolean): MatchReason | null {
  if (a.birthDate && b.birthDate) return a.birthDate === b.birthDate ? "name-birthdate" : null;
  return allowNameOnly && !middlesConflict(a.middleName, b.middleName) ? "name" : null;
}

/** Indexes people and finds possible duplicates, strongest match first. */
export function createDuplicateFinder<T extends DuplicateCandidate>(people: T[] = [], { allowNameOnly = true } = {}) {
  const index = new Map<string, T[]>();
  const keysOf = (c: DuplicateCandidate) => {
    const phone = phoneKey(c.phone);
    return [...emailsOf(c).map((e) => `e:${e}`), ...(phone ? [`p:${phone}`] : []), ...nameKeys(c).map((n) => `n:${n}`)];
  };
  const add = (person: T) => {
    for (const key of keysOf(person)) {
      const list = index.get(key);
      if (list) list.push(person);
      else index.set(key, [person]);
    }
  };
  people.forEach(add);

  const find = (contact: DuplicateCandidate): Array<{ person: T; reason: MatchReason }> => {
    const found = new Map<T, MatchReason>();
    for (const key of keysOf(contact)) {
      for (const person of index.get(key) ?? []) {
        const reason = key[0] === "e" ? "email" : key[0] === "p" ? "phone" : nameReason(contact, person, allowNameOnly);
        const before = found.get(person);
        if (reason && (!before || RANK.indexOf(reason) < RANK.indexOf(before))) found.set(person, reason);
      }
    }
    return [...found]
      .map(([person, reason]) => ({ person, reason }))
      .sort((a, b) => RANK.indexOf(a.reason) - RANK.indexOf(b.reason))
      .slice(0, MAX_MATCHES);
  };
  return { add, find };
}

/**
 * Finds entries that repeat an earlier entry in the same import.
 * Family trees reuse names across generations, so they need a stronger match.
 */
export function findRepeats(contacts: DraftContact[], isTree: boolean) {
  const finder = createDuplicateFinder<DraftContact>([], { allowNameOnly: !isTree });
  const repeats = new Map<string, RepeatMatch>();
  for (const contact of contacts) {
    const [best] = finder.find(contact);
    if (best) repeats.set(contact.key, { key: best.person.key, name: contactName(best.person), reason: best.reason });
    else finder.add(contact);
  }
  return repeats;
}
