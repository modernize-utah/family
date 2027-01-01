import { parseBirthDate } from "@/lib/contacts/normalize";
import { linkKey, treeIndex } from "@/lib/contacts/tree";
import type { ExportPerson, RawContact, TreeLink } from "@/lib/contacts/types";

type Node = { level: number; id: string; tag: string; value: string; children: Node[] };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function looksLikeGedcom(input: string) {
  return /^\uFEFF?\s*0\s+HEAD\b/.test(input.slice(0, 200));
}

function readRecords(input: string): Node[] {
  const records: Node[] = [];
  const stack: Node[] = [];
  let last: Node | null = null;
  for (const row of input.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const m = /^\s*(\d{1,2})\s+(?:(@[^@\s]+@)\s+)?(\S+)(?: (.*))?$/.exec(row);
    if (!m) continue;
    const level = Number(m[1]);
    const tag = m[3].toUpperCase();
    const value = (m[4] ?? "").replace(/^@@/, "@");
    if ((tag === "CONC" || tag === "CONT") && last) {
      if (last.value.length < 4000) last.value += (tag === "CONT" ? "\n" : "") + value;
      continue;
    }
    const node: Node = { level, id: m[2] ?? "", tag, value, children: [] };
    last = node;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    if (level === 0) records.push(node);
    else stack[stack.length - 1]?.children.push(node);
    stack.push(node);
  }
  return records;
}

const child = (node: Node | undefined, tag: string) => node?.children.find((c) => c.tag === tag);
const all = (node: Node | undefined, tag: string) => node?.children.filter((c) => c.tag === tag) ?? [];
const val = (node: Node | undefined, tag: string) => child(node, tag)?.value.trim() ?? "";

export function parseGedcom(input: string, now = new Date()): { contacts: RawContact[]; links: TreeLink[] } {
  const records = readRecords(input);
  const sharedNotes = new Map<string, string>();
  for (const r of records) if ((r.tag === "NOTE" || r.tag === "SNOTE") && r.id) sharedNotes.set(r.id, r.value);
  const contacts: RawContact[] = [];
  const ids = new Set<string>();
  for (const r of records) {
    if (r.tag !== "INDI" || !r.id || ids.has(r.id)) continue;
    ids.add(r.id);
    const name = child(r, "NAME");
    const parsed = /^([^/]*)(?:\/([^/]*)\/?)?/.exec(name?.value.trim() ?? "");
    const given = (val(name, "GIVN") || parsed?.[1] || "").trim().split(/\s+/).filter(Boolean);
    const birth = child(r, "BIRT") ?? child(r, "CHR") ?? child(r, "BAPM");
    const rawBirth = val(birth, "DATE");
    const birthDate = /^@|^[A-Z]{3,} /.test(rawBirth) && !/^@#DGREGORIAN@/.test(rawBirth) ? "" : parseBirthDate(rawBirth.replace(/^@#DGREGORIAN@\s*/, ""));
    const death = child(r, "DEAT") ?? child(r, "BURI") ?? child(r, "CREM");
    const year = Number(/\b(\d{4})\b/.exec(rawBirth)?.[1] ?? 0);
    const notes: string[] = [];
    if (rawBirth && !birthDate) notes.push(`Born: ${rawBirth}`);
    if (val(birth, "PLAC")) notes.push(`Birthplace: ${val(birth, "PLAC")}`);
    if (val(death, "DATE") || val(death, "PLAC")) notes.push(`Died: ${[val(death, "DATE"), val(death, "PLAC")].filter(Boolean).join(", ")}`);
    for (const n of [...all(r, "NOTE"), ...all(r, "SNOTE")]) {
      const note = (sharedNotes.get(n.value.trim()) ?? n.value).trim();
      if (note) notes.push(note);
    }
    const holders = [r, ...all(r, "RESI")];
    contacts.push({
      ref: r.id,
      givenName: given[0] ?? "",
      middleName: given.slice(1).join(" "),
      familyName: val(name, "SURN") || (parsed?.[2] ?? "").trim(),
      preferredName: val(name, "NICK") || val(name, "_AKA"),
      suffix: val(name, "NSFX"),
      maidenName: val(name, "_MARNM") || val(r, "_MARNM"),
      sex: val(r, "SEX"),
      birthDate,
      // People born more than 120 years ago are treated as deceased.
      deceased: Boolean(death) || (year > 0 && now.getFullYear() - year > 120),
      notes: notes.join("\n"),
      emails: holders.flatMap((h) => [...all(h, "EMAIL"), ...all(h, "EMAI"), ...all(h, "_EMAIL")].map((n) => n.value)),
      phones: holders.flatMap((h) => all(h, "PHON").map((n) => n.value)),
      addresses: holders.flatMap((h) =>
        all(h, "ADDR").map((a) => ({
          line1: val(a, "ADR1") || a.value.split("\n")[0],
          line2: val(a, "ADR2"),
          city: val(a, "CITY"),
          region: val(a, "STAE"),
          postalCode: val(a, "POST"),
          country: val(a, "CTRY"),
        })),
      ),
    });
  }
  const links = new Map<string, TreeLink>();
  const add = (link: TreeLink) => {
    if (link.from !== link.to && ids.has(link.from) && ids.has(link.to)) links.set(linkKey(link), link);
  };
  for (const r of records) {
    if (r.tag !== "FAM") continue;
    const couple = [val(r, "HUSB"), val(r, "WIFE")].filter((id) => ids.has(id));
    if (couple.length === 2) add({ from: couple[0], to: couple[1], type: "couple" });
    for (const c of all(r, "CHIL")) for (const parent of couple) add({ from: parent, to: c.value.trim(), type: "parent_child" });
  }
  return { contacts, links: [...links.values()] };
}

const clean = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/^@/, "@@").trim();

function gedDate(iso: string) {
  if (/^\d{4}$/.test(iso)) return iso;
  if (/^\d{4}-\d{2}$/.test(iso)) {
    const [y, m] = iso.split("-").map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  }
  if (/^--\d{2}-\d{2}$/.test(iso)) {
    const [, m, d] = iso.split("-");
    return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
  }
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function multiline(level: number, tag: string, value: string) {
  const out: string[] = [];
  value.split(/\r?\n/).forEach((row, i) => {
    let rest = row;
    let first = true;
    do {
      let cut = Math.min(200, rest.length);
      while (cut < rest.length && cut > 1 && (rest[cut] === " " || rest[cut - 1] === " ")) cut--;
      out.push(`${first && i === 0 ? `${level} ${tag}` : `${level + 1} ${first ? "CONT" : "CONC"}`} ${clean(rest.slice(0, cut))}`);
      rest = rest.slice(cut);
      first = false;
    } while (rest);
  });
  return out;
}

export function buildGedcom(people: ExportPerson[], links: TreeLink[], now = new Date()): string {
  const ids = new Map(people.map((p, i) => [p.id, `@I${i + 1}@`]));
  const byId = new Map(people.map((p) => [p.id, p]));
  const usable = links.filter((l) => ids.has(l.from) && ids.has(l.to));
  const index = treeIndex(usable);

  const families = new Map<string, { id: string; parents: string[]; children: string[] }>();
  const family = (parents: string[]) => {
    const key = [...parents].sort().join("|");
    let found = families.get(key);
    if (!found) {
      found = { id: `@F${families.size + 1}@`, parents, children: [] };
      families.set(key, found);
    }
    return found;
  };
  for (const l of usable) if (l.type === "couple") family([l.from, l.to]);
  for (const p of people) {
    const parents = index.parents(p.id);
    // GEDCOM 5.5.1 allows two parents per family.
    for (let i = 0; i < parents.length; i += 2) family(parents.slice(i, i + 2)).children.push(p.id);
  }
  const fams = new Map<string, string[]>();
  const famc = new Map<string, string[]>();
  const note = (map: Map<string, string[]>, person: string, id: string) => map.set(person, [...(map.get(person) ?? []), id]);
  for (const f of families.values()) {
    f.parents.forEach((p) => note(fams, p, f.id));
    f.children.forEach((c) => note(famc, c, f.id));
  }

  const out = ["0 HEAD", "1 SOUR FAMILY", "2 NAME Family", `1 DATE ${gedDate(now.toISOString().slice(0, 10))}`, "1 SUBM @U1@", "1 GEDC", "2 VERS 5.5.1", "2 FORM LINEAGE-LINKED", "1 CHAR UTF-8", "0 @U1@ SUBM", "1 NAME Family"];
  for (const p of people) {
    const given = clean([p.givenName, p.middleName].filter(Boolean).join(" ") || (p.familyName ? "" : p.preferredName || p.displayName)).replace(/\//g, "");
    const surname = clean(p.familyName).replace(/\//g, "");
    out.push(`0 ${ids.get(p.id)} INDI`, `1 NAME ${[given, `/${surname}/`].filter(Boolean).join(" ")}`);
    if (given) out.push(`2 GIVN ${given}`);
    if (surname) out.push(`2 SURN ${surname}`);
    if (p.preferredName) out.push(`2 NICK ${clean(p.preferredName)}`);
    if (p.suffix) out.push(`2 NSFX ${clean(p.suffix)}`);
    if (p.maidenName) out.push(`2 _MARNM ${clean(p.maidenName)}`);
    out.push(`1 SEX ${p.sex === "Male" ? "M" : p.sex === "Female" ? "F" : "U"}`);
    if (p.birthDate) out.push("1 BIRT", `2 DATE ${gedDate(p.birthDate)}`);
    if (p.deceased) out.push("1 DEAT Y");
    const contact = [p.phone && `2 PHON ${clean(p.phone)}`, p.email && `2 EMAIL ${clean(p.email)}`, p.altEmail && `2 EMAIL ${clean(p.altEmail)}`].filter(Boolean) as string[];
    p.addresses.forEach((a, i) => {
      out.push("1 RESI", `2 ADDR ${clean(a.line1)}`, `3 ADR1 ${clean(a.line1)}`);
      if (a.line2) out.push(`3 ADR2 ${clean(a.line2)}`);
      out.push(`3 CITY ${clean(a.city)}`, `3 STAE ${clean(a.region)}`, `3 POST ${clean(a.postalCode)}`, `3 CTRY ${clean(a.country)}`);
      if (i === 0) out.push(...contact);
    });
    if (!p.addresses.length && contact.length) out.push("1 RESI", ...contact);
    if (p.notes) out.push(...multiline(1, "NOTE", p.notes));
    for (const f of famc.get(p.id) ?? []) out.push(`1 FAMC ${f}`);
    for (const f of fams.get(p.id) ?? []) out.push(`1 FAMS ${f}`);
  }
  for (const f of families.values()) {
    out.push(`0 ${f.id} FAM`);
    const [a, b] = f.parents.map((id) => byId.get(id)!);
    const swap = a && (a.sex === "Female" || b?.sex === "Male") && b?.sex !== "Female";
    const [husb, wife] = swap ? [b, a] : [a, b];
    if (husb) out.push(`1 HUSB ${ids.get(husb.id)}`);
    if (wife) out.push(`1 WIFE ${ids.get(wife.id)}`);
    for (const c of f.children) out.push(`1 CHIL ${ids.get(c)}`);
  }
  out.push("0 TRLR");
  return out.join("\r\n") + "\r\n";
}
