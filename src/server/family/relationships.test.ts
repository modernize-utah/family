import { edgesForMemberships, wouldCycle } from "@/server/family/relationships";
import { normalizeEmail } from "@/server/family/email";

describe("family relationships", () => {
  it("normalizes email addresses", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(normalizeEmail("")).toBeNull();
  });

  it("maps parent and child identities to parent-child edges", () => {
    const edges = edgesForMemberships([
      { personId: "person_mom", kinship: "spouse" },
      { personId: "person_dad", kinship: "partner" },
      { personId: "person_kid", kinship: "child" },
    ]);
    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fromPersonId: "person_mom", toPersonId: "person_kid", type: "parent_child" }),
        expect.objectContaining({ fromPersonId: "person_dad", toPersonId: "person_kid", type: "parent_child" }),
        expect.objectContaining({ type: "couple" }),
      ]),
    );
  });

  it("rejects a parent-child cycle", () => {
    expect(
      wouldCycle(
        [{ fromPersonId: "a", toPersonId: "b", type: "parent_child" }],
        { fromPersonId: "b", toPersonId: "a", type: "parent_child" },
      ),
    ).toBe(true);
  });
});
