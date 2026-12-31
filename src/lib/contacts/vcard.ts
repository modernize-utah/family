import { contactName } from "@/lib/contacts/normalize";
import type { ContactAddress, ExportPerson, RawContact } from "@/lib/contacts/types";

const BINARY = /^(?:[\w-]+\.)?(PHOTO|LOGO|SOUND|KEY)[;:]/i;
const PROPERTY = /^(?:[\w-]+\.)?[A-Za-z][\w-]*[;:]/;

export function looksLikeVcard(input: string) {
  return /BEGIN:VCARD/i.test(input.slice(0, 2000));
}

/** Removes embedded photos and other binary data. Safe to run in the browser before upload. */
export function stripVcardMedia(input: string): string {
  const out: string[] = [];
  let skipping = false;
  for (const row of input.split(/\r\n|\r|\n/)) {
    if (skipping) {
      // vCard 2.1 ends base64 data with a blank line and may not indent it.
      if (/^[ \t]/.test(row) || (row && !PROPERTY.test(row))) continue;
      skipping = false;
      if (!row) continue;
    }
    if (BINARY.test(row)) {
      skipping = true;
      continue;
    }
    out.push(row);
  }
  return out.join("\r\n");
}

type Prop = { group: string; name: string; params: Map<string, string[]>; types: string[]; value: string };

function logicalLines(input: string): string[] {
  const lines: string[] = [];
  let qp = false;
  for (const row of input.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const last = lines.length - 1;
    if (last >= 0 && qp && lines[last].endsWith("=")) {
      lines[last] = lines[last].slice(0, -1) + row;
    } else if (last >= 0 && /^[ \t]/.test(row)) {
      lines[last] += row.slice(1);
    } else if (row.trim()) {
      lines.push(row);
      const head = row.slice(0, row.indexOf(":") + 1 || 200);
      qp = /QUOTED-PRINTABLE/i.test(head);
    }
  }
  return lines;
}

function decodeQuotedPrintable(value: string, charset: string) {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < value.length; i++) {
    const hex = value[i] === "=" ? value.slice(i + 1, i + 3) : "";
    if (/^[0-9a-f]{2}$/i.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      const code = value.charCodeAt(i);
      if (code < 128) bytes.push(code);
      else bytes.push(...encoder.encode(value[i]));
    }
  }
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset || "utf-8");
  } catch {
    decoder = new TextDecoder();
  }
  return decoder.decode(new Uint8Array(bytes));
}

function splitOutsideQuotes(value: string, separator: string, limit = Infinity): string[] {
  const parts: string[] = [];
  let quoted = false;
  let start = 0;
  for (let i = 0; i < value.length && parts.length < limit; i++) {
    if (value[i] === '"') quoted = !quoted;
    else if (!quoted && value[i] === separator) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
}

function parseProp(row: string): Prop | null {
  const [head, value] = splitOutsideQuotes(row, ":", 1);
  if (value === undefined) return null;
  const [fullName, ...rest] = splitOutsideQuotes(head, ";");
  const dot = fullName.lastIndexOf(".");
  const params = new Map<string, string[]>();
  const types: string[] = [];
  for (const param of rest) {
    const eq = param.indexOf("=");
    if (eq < 0) {
      const bare = param.trim().toUpperCase();
      if (bare === "QUOTED-PRINTABLE" || bare === "BASE64") params.set("ENCODING", [bare]);
      else types.push(bare.toLowerCase());
      continue;
    }
    const key = param.slice(0, eq).trim().toUpperCase();
    const values = param.slice(eq + 1).replace(/"/g, "").split(",");
    params.set(key, [...(params.get(key) ?? []), ...values]);
    if (key === "TYPE") types.push(...values.map((v) => v.trim().toLowerCase()));
  }
  const encoding = (params.get("ENCODING")?.[0] ?? "").toUpperCase();
  return {
    group: dot > 0 ? fullName.slice(0, dot).toLowerCase() : "",
    name: fullName.slice(dot + 1).trim().toUpperCase(),
    params,
    types,
    value: encoding === "QUOTED-PRINTABLE" ? decodeQuotedPrintable(value, params.get("CHARSET")?.[0] ?? "") : value,
  };
}

const unescape = (value: string) => value.replace(/\\([\\;,nN:])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

function components(value: string, separator = ";"): string[] {
  const parts: string[] = [];
  let current = "";
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\" && i + 1 < value.length) current += value[i] + value[++i];
    else if (value[i] === separator) {
      parts.push(current);
      current = "";
    } else current += value[i];
  }
  parts.push(current);
  return parts.map((part) => unescape(part).trim());
}

const isPreferred = (p: Prop) => p.types.includes("pref") || p.params.get("PREF")?.[0] === "1";

function toContact(props: Prop[]): RawContact | null {
  const labels = new Map<string, string>();
  for (const p of props) {
    if (p.name === "X-ABLABEL" && p.group) labels.set(p.group, unescape(p.value).replace(/^_\$!<(.*)>!\$_$/, "$1"));
  }
  const contact: RawContact = {};
  const emails: Array<{ value: string; rank: number }> = [];
  const phones: Array<{ value: string; rank: number }> = [];
  const addresses: Array<Partial<ContactAddress>> = [];
  const notes: string[] = [];
  const groups: string[] = [];
  let company = false;
  for (const p of props) {
    const value = unescape(p.value).trim();
    const label = labels.get(p.group) ?? "";
    switch (p.name) {
      case "FN":
        contact.fullName = value;
        break;
      case "N": {
        const [family = "", given = "", middle = "", , suffix = ""] = components(p.value);
        Object.assign(contact, { familyName: family, givenName: given, middleName: middle, suffix });
        break;
      }
      case "NICKNAME":
        contact.preferredName = components(p.value, ",")[0];
        break;
      case "EMAIL":
        emails.push({ value, rank: isPreferred(p) ? 0 : 1 });
        break;
      case "TEL": {
        if (p.types.some((t) => t.includes("fax") || t === "pager")) break;
        const mobile = p.types.some((t) => t === "cell" || t === "mobile" || t === "iphone") || /mobile|cell|iphone/i.test(label);
        phones.push({ value, rank: isPreferred(p) ? 0 : mobile ? 1 : 2 });
        break;
      }
      case "ADR": {
        const [box = "", ext = "", street = "", city = "", region = "", postalCode = "", country = ""] = components(p.value);
        const type = p.types.find((t) => t === "home" || t === "work") ?? "";
        addresses.push({
          label: label || type,
          line1: street || (box ? `PO Box ${box.replace(/^p\.?o\.?\s*box\s*/i, "")}` : ""),
          line2: ext,
          city,
          region,
          postalCode,
          country,
        });
        break;
      }
      case "BDAY":
        contact.birthDate = p.params.has("X-APPLE-OMIT-YEAR") ? `--${value.replace(/^\d{4}-?/, "")}` : value;
        break;
      case "GENDER":
      case "X-GENDER":
      case "X-WAB-GENDER": {
        const sex = components(p.value)[0];
        contact.sex = p.name === "X-WAB-GENDER" ? ({ "1": "F", "2": "M" } as Record<string, string>)[sex] ?? "" : sex;
        break;
      }
      case "NOTE":
        if (value) notes.push(value);
        break;
      case "CATEGORIES":
        groups.push(...components(p.value, ",").filter((g) => g && !/^\*?myContacts$/i.test(g)));
        break;
      case "X-RELATIONSHIP":
        contact.relationship = value;
        break;
      case "X-MAIDEN-NAME":
      case "X-MAIDENNAME":
        contact.maidenName = value;
        break;
      case "X-RELATED-TO":
        contact.relatedTo = value;
        break;
      case "X-RELATED-THROUGH":
        contact.relatedThrough = value;
        break;
      case "KIND":
      case "X-ADDRESSBOOKSERVER-KIND":
        if (/^(group|org)$/i.test(value)) return null;
        break;
      case "X-ABSHOWAS":
        company = /company/i.test(value);
        break;
    }
  }
  if (company && !contact.givenName && !contact.familyName) return null;
  const ordered = (items: Array<{ value: string; rank: number }>) => items.sort((a, b) => a.rank - b.rank).map((i) => i.value);
  return { ...contact, emails: ordered(emails), phones: ordered(phones), addresses, notes: notes.join("\n"), groups };
}

export function parseVcards(input: string): { contacts: RawContact[]; skipped: number } {
  const contacts: RawContact[] = [];
  let skipped = 0;
  let props: Prop[] | null = null;
  for (const row of logicalLines(stripVcardMedia(input))) {
    const prop = parseProp(row);
    if (!prop) continue;
    if (prop.name === "BEGIN" && /vcard/i.test(prop.value)) props = [];
    else if (prop.name === "END" && /vcard/i.test(prop.value) && props) {
      const contact = toContact(props);
      if (contact) contacts.push(contact);
      else skipped++;
      props = null;
    } else if (props && props.length < 500) props.push(prop);
  }
  return { contacts, skipped };
}

const esc = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");

const encoder = new TextEncoder();
function fold(row: string) {
  if (row.length <= 18) return row;
  let out = "";
  let size = 0;
  for (const char of row) {
    const bytes = char.charCodeAt(0) < 128 ? 1 : encoder.encode(char).length;
    if (size + bytes > 75) {
      out += "\r\n ";
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

export function buildVcards(people: ExportPerson[]): string {
  const lines: string[] = [];
  for (const person of people) {
    const name = contactName(person) || person.displayName;
    lines.push("BEGIN:VCARD", "VERSION:3.0", `N:${esc(person.familyName)};${esc(person.givenName)};${esc(person.middleName)};;${esc(person.suffix)}`, `FN:${esc(name)}`);
    if (person.preferredName) lines.push(`NICKNAME:${esc(person.preferredName)}`);
    if (person.maidenName) lines.push(`X-MAIDEN-NAME:${esc(person.maidenName)}`);
    if (person.email) lines.push(`EMAIL;TYPE=INTERNET,PREF:${person.email}`);
    if (person.altEmail) lines.push(`EMAIL;TYPE=INTERNET:${person.altEmail}`);
    if (person.phone) lines.push(`TEL;TYPE=VOICE:${esc(person.phone)}`);
    person.addresses.forEach((a, i) => {
      const value = `;${[a.line2, a.line1, a.city, a.region, a.postalCode, a.country].map(esc).join(";")}`;
      const type = a.label.toLowerCase();
      if (type === "home" || type === "work") lines.push(`ADR;TYPE=${type.toUpperCase()}:${value}`);
      else lines.push(`item${i + 1}.ADR:${value}`, `item${i + 1}.X-ABLabel:${esc(a.label)}`);
    });
    if (person.birthDate) lines.push(`BDAY:${person.birthDate}`);
    if (person.sex) lines.push(`X-GENDER:${person.sex}`);
    if (person.relatedTo) lines.push(`X-RELATED-TO:${esc(person.relatedTo)}`);
    if (person.relationship) lines.push(`X-RELATIONSHIP:${esc(person.relationship)}`);
    if (person.relatedThrough) lines.push(`X-RELATED-THROUGH:${esc(person.relatedThrough)}`);
    if (person.notes) lines.push(`NOTE:${esc(person.notes)}`);
    lines.push("END:VCARD");
  }
  return lines.map((row) => `${fold(row)}\r\n`).join("");
}
