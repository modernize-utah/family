import { familySectionFromPath, familySectionTabs, isFamilyWorkspacePath } from "./family-sections";

describe("family sections", () => {
  it("builds the family master-detail tabs", () => {
    expect(familySectionTabs("jason-and-naomi-baddley").map((tab) => tab.label)).toEqual([
      "Members",
      "Tree",
      "Important Info",
      "Extended Family",
      "Inherited Child Fields",
      "Settings",
    ]);
  });

  it("keeps members active on a member page", () => {
    expect(familySectionFromPath("/families/jason-and-naomi-baddley/ada")).toBe("members");
    expect(familySectionFromPath("/families/jason-and-naomi-baddley/inherited-fields")).toBe("inherited-fields");
    expect(familySectionFromPath("/families/jason-and-naomi-baddley/extensions")).toBe("extensions");
    expect(familySectionFromPath("/families/jason-and-naomi-baddley/tree")).toBe("tree");
    expect(familySectionFromPath("/families/jason-and-naomi-baddley/identity")).toBe("settings");
  });

  it("treats a family slug path as the workspace", () => {
    expect(isFamilyWorkspacePath("/families/jason-and-naomi-baddley")).toBe(true);
    expect(isFamilyWorkspacePath("/families/new")).toBe(false);
    expect(isFamilyWorkspacePath("/families")).toBe(false);
  });
});
