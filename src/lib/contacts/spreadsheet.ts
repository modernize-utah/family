import { contactName } from "@/lib/contacts/normalize";
import type { ContactAddress, ExportPerson, RawContact } from "@/lib/contacts/types";

export const SHEET_FIELDS = {
  fullName: "Full name",
  givenName: "First name",
  middleName: "Middle name",
  familyName: "Last name",
  preferredName: "Preferred name",
  suffix: "Suffix",
  maidenName: "Maiden name",
  email: "Email",
  phone: "Phone",
  birthDate: "Birth date",
  sex: "Gender",
  relatedTo: "Related to",
  relationship: "Relationship",
  relatedThrough: "Related through",
  notes: "Notes",
  groups: "Group or label",
  deceased: "Deceased",
  addressLabel: "Address label",
  line1: "Street address",
  line2: "Address line 2",
  city: "City",
  region: "State or province",
  postalCode: "Postal code",
  country: "Country",
} as const;
export type SheetField = keyof typeof SHEET_FIELDS;

/** A mapping entry is a field, optionally followed by `:n` for the nth address. "" ignores the column. */
export function parseMapping(entry: unknown): { field: SheetField; slot: number } | null {
  if (typeof entry !== "string") return null;
  const [field, slot = "1"] = entry.split(":");
  if (!Object.hasOwn(SHEET_FIELDS, field)) return null;
  const n = Number(slot);
  return { field: field as SheetField, slot: Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1 };
}

export function parseCsv(input: string, maxRows = 5001): string[][] {
  const data = input.replace(/^\uFEFF/, "");
  const head = data.slice(0, data.search(/\r|\n|$/));
  const delimiter = [",", ";", "\t"].map((d) => [d, head.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row.slice(0, 200));
    row = [];
    cell = "";
  };
  for (let i = 0; i < data.length && rows.length < maxRows; i++) {
    const c = data[i];
    if (quoted) {
      if (c === '"' && data[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && data[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if ((cell || row.length) && rows.length < maxRows) endRow();
  return rows;
}

const ALIASES: Record<SheetField, string[]> = {
  fullName: ["name", "fullname", "displayname", "contactname", "contact"],
  givenName: ["firstname", "givenname", "first", "forename"],
  middleName: ["middlename", "additionalname", "middle", "middleinitial"],
  familyName: ["lastname", "familyname", "surname", "last"],
  preferredName: ["nickname", "preferredname", "goesby"],
  suffix: ["suffix", "namesuffix", "generational"],
  maidenName: ["maidenname", "maiden", "birthname", "nee", "nameatbirth"],
  email: ["email", "emailaddress", "emailvalue", "primaryemail", "altemail", "alternateemail", "secondaryemail", "otheremail", "mail"],
  phone: ["phone", "phonenumber", "phonevalue", "mobile", "mobilephone", "cell", "cellphone", "homephone", "businessphone", "workphone", "primaryphone", "otherphone", "telephone", "tel"],
  birthDate: ["birthday", "birthdate", "dateofbirth", "dob", "born", "bday"],
  sex: ["gender", "sex"],
  relatedTo: ["relatedto", "relationto", "relatedperson", "relatedtomember"],
  relationship: ["relationship", "relation", "relationshipvalue", "relationshiptype", "relationshiplabel", "related"],
  relatedThrough: ["relatedthrough", "through", "connectingrelative", "via"],
  notes: ["notes", "note", "comments", "comment"],
  groups: ["labels", "label", "groupmembership", "categories", "category", "group", "groups", "tags"],
  deceased: ["deceased"],
  addressLabel: ["addresstype", "addresslabel"],
  line1: ["address", "street", "streetaddress", "addressline", "addressstreet", "mailingaddress", "line", "addressaddress"],
  line2: ["addressline2", "street2", "line2", "apt", "apartment", "unit", "suite", "extendedaddress", "addressextendedaddress", "address2"],
  city: ["city", "town", "addresscity", "locality"],
  region: ["state", "province", "region", "stateprovince", "stateorprovince", "addressregion", "addressstate"],
  postalCode: ["zip", "zipcode", "postalcode", "postcode", "addresspostalcode", "zippostalcode"],
  country: ["country", "countryregion", "addresscountry"],
};
const LOOKUP = new Map(Object.entries(ALIASES).flatMap(([field, names]) => names.map((n) => [n, field as SheetField] as const)));
const PREFIX_SLOTS: Record<string, number> = { home: 1, business: 2, work: 2, other: 3 };

export function guessMapping(headers: string[]): string[] {
  return headers.map((header) => {
    const key = header.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (key === "addressline1" || key === "address1" || key === "line1" || key === "street1") return "line1";
    const direct = LOOKUP.get(key);
    if (direct) return direct;
    // Google: "E-mail 1 - Value", "Address 2 - City"
    const numbered = /^(email|phone|address|relation|relationship)(\d+)(\w*)$/.exec(key);
    if (numbered) {
      const [, kind, n, rest] = numbered;
      if (kind === "email" || kind === "phone") return !rest || rest === "value" ? kind : "";
      if (kind === "address") {
        const field = LOOKUP.get(`address${rest}`);
        return field ? (n === "1" ? field : `${field}:${n}`) : "";
      }
      // Google stores the related person's name as the value and the relation as the label.
      return rest === "type" || rest === "label" ? "relationship" : "";
    }
    const prefixed = /^(home|business|work|other)(\w+)$/.exec(key);
    if (prefixed) {
      const field = prefixed[2] === "street2" ? "line2" : LOOKUP.get(prefixed[2]);
      if (field && isAddressField(field)) {
        const slot = PREFIX_SLOTS[prefixed[1]];
        return slot === 1 ? field : `${field}:${slot}`;
      }
    }
    return "";
  });
}

const ADDRESS_FIELDS = ["line1", "line2", "city", "region", "postalCode", "country"] as const;
function isAddressField(field: SheetField): field is (typeof ADDRESS_FIELDS)[number] {
  return (ADDRESS_FIELDS as readonly string[]).includes(field);
}

const unguard = (value: string) => value.replace(/^'(?=[=+\-@])/, "");

export function sheetToContacts(rows: string[][], mapping: string[]): RawContact[] {
  const headers = rows[0] ?? [];
  const columns = mapping.map((entry, i) => ({ i, mapped: parseMapping(entry), header: headers[i] ?? "" }));
  return rows.slice(1).map((row) => {
    const contact: RawContact & { emails: string[]; phones: string[]; groups: string[] } = { emails: [], phones: [], groups: [] };
    const addresses = new Map<number, Partial<ContactAddress>>();
    const address = (slot: number, header: string) => {
      let found = addresses.get(slot);
      if (!found) {
        const prefix = /^(home|business|work|other)/i.exec(header)?.[1] ?? "";
        found = { label: prefix };
        addresses.set(slot, found);
      }
      return found;
    };
    for (const { i, mapped, header } of columns) {
      const value = unguard((row[i] ?? "").trim());
      if (!mapped || !value) continue;
      const { field, slot } = mapped;
      const many = value.split(/\s*:::\s*/);
      if (field === "email") contact.emails.push(...many);
      else if (field === "phone") {
        if (/mobile|cell/i.test(header)) contact.phones.unshift(...many);
        else contact.phones.push(...many);
      } else if (field === "groups") contact.groups.push(...many.map((g) => g.replace(/^\*\s*/, "")).filter((g) => !/^myContacts$/i.test(g)));
      else if (field === "deceased") contact.deceased = /^(y|yes|true|1|x|deceased)$/i.test(value);
      else if (field === "addressLabel") address(slot, header).label = value;
      else if (isAddressField(field)) address(slot, header)[field] = many[0];
      else if (!contact[field]) contact[field] = many[0];
    }
    contact.addresses = [...addresses.entries()].sort((a, b) => a[0] - b[0]).map(([, a]) => a);
    return contact;
  });
}

export function csvCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

const csvLine = (cells: string[]) => `${cells.map(csvCell).join(",")}\r\n`;
const BASE = ["First name", "Middle name", "Last name", "Preferred name", "Suffix", "Maiden name", "Email", "Alternate email", "Phone", "Birth date", "Gender", "Related to", "Relationship", "Related through"];
const ADDR = ["Label", "Street", "Extended Address", "City", "Region", "Postal Code", "Country"];

export function csvTemplate() {
  return csvLine([...BASE, "Street address", "Address line 2", "City", "State", "Postal code", "Country", "Notes"]);
}

export function buildCsv(people: ExportPerson[]): string {
  const slots = Math.max(1, ...people.map((p) => p.addresses.length));
  const withNotes = people.some((p) => p.notes);
  const header = [...BASE, "Deceased"];
  for (let n = 1; n <= slots; n++) header.push(...ADDR.map((a) => `Address ${n} - ${a}`));
  if (withNotes) header.push("Notes");
  return (
    "\uFEFF" +
    csvLine(header) +
    people
      .map((p) => {
        const cells = [contactName(p) ? p.givenName : p.displayName, p.middleName, p.familyName, p.preferredName, p.suffix, p.maidenName, p.email, p.altEmail, p.phone, p.birthDate, p.sex, p.relatedTo, p.relationship, p.relatedThrough, p.deceased ? "yes" : ""];
        for (let n = 0; n < slots; n++) {
          const a = p.addresses[n];
          cells.push(...(a ? [a.label, a.line1, a.line2, a.city, a.region, a.postalCode, a.country] : ADDR.map(() => "")));
        }
        if (withNotes) cells.push(p.notes);
        return csvLine(cells);
      })
      .join("")
  );
}
