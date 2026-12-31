import { connectedPeople, describeKinship, describeRelation, treeIndex, unionLinks } from "@/lib/contacts/tree";
import type { TreeLink } from "@/lib/contacts/types";

const links: TreeLink[] = [
  { from: "dad", to: "mom", type: "couple" },
  { from: "dad", to: "jason", type: "parent_child" },
  { from: "mom", to: "jason", type: "parent_child" },
  { from: "dad", to: "sister", type: "parent_child" },
  { from: "mom", to: "sister", type: "parent_child" },
  { from: "sister", to: "niece", type: "parent_child" },
  { from: "grandpa", to: "dad", type: "parent_child" },
  { from: "jason", to: "naomi", type: "couple" },
  { from: "jason", to: "cambry", type: "parent_child" },
];

describe("kinship labels", () => {
  const index = treeIndex(links);

  it("labels close and extended relatives", () => {
    expect(describeRelation(index, "jason", "dad", "Male")?.label).toBe("Dad");
    expect(describeRelation(index, "jason", "sister", "Female")?.label).toBe("Sister");
    expect(describeRelation(index, "jason", "niece", "Female")?.label).toBe("Niece");
    expect(describeRelation(index, "jason", "grandpa", "Male")?.label).toBe("Grandpa");
    expect(describeRelation(index, "jason", "naomi", "Female")?.label).toBe("Spouse");
    expect(describeRelation(index, "jason", "cambry", "Female")?.label).toBe("Daughter");
  });

  it("describes any two people, including unrelated pairs", () => {
    expect(describeKinship(index, "jason", "jason", "Male").label).toBe("Self");
    expect(describeKinship(index, "cambry", "niece", "Female").label).toBe("Cousin");
    expect(describeKinship(index, "jason", "stranger", "Male").label).toBe("No known relationship");
  });

  it("unions household and imported links without duplicates", () => {
    const united = unionLinks(
      [{ from: "dad", to: "jason", type: "parent_child" }],
      [{ from: "dad", to: "jason", type: "parent_child", subtype: "biological" }],
    );
    expect(united).toHaveLength(1);
    expect([...connectedPeople(links, "jason")].sort()).toEqual(["cambry", "dad", "grandpa", "jason", "mom", "naomi", "niece", "sister"]);
  });
});
