import { canonicalGender, displayNameFrom, normalizeGender, normalizePersonDetails } from "@/server/family/person-fields";
import { ValidationError } from "@/server/tenancy/errors";

describe("person fields", () => {
  it("builds a display name from given, middle, and family names", () => {
    expect(displayNameFrom({ givenName: "Ada", middleName: "Byron", familyName: "Lovelace" })).toBe(
      "Ada Byron Lovelace",
    );
  });

  it("adds a suffix to the display name but keeps a preferred name", () => {
    expect(displayNameFrom({ givenName: "Byron", familyName: "Lovelace", suffix: "Jr." })).toBe("Byron Lovelace Jr.");
    expect(displayNameFrom({ preferredName: "By", givenName: "Byron", suffix: "Jr." })).toBe("By");
    expect(displayNameFrom({ suffix: "Jr." })).toBe("");
  });

  it("treats suffix and maiden name as optional", () => {
    const blank = normalizePersonDetails({ givenName: "Ada" });
    expect(blank.suffix).toBeUndefined();
    expect(blank.maidenName).toBeUndefined();
    expect(normalizePersonDetails({ suffix: " III ", maidenName: " Byron " })).toMatchObject({ suffix: "III", maidenName: "Byron" });
    expect(() => normalizePersonDetails({ maidenName: "a".repeat(81) })).toThrow(ValidationError);
  });

  it("accepts male and female and stores capital casing", () => {
    expect(canonicalGender("male")).toBe("Male");
    expect(canonicalGender("Female")).toBe("Female");
    expect(normalizeGender("female")).toBe("Female");
    expect(normalizeGender("Male")).toBe("Male");
    expect(() => normalizeGender("nonbinary")).toThrow(ValidationError);
  });

  it("accepts partial birth dates", () => {
    expect(normalizePersonDetails({ birthDate: "1970" }).birthDate).toBe("1970");
    expect(normalizePersonDetails({ birthDate: "1970-05" }).birthDate).toBe("1970-05");
    expect(normalizePersonDetails({ birthDate: "1970-05-12" }).birthDate).toBe("1970-05-12");
    expect(() => normalizePersonDetails({ birthDate: "May 1970" })).toThrow(ValidationError);
  });

  it("rejects an alternate email that matches the primary email", () => {
    expect(() =>
      normalizePersonDetails({
        givenName: "Ada",
        email: "ada@example.com",
        altEmail: "Ada@Example.COM",
      }),
    ).toThrow(ValidationError);
  });
});
