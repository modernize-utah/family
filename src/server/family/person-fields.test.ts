import { canonicalGender, displayNameFrom, normalizeGender, normalizePersonDetails } from "@/server/family/person-fields";
import { ValidationError } from "@/server/tenancy/errors";

describe("person fields", () => {
  it("builds a display name from given, middle, and family names", () => {
    expect(displayNameFrom({ givenName: "Ada", middleName: "Byron", familyName: "Lovelace" })).toBe(
      "Ada Byron Lovelace",
    );
  });

  it("accepts male and female and stores capital casing", () => {
    expect(canonicalGender("male")).toBe("Male");
    expect(canonicalGender("Female")).toBe("Female");
    expect(normalizeGender("female")).toBe("Female");
    expect(normalizeGender("Male")).toBe("Male");
    expect(() => normalizeGender("nonbinary")).toThrow(ValidationError);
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
