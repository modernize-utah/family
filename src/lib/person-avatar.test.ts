import { initialsFrom, profileColorOrNull, textColorOn } from "@/lib/person-avatar";

describe("person avatar", () => {
  it("takes up to two initials and skips emoji", () => {
    expect(initialsFrom("ada byron lovelace")).toBe("AB");
    expect(initialsFrom("Bridger 🐊")).toBe("B");
    expect(initialsFrom("🐊 Bridger")).toBe("B");
    expect(initialsFrom("🐊")).toBe("");
  });

  it("accepts only six-digit hex colors", () => {
    expect(profileColorOrNull("#2563EB")).toBe("#2563eb");
    expect(profileColorOrNull("red")).toBeNull();
    expect(profileColorOrNull(null)).toBeNull();
  });

  it("picks readable text for a background color", () => {
    expect(textColorOn("#facc15")).toBe("#000000");
    expect(textColorOn("#1e3a8a")).toBe("#ffffff");
  expect(textColorOn("#15803d")).toBe("#ffffff");
  });
});
