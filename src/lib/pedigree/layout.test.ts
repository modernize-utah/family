import { layoutPedigree } from "@/lib/pedigree/layout";
import type { PedigreePerson } from "@/lib/pedigree/types";
import type { TreeLink } from "@/lib/contacts/types";

const person = (personId: string, givenName: string, familyName = "Baddley", sex: string | null = "Male"): PedigreePerson => ({
  personId,
  givenName,
  familyName,
  displayName: givenName,
  sex,
  birthDate: null,
  living: true,
  image: null,
  profileColor: null,
  household: true,
  relation: "",
  relationGroup: "other",
});

const people = [
  person("jason", "Jason"),
  person("naomi", "Naomi", "Stewart", "Female"),
  person("stephen", "Stephen"),
  person("shellie", "Shellie", "Baddley", "Female"),
  { ...person("cambry", "Cambry"), birthDate: "2012" },
  { ...person("claire", "Claire", "Baddley", "Female"), birthDate: "2008-04" },
];
const links: TreeLink[] = [
  { from: "jason", to: "naomi", type: "couple" },
  { from: "stephen", to: "jason", type: "parent_child" },
  { from: "shellie", to: "jason", type: "parent_child" },
  { from: "jason", to: "cambry", type: "parent_child" },
  { from: "naomi", to: "cambry", type: "parent_child" },
  { from: "jason", to: "claire", type: "parent_child" },
  { from: "naomi", to: "claire", type: "parent_child" },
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

  it("draws a child bar with a dot for each son and daughter", () => {
    const layout = layoutPedigree({ rootPersonId: "jason", people, links, canEdit: false, mode: "portrait" });
    const parents = layout.childBars.find((bar) => bar.id === "shellie|stephen");
    const home = layout.childBars.find((bar) => bar.id === "jason|naomi");
    const jason = layout.nodes.find((node) => node.personId === "jason")!;
    const stephen = layout.nodes.find((node) => node.personId === "stephen")!;
    const shellie = layout.nodes.find((node) => node.personId === "shellie")!;
    expect(parents).toBeTruthy();
    expect(parents!.y).toBeGreaterThan(stephen.y + stephen.height);
    expect(parents!.x1).toBe(Math.min(stephen.x, shellie.x));
    expect(parents!.x2).toBe(Math.max(stephen.x + stephen.width, shellie.x + shellie.width));
    expect(parents!.dots).toEqual([expect.objectContaining({ personId: "jason", sex: "Male" })]);
    expect(home).toBeTruthy();
    expect(home!.y).toBeGreaterThan(jason.y + jason.height);
    expect(home!.dots.map((dot) => ({ personId: dot.personId, sex: dot.sex }))).toEqual([
      { personId: "claire", sex: "Female" },
      { personId: "cambry", sex: "Male" },
    ]);
  });

  it("colors child-bar dots from the same children shown under the parents", () => {
    const extra = { ...person("hazel", "Hazel", "Baddley", "Female"), birthDate: "2010" };
    const layout = layoutPedigree({
      rootPersonId: "jason",
      people: [...people, extra],
      links: [...links, { from: "jason", to: "hazel", type: "parent_child" }],
      canEdit: false,
      mode: "portrait",
    });
    const home = layout.childBars.find((bar) => bar.id === "jason|naomi");
    const placed = ["claire", "hazel", "cambry"].map((personId) => layout.nodes.find((node) => node.personId === personId)!);
    expect(home!.dots.map((dot) => ({ personId: dot.personId, sex: dot.sex }))).toEqual([
      { personId: "claire", sex: "Female" },
      { personId: "hazel", sex: "Female" },
      { personId: "cambry", sex: "Male" },
    ]);
    expect(placed.map((node) => node.personId)).toEqual(["claire", "hazel", "cambry"]);
    expect(placed[0]!.x).toBeLessThan(placed[1]!.x);
    expect(placed[1]!.x).toBeLessThan(placed[2]!.x);
    expect(layout.childBars.filter((bar) => bar.dots.some((dot) => dot.personId === "hazel"))).toHaveLength(1);
  });

  it("places older children to the left of younger children", () => {
    const layout = layoutPedigree({ rootPersonId: "jason", people, links, canEdit: false, mode: "portrait" });
    const claire = layout.nodes.find((node) => node.personId === "claire")!;
    const cambry = layout.nodes.find((node) => node.personId === "cambry")!;
    expect(claire.x).toBeLessThan(cambry.x);
  });

  it("places an older sister left of a younger brother and matches the child-bar dots", () => {
    const siblings = [
      person("stephen", "Stephen"),
      person("shellie", "Shellie", "Baddley", "Female"),
      { ...person("jana", "Jana", "Baddley", "Female"), birthDate: "1984" },
      { ...person("aaron", "Aaron"), birthDate: "1988-08-25" },
    ];
    const siblingLinks: TreeLink[] = [
      { from: "stephen", to: "shellie", type: "couple" },
      { from: "stephen", to: "jana", type: "parent_child" },
      { from: "shellie", to: "jana", type: "parent_child" },
      { from: "stephen", to: "aaron", type: "parent_child" },
      { from: "shellie", to: "aaron", type: "parent_child" },
    ];
    const layout = layoutPedigree({
      rootPersonId: "stephen",
      people: siblings,
      links: siblingLinks,
      canEdit: false,
      mode: "portrait",
    });
    const jana = layout.nodes.find((node) => node.personId === "jana")!;
    const aaron = layout.nodes.find((node) => node.personId === "aaron")!;
    const bar = layout.childBars.find((item) => item.id === "shellie|stephen");
    expect(jana.x).toBeLessThan(aaron.x);
    expect(bar!.dots.map((dot) => dot.personId)).toEqual(["jana", "aaron"]);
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

  it("does not reserve child add slots in the descendant row", () => {
    const editable = layoutPedigree({ rootPersonId: "jason", people, links, canEdit: true, mode: "portrait" });
    const readOnly = layoutPedigree({ rootPersonId: "jason", people, links, canEdit: false, mode: "portrait" });
    const claire = editable.nodes.find((node) => node.personId === "claire")!;
    const cambry = editable.nodes.find((node) => node.personId === "cambry")!;
    const readOnlyClaire = readOnly.nodes.find((node) => node.personId === "claire")!;
    const readOnlyCambry = readOnly.nodes.find((node) => node.personId === "cambry")!;
    expect(editable.nodes.some((node) => node.kind === "add" && node.slot === "child")).toBe(false);
    expect(cambry.x - (claire.x + claire.width)).toBe(18);
    expect(cambry.x - claire.x).toBe(readOnlyCambry.x - readOnlyClaire.x);
  });

  it("places the husband on the left of his wife", () => {
    const rootedAtWife = layoutPedigree({ rootPersonId: "naomi", people, links, canEdit: false, mode: "portrait" });
    const jason = rootedAtWife.nodes.find((node) => node.personId === "jason")!;
    const naomi = rootedAtWife.nodes.find((node) => node.personId === "naomi")!;
    expect(jason.x).toBeLessThan(naomi.x);

    const wifeFirstParents = layoutPedigree({
      rootPersonId: "jason",
      people,
      links: [
        { from: "jason", to: "naomi", type: "couple" },
        { from: "shellie", to: "jason", type: "parent_child" },
        { from: "stephen", to: "jason", type: "parent_child" },
      ],
      canEdit: false,
      mode: "portrait",
    });
    const stephen = wifeFirstParents.nodes.find((node) => node.personId === "stephen")!;
    const shellie = wifeFirstParents.nodes.find((node) => node.personId === "shellie")!;
    expect(stephen.x).toBeLessThan(shellie.x);

    const marriedDaughter = [
      person("jason", "Jason"),
      person("naomi", "Naomi", "Stewart", "Female"),
      person("claire", "Claire", "Baddley", "Female"),
      person("mark", "Mark", "Lee"),
    ];
    const daughterLayout = layoutPedigree({
      rootPersonId: "jason",
      people: marriedDaughter,
      links: [
        { from: "jason", to: "naomi", type: "couple" },
        { from: "jason", to: "claire", type: "parent_child" },
        { from: "naomi", to: "claire", type: "parent_child" },
        { from: "claire", to: "mark", type: "couple" },
      ],
      canEdit: false,
      mode: "portrait",
    });
    const mark = daughterLayout.nodes.find((node) => node.personId === "mark")!;
    const claire = daughterLayout.nodes.find((node) => node.personId === "claire")!;
    expect(mark.x).toBeLessThan(claire.x);
  });

  it("shows every spouse saved for the same person", () => {
    const layout = layoutPedigree({
      rootPersonId: "stephen",
      people: [
        person("stephen", "Stephen"),
        person("sara", "Sara", "Baddley", "Female"),
        person("mariah", "Mariah", "Baddley", "Female"),
      ],
      links: [
        { from: "stephen", to: "sara", type: "couple" },
        { from: "mariah", to: "stephen", type: "couple" },
      ],
      canEdit: false,
      mode: "portrait",
    });
    const stephen = layout.nodes.find((node) => node.personId === "stephen")!;
    const sara = layout.nodes.find((node) => node.personId === "sara")!;
    const mariah = layout.nodes.find((node) => node.personId === "mariah")!;
    expect(stephen.x).toBeLessThan(sara.x);
    expect(sara.x).toBeLessThan(mariah.x);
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
