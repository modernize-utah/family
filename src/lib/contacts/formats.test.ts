import { fromPickedContacts } from "@/lib/contacts/device";
import { buildGedcom, parseGedcom } from "@/lib/contacts/gedcom";
import { applyEdits, createMatcher, emptyContact, normalizeContact, parseBirthDate } from "@/lib/contacts/normalize";
import { buildCsv, csvCell, csvTemplate, guessMapping, parseCsv, sheetToContacts } from "@/lib/contacts/spreadsheet";
import { describeRelation, treeIndex, treeSubset } from "@/lib/contacts/tree";
import type { ExportPerson, RawContact, TreeLink } from "@/lib/contacts/types";
import { buildVcards, parseVcards, stripVcardMedia } from "@/lib/contacts/vcard";

const home = { label: "Home", line1: "12 Oak St, Rear", line2: "Apt 4", city: "Provo", region: "UT", postalCode: "84601", country: "United States" };
const person: ExportPerson = {
  ...emptyContact(),
  id: "p1",
  displayName: "Zoë Smith",
  givenName: "Zoë",
  middleName: "Ann",
  familyName: "Smith",
  preferredName: "Zo",
  email: "zoe@example.com",
  altEmail: "z@example.org",
  phone: "+1 801 555 0100",
  birthDate: "1980-02-29",
  sex: "Female",
  notes: `Likes tea; coffee, and "cake"\n${"Ünïcode ".repeat(30).trim()}`,
  relationship: "Aunt",
  addresses: [home, { ...home, label: "Cabin", line1: "9 Pine Rd", line2: "" }],
};
const norm = (raw: RawContact) => normalizeContact(raw, "c1");
const details = (raw: RawContact) => {
  const { key, groups, dropped, ...rest } = norm(raw);
  void [key, groups, dropped];
  return rest;
};
const expected = Object.fromEntries(Object.entries(person).filter(([k]) => k !== "id" && k !== "displayName"));

describe("normalization", () => {
  it("fits data to limits and reports what was dropped", () => {
    const c = norm({ fullName: "Dr. Jane Q Public", emails: ["A@x.com", "b@x.com", "c@x.com"], phones: ["555-111-2222", "555-333-4444"], birthDate: "--04-15", sex: "O" });
    expect(c).toMatchObject({ givenName: "Jane", middleName: "Q", familyName: "Public", email: "a@x.com", altEmail: "b@x.com", phone: "555-111-2222", birthDate: "", sex: "" });
    expect(c.dropped).toHaveLength(4);
  });
  it("parses common dates", () => {
    expect(["19800229", "2/29/1980", "29 Feb 1980", "February 29, 1980"].map(parseBirthDate)).toEqual(Array(4).fill("1980-02-29"));
    expect(parseBirthDate("1981-02-29")).toBe("");
  });
  it("rejects incomplete addresses", () => {
    expect(applyEdits(person, { addresses: [{ ...home, country: "" }] })).toMatch(/country/);
  });
  it("splits a possessive relationship and keeps suffix and maiden name", () => {
    expect(norm({ fullName: "Stephen Baddley", suffix: "Jr.", maidenName: "Lee", relationship: "Jason's Brother" })).toMatchObject({
      suffix: "Jr.",
      maidenName: "Lee",
      relatedTo: "Jason",
      relationship: "Brother",
    });
    expect(norm({ fullName: "Brooke Bromley", relationship: "Jason's Niece through Sister" })).toMatchObject({
      relatedTo: "Jason",
      relationship: "Niece",
      relatedThrough: "Sister",
    });
  });
  it("matches duplicates", () => {
    const match = createMatcher([person]);
    const base = emptyContact();
    expect(match({ ...base, altEmail: "ZOE@example.com" })?.reason).toBe("email");
    expect(match({ ...base, phone: "(801) 555-0100" })?.reason).toBe("phone");
    expect(match({ ...base, givenName: "zoë", familyName: "smith", birthDate: "1980-02-29" })?.reason).toBe("name-birthdate");
    expect(match({ ...base, givenName: "Zoë", familyName: "Smith" })).toBeNull();
  });
});

describe("vCard", () => {
  it("reads vCard 2.1 with quoted-printable text", () => {
    const card = ["BEGIN:VCARD", "VERSION:2.1", "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=", "=C3=BCrgen;;;", "TEL;CELL:555-123-4567", "PHOTO;ENCODING=BASE64;JPEG:/9j/4AAQ", "SkZJRgABAQ", "", "EMAIL;INTERNET:j@example.com", "END:VCARD"].join("\r\n");
    expect(stripVcardMedia(card)).not.toContain("SkZJ");
    expect(norm(parseVcards(card).contacts[0])).toMatchObject({ givenName: "Jürgen", familyName: "Müller", phone: "555-123-4567", email: "j@example.com" });
  });
  it("reads Apple and Google extensions", () => {
    const card = `BEGIN:VCARD
VERSION:3.0
N:Doe;Jane;;;
FN:Jane Doe
TEL;type=HOME:555-000-1111
TEL;type=CELL;type=VOICE:(555) 222-3333
item1.ADR;type=pref:;;1 Main\\nSuite 2;Ogden;UT;84401;United States
item1.X-ABLabel:_$!<Work>!$_
BDAY;X-APPLE-OMIT-YEAR=1604:1604-05-06
CATEGORIES:Family,myContacts
NOTE:A long
  note
PHOTO;ENCODING=b:AAAA
 BBBB
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Cousins
X-ADDRESSBOOKSERVER-KIND:group
END:VCARD`;
    const { contacts, skipped } = parseVcards(card);
    expect(skipped).toBe(1);
    const c = norm(contacts[0]);
    expect(c).toMatchObject({ phone: "(555) 222-3333", birthDate: "", groups: ["Family"], notes: "A long note" });
    expect(c.addresses[0]).toMatchObject({ label: "Work", line1: "1 Main", line2: "Suite 2" });
  });
  it("reads vCard 4.0", () => {
    const card = 'BEGIN:VCARD\nVERSION:4.0\nFN:Sam Lee\nGENDER:M\nBDAY:19990102\nTEL;VALUE=uri;PREF=1;TYPE="voice,cell":tel:+1-555-555-5555\nEND:VCARD';
    expect(norm(parseVcards(card).contacts[0])).toMatchObject({ givenName: "Sam", sex: "Male", birthDate: "1999-01-02", phone: "+1-555-555-5555" });
  });
  it("round-trips and folds long lines", () => {
    const out = buildVcards([person]);
    expect(out).toContain("VERSION:3.0");
    for (const row of out.split("\r\n")) expect(Buffer.byteLength(row)).toBeLessThanOrEqual(75);
    expect(details(parseVcards(out).contacts[0])).toEqual(expected);
  });
});

describe("spreadsheets", () => {
  const read = (csv: string) => {
    const rows = parseCsv(csv);
    return sheetToContacts(rows, guessMapping(rows[0]));
  };
  it("reads Google exports", () => {
    const [c] = read("First Name,Middle Name,Last Name,Labels,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Value,Address 1 - Street,Address 1 - City\nAmy,,Ray,Family ::: * myContacts,* Home,a@x.com ::: b@x.com,555-123-4567,1 Elm,Lehi\n");
    expect(norm(c)).toMatchObject({ givenName: "Amy", email: "a@x.com", altEmail: "b@x.com", groups: ["Family"], addresses: [{ line1: "1 Elm", city: "Lehi" }] });
  });
  it("reads Outlook exports", () => {
    const [c] = read("First Name,Last Name,Home Phone,Mobile Phone,E-mail Address,Birthday,Home Street,Home City,Home State,Home Postal Code,Home Country/Region,Business Street\nBo,Ray,555-111-1111,555-222-2222,bo@x.com,0/0/00,1 Elm,Lehi,UT,84043,USA,2 Work Way");
    const n = norm(c);
    expect(n).toMatchObject({ phone: "555-222-2222", email: "bo@x.com", birthDate: "" });
    expect(n.addresses.map((a) => a.label)).toEqual(["Home", "Work"]);
  });
  it("guards formulas and round-trips", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(guessMapping(parseCsv(csvTemplate())[0])).not.toContain("");
    expect(details(read(buildCsv([person]))[0])).toEqual(expected);
  });
});

describe("GEDCOM", () => {
  const file = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME John /Smith/
1 SEX M
1 BIRT
2 DATE ABT 1920
1 DEAT
2 DATE 1990
1 NOTE Farmer
2 CONT and teacher
0 @I2@ INDI
1 NAME Mary /Jones/
1 SEX F
0 @I3@ INDI
1 NAME Ann /Smith/
1 SEX F
1 BIRT
2 DATE 3 MAR 1950
0 @I4@ INDI
1 NAME Kid /Smith/
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
0 @F2@ FAM
1 WIFE @I3@
1 CHIL @I4@
0 TRLR`;
  it("reads people, approximate dates, and links", () => {
    const { contacts, links } = parseGedcom(file, new Date("2026-01-01"));
    expect(contacts[0]).toMatchObject({ givenName: "John", familyName: "Smith", deceased: true, birthDate: "", notes: "Born: ABT 1920\nDied: 1990\nFarmer\nand teacher" });
    expect(contacts[2]).toMatchObject({ birthDate: "1950-03-03", deceased: false });
    expect(links).toHaveLength(4);
    const index = treeIndex(links);
    expect(describeRelation(index, "@I4@", "@I1@", "Male")).toEqual({ label: "Grandpa", group: "grandparents" });
    expect([...treeSubset(links, "@I4@", 1)].sort()).toEqual(["@I3@", "@I4@"]);
  });
  it("reads GEDCOM 7 shared notes", () => {
    const { contacts } = parseGedcom("0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @N1@ SNOTE Shared\n0 @I1@ INDI\n1 NAME Eve /Ng/\n1 SEX X\n1 SNOTE @N1@\n0 TRLR");
    expect(contacts[0].notes).toBe("Shared");
  });
  it("round-trips people and links", () => {
    const kid: ExportPerson = { ...emptyContact(), id: "p2", displayName: "Kid", givenName: "Kid", familyName: "Smith" };
    const links: TreeLink[] = [{ from: "p1", to: "p2", type: "parent_child" }];
    const out = buildGedcom([{ ...person, deceased: true }, kid], links);
    expect(out).toContain("2 VERS 5.5.1");
    const parsed = parseGedcom(out);
    expect(parsed.links).toEqual([{ from: "@I1@", to: "@I2@", type: "parent_child" }]);
    expect(details(parsed.contacts[0])).toEqual({ ...expected, deceased: true, relationship: "", addresses: person.addresses.map((a) => ({ ...a, label: "Home" })) });
  });
});

it("maps picked phone contacts", () => {
  const [c] = fromPickedContacts([{ name: ["Pat Kim"], email: ["pat@x.com"], tel: ["555-123-4567"], address: [{ addressLine: ["1 A", "B"], city: "C" }] }]);
  expect(norm(c)).toMatchObject({ givenName: "Pat", familyName: "Kim", addresses: [{ line1: "1 A", line2: "B", city: "C" }] });
});
