import { isSlug, personFullName, slugCandidate, slugFromName, toKebabCase } from "@/lib/slug";

describe("slug helpers", () => {
  it("converts names to kebab-case", () => {
    expect(toKebabCase("Ada Byron Lovelace")).toBe("ada-byron-lovelace");
    expect(toKebabCase("  The Smiths!  ")).toBe("the-smiths");
  });

  it("falls back when a name has no slug characters", () => {
    expect(slugFromName("@@@", "family")).toBe("family");
  });

  it("accepts kebab-case slugs", () => {
    expect(isSlug("ada-lovelace")).toBe(true);
    expect(isSlug("Ada Lovelace")).toBe(false);
  });

  it("builds a full name from person fields", () => {
    expect(personFullName({ givenName: "Ada", middleName: "Byron", familyName: "Lovelace" })).toBe(
      "Ada Byron Lovelace",
    );
  });

  it("adds a numeric suffix for collisions", () => {
    expect(slugCandidate("ada-lovelace", 1)).toBe("ada-lovelace");
    expect(slugCandidate("ada-lovelace", 2)).toBe("ada-lovelace-2");
  });
});
