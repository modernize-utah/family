import { fullNameWithSuffix, householdName, memberDropdownLabel, visiblePersonName, withSuffix } from "./person-name";

const person = { givenName: "Augusta", familyName: "Lovelace", displayName: "Augusta Lovelace" };

describe("householdName", () => {
  it("uses the first name by default", () => {
    expect(householdName(person)).toBe("Augusta");
  });

  it("prefers the preferred name over the first name", () => {
    expect(householdName({ ...person, preferredName: "Ada" })).toBe("Ada");
  });

  it("prefers the family title over every name", () => {
    expect(householdName({ ...person, preferredName: "Ada", familyTitle: " Mom " })).toBe("Mom");
  });

  it("ignores a blank family title", () => {
    expect(householdName({ ...person, familyTitle: "  " })).toBe("Augusta");
  });

  it("falls back to the first word of the display name", () => {
    expect(householdName({ displayName: "Byron Lovelace" })).toBe("Byron");
    expect(householdName(null)).toBe("Family member");
  });
});

describe("visiblePersonName", () => {
  it("keeps the full name outside the immediate family", () => {
    expect(visiblePersonName(person)).toBe("Augusta Lovelace");
  });

  it("appends a suffix to the full name", () => {
    expect(fullNameWithSuffix({ ...person, suffix: " III " })).toBe("Augusta Lovelace III");
    expect(visiblePersonName({ givenName: "Augusta", familyName: "Lovelace", suffix: "III" })).toBe("Augusta Lovelace III");
  });

  it("uses the household name inside the immediate family", () => {
    expect(visiblePersonName({ ...person, householdName: "Mom" })).toBe("Mom");
  });
});

describe("memberDropdownLabel", () => {
  it("appends a suffix so Sr. and Jr. stay distinct", () => {
    expect(memberDropdownLabel({ ...person, suffix: "Jr." })).toBe("Augusta Jr.");
    expect(memberDropdownLabel({ givenName: "Byron", familyTitle: "Dad", suffix: "Sr." })).toBe("Dad Sr.");
  });

  it("does not repeat a suffix that is already in the name", () => {
    expect(withSuffix("Byron Lovelace Jr.", "Jr.")).toBe("Byron Lovelace Jr.");
    expect(memberDropdownLabel(person)).toBe("Augusta");
  });
});
