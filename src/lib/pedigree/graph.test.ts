import { applyAddRelative, applyDeleteFromTree, applyMoveRelative, applyRemoveFromTree, mergeServerPedigree, planRelativeLinks, presentPedigree, remapPedigreeIds } from "@/lib/pedigree/graph";
import type { PedigreeView } from "@/lib/pedigree/types";

const person = (personId: string, givenName: string, household = true) => ({
  personId,
  givenName,
  familyName: "Baddley",
  displayName: givenName,
  sex: "Male",
  birthDate: null,
  living: true,
  image: null,
  profileColor: null,
  household,
  relation: "",
  relationGroup: "other" as const,
});

const view: PedigreeView = {
  familyId: "family_1",
  rootPersonId: "jason",
  canEdit: true,
  people: [person("jason", "Jason"), person("naomi", "Naomi"), person("stephen", "Stephen", false)],
  links: [
    { from: "jason", to: "naomi", type: "couple", subtype: "married" },
    { from: "stephen", to: "jason", type: "parent_child", subtype: "biological" },
  ],
  unplacedPersonIds: [],
};

describe("pedigree graph", () => {
  it("adds a child and the other parent link immediately", () => {
    const next = applyAddRelative(presentPedigree(view), {
      targetPersonId: "jason",
      relation: "child",
      givenName: "Maya",
      familyName: "Baddley",
    }, "local_maya");
    expect(next.people.some((item) => item.personId === "local_maya")).toBe(true);
    expect(next.links).toEqual(
      expect.arrayContaining([
        { from: "jason", to: "local_maya", type: "parent_child", subtype: "biological" },
        { from: "naomi", to: "local_maya", type: "parent_child", subtype: "biological" },
      ]),
    );
    expect(next.people.find((item) => item.personId === "local_maya")?.relation).toBe("Child");
  });

  it("refuses a third parent", () => {
    const withMom = applyAddRelative(presentPedigree(view), {
      targetPersonId: "jason",
      relation: "parent",
      givenName: "Ann",
    }, "local_ann");
    expect(() =>
      planRelativeLinks(withMom.links, { targetPersonId: "jason", relation: "parent", givenName: "Pat" }, "local_pat"),
    ).toThrow("This person already has two parents");
  });

  it("remaps a local person after the database save", () => {
    const local = applyAddRelative(presentPedigree(view), {
      targetPersonId: "jason",
      relation: "parent",
      givenName: "Ralph",
    }, "local_ralph");
    const remapped = remapPedigreeIds(local, { local_ralph: "person_ralph" });
    expect(remapped.people.some((item) => item.personId === "person_ralph")).toBe(true);
    expect(remapped.links.some((link) => link.from === "person_ralph" && link.to === "jason")).toBe(true);
  });

  it("keeps unsynced local people when a server snapshot arrives", () => {
    const local = applyAddRelative(presentPedigree(view), {
      targetPersonId: "jason",
      relation: "child",
      givenName: "Maya",
    }, "local_maya");
    const merged = mergeServerPedigree(local, presentPedigree(view), new Set(["local_maya"]));
    expect(merged.people.some((item) => item.personId === "local_maya")).toBe(true);
    expect(merged.rootPersonId).toBe("jason");
  });

  it("keeps a saved child when an older server snapshot arrives", () => {
    const local = applyAddRelative(presentPedigree(view), {
      targetPersonId: "jason",
      relation: "child",
      givenName: "Maya",
    }, "person_maya");
    const merged = mergeServerPedigree(local, presentPedigree(view), new Set());
    expect(merged.people.some((item) => item.personId === "person_maya")).toBe(true);
    expect(merged.links.some((link) => link.from === "jason" && link.to === "person_maya")).toBe(true);
  });

  it("keeps a saved spouse link when an older snapshot already has that person", () => {
    const withMariah = {
      ...presentPedigree(view),
      people: [...view.people, person("mariah", "Mariah", false)],
    };
    const local = applyAddRelative(presentPedigree(withMariah), {
      targetPersonId: "jason",
      relation: "spouse",
      personId: "mariah",
    }, "mariah");
    const merged = mergeServerPedigree(local, presentPedigree(withMariah), new Set());
    expect(merged.links.some((link) => link.type === "couple" && [link.from, link.to].includes("mariah"))).toBe(true);
    expect(merged.unplacedPersonIds).not.toContain("mariah");
  });

  it("removes a person from the tree without dropping them from the family", () => {
    const next = applyRemoveFromTree(presentPedigree(view), "stephen");
    expect(next.people.some((person) => person.personId === "stephen")).toBe(true);
    expect(next.links.some((link) => link.from === "stephen" || link.to === "stephen")).toBe(false);
    expect(next.unplacedPersonIds).toContain("stephen");
  });

  it("moves a mistaken spouse onto a child relationship", () => {
    const mistaken = applyAddRelative(presentPedigree(view), {
      targetPersonId: "jason",
      relation: "spouse",
      personId: "stephen",
    }, "stephen");
    const moved = applyMoveRelative(mistaken, {
      personId: "stephen",
      targetPersonId: "jason",
      relation: "parent",
    });
    expect(moved.links.some((link) => link.from === "stephen" && link.to === "jason" && link.type === "parent_child")).toBe(true);
    expect(moved.links.some((link) => link.type === "couple" && [link.from, link.to].includes("stephen") && [link.from, link.to].includes("jason"))).toBe(false);
  });

  it("does not restore a deleted person from a stale snapshot", () => {
    const local = applyDeleteFromTree(presentPedigree(view), "stephen");
    const merged = mergeServerPedigree(local, presentPedigree(view), new Set(), { personIds: ["stephen"] });
    expect(merged.people.some((person) => person.personId === "stephen")).toBe(false);
  });
});
