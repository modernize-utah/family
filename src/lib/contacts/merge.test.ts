import { createDuplicateFinder, findRepeats } from "./duplicates";
import { applyMerge, defaultMerge, effectiveChanges, validateMerge } from "./merge";
import { emptyContact, normalizeContact } from "./normalize";
import type { ContactDetails } from "./types";

const home = { label: "Home", line1: "1 Elm", line2: "", city: "Lehi", region: "UT", postalCode: "84043", country: "USA" };
const c = (extra: Partial<ContactDetails>): ContactDetails => ({ ...emptyContact(), givenName: "Ann", familyName: "Ray", ...extra });
const directory = { lockEmail: false, directory: true };
const household = { lockEmail: true, directory: false };

describe("duplicates", () => {
  const ann = c({ email: "ann@x.com", phone: "555-111-2222", preferredName: "Annie" });
  const other = c({ givenName: "Bo", phone: "555-111-2222" });
  const { find } = createDuplicateFinder([other, ann]);

  it("finds every match, strongest first", () => {
    expect(find(c({ email: "ANN@x.com", phone: "(555) 111 2222" }))).toEqual([
      { person: ann, reason: "email" },
      { person: other, reason: "phone" },
    ]);
  });
  it("matches names without a birthday, ignoring accents and case", () => {
    expect(find(c({ givenName: "ÁNN" }))[0]?.reason).toBe("name");
    expect(find(c({ givenName: "Annie" }))[0]?.reason).toBe("name");
    expect(find(c({ familyName: "" }))).toEqual([]);
  });
  it("matches a maiden name", () => {
    expect(createDuplicateFinder([{ ...c({}), maidenName: "Lee" }]).find(c({ familyName: "Lee" }))).toHaveLength(1);
  });
  it("keeps namesakes apart when birthdays or middle names differ", () => {
    const f = createDuplicateFinder([c({ birthDate: "1950-01-01", middleName: "Beth" })]);
    expect(f.find(c({ birthDate: "1980-01-01" }))).toEqual([]);
    expect(f.find(c({ birthDate: "1950-01-01" }))[0].reason).toBe("name-birthdate");
    expect(f.find(c({ middleName: "Cara" }))).toEqual([]);
    expect(f.find(c({ middleName: "B." }))).toHaveLength(1);
  });
  it("finds repeats within an import", () => {
    const list = ["Ann Ray", "Bo Ray", "ann ray", "Ann Ray"].map((fullName, i) => normalizeContact({ fullName }, `c${i}`));
    expect([...findRepeats(list, false)].map(([k, r]) => [k, r.key])).toEqual([["c2", "c0"], ["c3", "c0"]]);
    expect(findRepeats(list, true).size).toBe(0);
  });
});

describe("merge", () => {
  const saved = c({ email: "a@x.com", phone: "555-111-2222", notes: "Old", addresses: [home] });
  const incoming = c({ givenName: "Anne", email: "b@x.com", phone: "5551112222", birthDate: "1980-01-01", notes: "New", addresses: [home, { ...home, line1: "2 Oak" }] });

  it("keeps saved values and adds what is new by default", () => {
    expect(effectiveChanges(saved, defaultMerge(saved, incoming, directory), directory)).toEqual({
      altEmail: "b@x.com",
      birthDate: "1980-01-01",
      notes: "Old\n\nNew",
      addresses: [{ ...home, line1: "2 Oak" }],
    });
  });
  it("replaces only chosen fields", () => {
    const changes = validateMerge(saved, { givenName: " Anne ", addresses: [] }, directory);
    expect(changes).toEqual({ givenName: "Anne" });
    expect(applyMerge(saved, changes as object)).toEqual({ ...saved, givenName: "Anne" });
  });
  it("ignores invalid values that are not changing", () => {
    expect(validateMerge(c({ givenName: "", birthDate: "2999-01-01" }), { phone: "555-123-4567" }, directory)).toEqual({ phone: "555-123-4567" });
  });
  it("protects a household email and skips directory fields", () => {
    const blank = c({});
    expect(effectiveChanges(blank, defaultMerge(blank, c({ email: "b@x.com", notes: "x", deceased: true }), household), household)).toEqual({ altEmail: "b@x.com" });
    expect(validateMerge(blank, { email: "b@x.com" }, household)).toMatch(/profile/);
    expect(validateMerge(blank, { notes: "x", deceased: true }, household)).toEqual({});
  });
  it("rejects invalid choices", () => {
    expect(validateMerge(saved, { givenName: "" }, directory)).toMatch(/First name/);
    expect(validateMerge(saved, { email: "nope" }, directory)).toMatch(/invalid/);
    expect(validateMerge(saved, { altEmail: "a@x.com" }, directory)).toMatch(/different/);
  });
});
