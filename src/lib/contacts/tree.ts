import type { DirectoryGroup, TreeLink } from "@/lib/contacts/types";

export function treeIndex(links: TreeLink[]) {
  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  const partners = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, a: string, b: string) => {
    const list = map.get(a);
    if (!list) map.set(a, [b]);
    else if (!list.includes(b)) list.push(b);
  };
  for (const { from, to, type } of links) {
    if (type === "parent_child") {
      add(children, from, to);
      add(parents, to, from);
    } else {
      add(partners, from, to);
      add(partners, to, from);
    }
  }
  const get = (map: Map<string, string[]>) => (id: string) => map.get(id) ?? [];
  return { parents: get(parents), children: get(children), partners: get(partners) };
}
type Index = ReturnType<typeof treeIndex>;

function walk(start: string, steps: number, next: (id: string) => string[]) {
  const found = new Map<string, number>();
  let frontier = [start];
  for (let depth = 1; depth <= steps && frontier.length; depth++) {
    const upcoming: string[] = [];
    for (const id of frontier) {
      for (const other of next(id)) {
        if (other !== start && !found.has(other)) {
          found.set(other, depth);
          upcoming.push(other);
        }
      }
    }
    frontier = upcoming;
  }
  return found;
}

/** The root, their ancestors and descendants within `generations`, siblings, and everyone's partners. */
export function treeSubset(links: TreeLink[], root: string, generations: number): Set<string> {
  const index = treeIndex(links);
  const chosen = new Set([root, ...walk(root, generations, index.parents).keys(), ...walk(root, generations, index.children).keys()]);
  if (generations >= 1) for (const parent of index.parents(root)) for (const sibling of index.children(parent)) chosen.add(sibling);
  for (const id of [...chosen]) for (const partner of index.partners(id)) chosen.add(partner);
  return chosen;
}

const pick = (sex: string, male: string, female: string, neutral: string) => (sex === "Male" ? male : sex === "Female" ? female : neutral);
const greats = (n: number) => (n <= 0 ? "" : n === 1 ? "Great-" : `${n}x great-`);
const titled = (prefix: string, word: string) => (prefix ? prefix + word.toLowerCase() : word);

/** Describes what `other` is to `root`. */
export function describeRelation(index: Index, root: string, other: string, sex: string): { label: string; group: DirectoryGroup } | null {
  if (root === other) return null;
  if (index.partners(root).includes(other)) return { label: "Spouse", group: "other" };
  const up = walk(root, 8, index.parents);
  const down = walk(root, 8, index.children);
  const a = up.get(other);
  if (a === 1) return { label: pick(sex, "Dad", "Mom", "Parent"), group: "parents" };
  if (a) return { label: titled(greats(a - 2), pick(sex, "Grandpa", "Grandma", "Grandparent")), group: a === 2 ? "grandparents" : "other" };
  const d = down.get(other);
  if (d === 1) return { label: pick(sex, "Son", "Daughter", "Child"), group: "children" };
  if (d) return { label: titled(greats(d - 2), pick(sex, "Grandson", "Granddaughter", "Grandchild")), group: d === 2 ? "grandchildren" : "other" };
  const siblings = (id: string) => index.parents(id).flatMap(index.children).filter((s) => s !== id);
  if (siblings(root).includes(other)) return { label: pick(sex, "Brother", "Sister", "Sibling"), group: "siblings" };
  if (index.parents(root).some((p) => siblings(p).includes(other))) return { label: pick(sex, "Uncle", "Aunt", "Aunt or uncle"), group: "other" };
  if (siblings(root).some((s) => index.children(s).includes(other))) return { label: pick(sex, "Nephew", "Niece", "Niece or nephew"), group: "other" };
  const theirUp = walk(other, 3, index.parents);
  for (const [ancestor, depth] of up) if (depth >= 2 && depth <= 3 && (theirUp.get(ancestor) ?? 0) >= 2) return { label: "Cousin", group: "other" };
  for (const partner of index.partners(other)) {
    if (up.get(partner) === 1) return { label: pick(sex, "Stepdad", "Stepmom", "Stepparent"), group: "parents" };
    if (down.get(partner) === 1) return { label: pick(sex, "Son-in-law", "Daughter-in-law", "Child-in-law"), group: "in_laws" };
    if (siblings(root).includes(partner)) return { label: pick(sex, "Brother-in-law", "Sister-in-law", "Sibling-in-law"), group: "in_laws" };
  }
  for (const partner of index.partners(root)) {
    if (index.parents(partner).includes(other)) return { label: pick(sex, "Father-in-law", "Mother-in-law", "Parent-in-law"), group: "in_laws" };
    if (siblings(partner).includes(other)) return { label: pick(sex, "Brother-in-law", "Sister-in-law", "Sibling-in-law"), group: "in_laws" };
  }
  return null;
}

export function linkKey({ from, to, type }: TreeLink) {
  return type === "couple" ? `couple|${[from, to].sort().join("|")}` : `parent_child|${from}|${to}`;
}

export function canonicalLink(link: TreeLink): TreeLink {
  if (link.type !== "couple") return link;
  const [from, to] = [link.from, link.to].sort();
  return { from, to, type: "couple" };
}
