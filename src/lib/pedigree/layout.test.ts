import { layoutPedigree } from "@/lib/pedigree/layout";
import type { PedigreePerson } from "@/lib/pedigree/types";
import type { TreeLink } from "@/lib/contacts/types";

const person = (personId: string, givenName: string, familyName = "Baddley"): PedigreePerson => ({
  personId,
  givenName,
  familyName,
  displayName: givenName,
  sex: "Male",
  birthDate: null,
  living: true,
  image: null,
  profileColor: null,
  household: true,
  relation: "",
  relationGroup: "other",
});

const people = [person("jason", "Jason"), person("naomi", "Naomi"), person("stephen", "Stephen"), person("shellie", "Shellie"), person("cambry", "Cambry")];
const links: TreeLink[] = [
  { from: "jason", to: "naomi", type: "couple" },
  { from: "stephen", to: "jason", type: "parent_child" },
  { from: "shellie", to: "jason", type: "parent_child" },
  { from: "jason", to: "cambry", type: "parent_child" },
  { from: "naomi", to: "cambry", type: "parent_child" },
];

describe("portrait pedigree layout", () => {
  it("places parents above the home couple and children below", () => {
    const layout = layoutPedigree({ rootPersonId: "jason", people, links, canEdit: false, mode: "portrait" });
    const byId = Object.fromEntries(layout.nodes.map((node) => [node.personId, node]));
    expect(byId.stephen!.y).toBeLessThan(byId.jason!.y);
    expect(byId.shellie!.y).toBeLessThan(byId.jason!.y);
    expect(byId.cambry!.y).toBeGreaterThan(byId.jason!.y);
    expect(byId.naomi!.y).toBe(byId.jason!.y);
    expect(layout.mode).toBe("portrait");
  });

  it("reserves space and connectors for empty parent slots", () => {
    const layout = layoutPedigree({
      rootPersonId: "jason",
      people: [person("jason", "Jason")],
      links: [],
      canEdit: true,
    });
    const slots = layout.nodes.filter((node) => node.kind === "add" && node.slot === "parent");
    expect(slots).toHaveLength(2);
    expect(slots[0]!.x + slots[0]!.width).toBeLessThanOrEqual(slots[1]!.x);
    expect(layout.edges.some((edge) => edge.id === "empty-parents-jason")).toBe(true);
  });

  it("keeps each partner's ancestor slots from overlapping", () => {
    const layout = layoutPedigree({
      rootPersonId: "jason",
      people,
      links: [
        { from: "jason", to: "naomi", type: "couple" },
        { from: "stephen", to: "naomi", type: "parent_child" },
      ],
      canEdit: true,
    });
    const jasonMother = layout.nodes.find((node) => node.id === "add-mother-jason");
    const stephen = layout.nodes.find((node) => node.personId === "stephen");
    expect(jasonMother).toBeTruthy();
    expect(stephen).toBeTruthy();
    expect(jasonMother!.x + jasonMother!.width).toBeLessThanOrEqual(stephen!.x);
  });

  it("hides a collapsed ancestor branch", () => {
    const open = layoutPedigree({ rootPersonId: "jason", people, links, canEdit: false });
    const collapsed = layoutPedigree({
      rootPersonId: "jason",
      people,
      links,
      canEdit: false,
      collapse: { ancestors: ["jason"], descendants: [] },
    });
    expect(open.nodes.some((node) => node.personId === "stephen")).toBe(true);
    expect(collapsed.nodes.some((node) => node.personId === "stephen")).toBe(false);
  });
});
