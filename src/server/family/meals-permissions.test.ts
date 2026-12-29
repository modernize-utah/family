import { canManageMeals } from "@/server/family/constants";

describe("canManageMeals", () => {
  it("lets a parent or guardian manage meals even as a viewer", () => {
    expect(canManageMeals({ kinship: "mother" })).toBe(true);
    expect(canManageMeals({ kinship: "guardian" })).toBe(true);
    expect(canManageMeals({ kinship: "step_parent" })).toBe(true);
  });

  it("does not treat children, spouses, or other members as meal parents", () => {
    expect(canManageMeals({ kinship: "daughter" })).toBe(false);
    expect(canManageMeals({ kinship: "spouse" })).toBe(false);
    expect(canManageMeals({ kinship: "other" })).toBe(false);
    expect(canManageMeals({ kinship: "mother", person: { username: "kid" } })).toBe(false);
  });
});
