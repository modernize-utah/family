import {
  buildRelationshipIndex,
  canViewBuiltinField,
  canViewCustomField,
  immediatePersonIds,
  walkLinkedPersonIds,
  type GraphMembership,
} from "@/server/privacy/visibility";

const memberships: GraphMembership[] = [
  { familyId: "fam_a", personId: "parent", kinship: "mother", accessRole: "owner", userId: "user_parent" },
  { familyId: "fam_a", personId: "spouse", kinship: "father", accessRole: "editor", userId: "user_spouse" },
  { familyId: "fam_a", personId: "child_a", kinship: "daughter", accessRole: "viewer", userId: "user_child" },
  { familyId: "fam_a", personId: "child_b", kinship: "son", accessRole: "viewer", userId: null },
  { familyId: "fam_b", personId: "child_a", kinship: "child", accessRole: "viewer", userId: "user_child" },
  { familyId: "fam_b", personId: "grandma", kinship: "mother", accessRole: "owner", userId: "user_grandma" },
  { familyId: "fam_c", personId: "stranger", kinship: "other", accessRole: "owner", userId: "user_stranger" },
];

describe("visibility graph", () => {
  it("treats parents, spouses, and derived siblings as immediate family", () => {
    const immediate = immediatePersonIds("child_a", memberships);
    expect(immediate.has("parent")).toBe(true);
    expect(immediate.has("spouse")).toBe(true);
    expect(immediate.has("child_b")).toBe(true);
    expect(immediatePersonIds("parent", memberships).has("grandma")).toBe(false);
  });

  it("walks the full linked-family graph", () => {
    const linked = walkLinkedPersonIds("parent", memberships);
    expect(linked.has("grandma")).toBe(true);
    expect(linked.has("stranger")).toBe(false);
  });

  it("lets a qualifying parent see a child's private custom fields", () => {
    const index = buildRelationshipIndex("parent", memberships);
    expect(canViewCustomField("private", true, "child_a", index)).toBe(true);
    expect(canViewCustomField("private", false, "grandma", index)).toBe(false);
  });

  it("hides a child's private built-in fields from a parent unless the child is unclaimed", () => {
    const index = buildRelationshipIndex("parent", memberships);
    expect(canViewBuiltinField("phone", "private", "child_a", index)).toBe(false);
    expect(canViewBuiltinField("phone", "private", "child_b", index)).toBe(true);
    expect(canViewBuiltinField("phone", "immediate", "child_a", index)).toBe(true);
  });
});
