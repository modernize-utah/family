import type { DirectoryGroup, TreeLink, TreeLinkSubtype } from "@/lib/contacts/types";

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
export type TreeIndex = ReturnType<typeof treeIndex>;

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
const ordinal = (n: number) => {
  const teen = n % 100;
  if (teen >= 11 && teen <= 13) return `${n}th`;
  if (n % 10 === 1) return `${n}st`;
  if (n % 10 === 2) return `${n}nd`;
  if (n % 10 === 3) return `${n}rd`;
  return `${n}th`;
};
const removed = (n: number) => (n <= 0 ? "" : n === 1 ? " once removed" : n === 2 ? " twice removed" : ` ${n} times removed`);

function siblingsOf(index: TreeIndex, id: string) {
  return [...new Set(index.parents(id).flatMap(index.children))].filter((s) => s !== id);
}

function sharedParents(index: TreeIndex, a: string, b: string) {
  const theirs = new Set(index.parents(b));
  return index.parents(a).filter((parent) => theirs.has(parent));
}

function cousinLabel(degree: number, removal: number) {
  if (degree <= 1 && removal === 0) return "Cousin";
  if (degree <= 1) return `Cousin${removed(removal)}`;
  return `${ordinal(degree)} cousin${removed(removal)}`;
}

function neighbors(index: TreeIndex, id: string) {
  return [...index.parents(id), ...index.children(id), ...index.partners(id)];
}

function shortestPath(index: TreeIndex, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const prev = new Map<string, string>();
  const queue = [from];
  const seen = new Set([from]);
  while (queue.length) {
    const current = queue.shift();
    if (!current) break;
    for (const next of neighbors(index, current)) {
      if (seen.has(next)) continue;
      seen.add(next);
      prev.set(next, current);
      if (next === to) {
        const path = [to];
        let step = to;
        while (step !== from) {
          const parent = prev.get(step);
          if (!parent) return null;
          path.push(parent);
          step = parent;
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

/** Describes what `other` is to `root`. */
export function describeRelation(index: TreeIndex, root: string, other: string, sex: string): { label: string; group: DirectoryGroup } | null {
  if (root === other) return null;
  if (index.partners(root).includes(other)) return { label: "Spouse", group: "other" };
  const up = walk(root, 12, index.parents);
  const down = walk(root, 12, index.children);
  const a = up.get(other);
  if (a === 1) return { label: pick(sex, "Dad", "Mom", "Parent"), group: "parents" };
  if (a) return { label: titled(greats(a - 2), pick(sex, "Grandpa", "Grandma", "Grandparent")), group: a === 2 ? "grandparents" : "other" };
  const d = down.get(other);
  if (d === 1) return { label: pick(sex, "Son", "Daughter", "Child"), group: "children" };
  if (d) return { label: titled(greats(d - 2), pick(sex, "Grandson", "Granddaughter", "Grandchild")), group: d === 2 ? "grandchildren" : "other" };
  const siblings = (id: string) => siblingsOf(index, id);
  if (siblings(root).includes(other)) {
    const shared = sharedParents(index, root, other);
    const half = shared.length === 1 && index.parents(root).length > 1 && index.parents(other).length > 1;
    const word = pick(sex, "Brother", "Sister", "Sibling");
    return { label: half ? `Half-${word.toLowerCase()}` : word, group: "siblings" };
  }
  if (index.parents(root).some((p) => siblings(p).includes(other))) {
    return { label: pick(sex, "Uncle", "Aunt", "Aunt or uncle"), group: "other" };
  }
  for (const [ancestor, depth] of up) {
    if (depth >= 2 && siblings(ancestor).includes(other)) {
      const prefix = greats(depth - 2);
      return { label: titled(prefix, pick(sex, "Uncle", "Aunt", "Aunt or uncle")), group: "other" };
    }
  }
  if (siblings(root).some((s) => index.children(s).includes(other))) {
    return { label: pick(sex, "Nephew", "Niece", "Niece or nephew"), group: "other" };
  }
  for (const sibling of siblings(root)) {
    const nieceDepth = walk(sibling, 8, index.children).get(other);
    if (nieceDepth && nieceDepth >= 2) {
      return { label: titled(greats(nieceDepth - 1), pick(sex, "Nephew", "Niece", "Niece or nephew")), group: "other" };
    }
  }
  const theirUp = walk(other, 12, index.parents);
  let best: { degree: number; removal: number } | null = null;
  for (const [ancestor, depth] of up) {
    const theirs = theirUp.get(ancestor);
    if (!theirs || depth < 2 || theirs < 2) continue;
    const degree = Math.min(depth, theirs) - 1;
    const removal = Math.abs(depth - theirs);
    if (!best || degree < best.degree || (degree === best.degree && removal < best.removal)) best = { degree, removal };
  }
  if (best) return { label: cousinLabel(best.degree, best.removal), group: "other" };
  for (const partner of index.partners(other)) {
    if (up.get(partner) === 1) return { label: pick(sex, "Stepdad", "Stepmom", "Stepparent"), group: "parents" };
    if (down.get(partner) === 1) return { label: pick(sex, "Son-in-law", "Daughter-in-law", "Child-in-law"), group: "in_laws" };
    if (siblings(root).includes(partner)) return { label: pick(sex, "Brother-in-law", "Sister-in-law", "Sibling-in-law"), group: "in_laws" };
  }
  for (const partner of index.partners(root)) {
    if (index.parents(partner).includes(other)) return { label: pick(sex, "Father-in-law", "Mother-in-law", "Parent-in-law"), group: "in_laws" };
    if (siblings(partner).includes(other)) return { label: pick(sex, "Brother-in-law", "Sister-in-law", "Sibling-in-law"), group: "in_laws" };
    const partnerUp = walk(partner, 8, index.parents);
    const partnerDown = walk(partner, 8, index.children);
    if (partnerUp.get(other) === 2) return { label: pick(sex, "Grandfather-in-law", "Grandmother-in-law", "Grandparent-in-law"), group: "in_laws" };
    if (partnerDown.get(other) === 1) return { label: pick(sex, "Stepson", "Stepdaughter", "Stepchild"), group: "children" };
  }
  const path = shortestPath(index, root, other);
  if (path && path.length > 2) return { label: "Related", group: "other" };
  return null;
}

/** Kinship label between any two people, including unrelated pairs. */
export function describeKinship(
  index: TreeIndex,
  root: string,
  other: string,
  sex: string,
  throughName?: (personId: string) => string,
): { label: string; group: DirectoryGroup; path: string[] } {
  if (root === other) return { label: "Self", group: "other", path: [root] };
  const known = describeRelation(index, root, other, sex);
  const path = shortestPath(index, root, other) ?? [];
  if (known) return { ...known, path };
  if (path.length > 2) {
    const via = throughName?.(path[1] ?? "") || "another relative";
    return { label: `Related through ${via}`, group: "other", path };
  }
  return { label: "No known relationship", group: "other", path };
}

export function linkKey({ from, to, type }: TreeLink) {
  return type === "couple" ? `couple|${[from, to].sort().join("|")}` : `parent_child|${from}|${to}`;
}

export function canonicalLink(link: TreeLink): TreeLink {
  const subtype = link.subtype ?? defaultSubtype(link.type);
  if (link.type !== "couple") return { ...link, subtype };
  const [from, to] = [link.from, link.to].sort();
  return { from, to, type: "couple", subtype };
}

export function defaultSubtype(type: TreeLink["type"]): TreeLinkSubtype {
  return type === "couple" ? "married" : "biological";
}

export function unionLinks(...groups: TreeLink[][]): TreeLink[] {
  const seen = new Map<string, TreeLink>();
  for (const group of groups) {
    for (const link of group) {
      const canonical = canonicalLink(link);
      const key = linkKey(canonical);
      if (!seen.has(key)) seen.set(key, canonical);
    }
  }
  return [...seen.values()];
}

export function connectedPeople(links: TreeLink[], root: string): Set<string> {
  const index = treeIndex(links);
  const found = new Set<string>([root]);
  const queue = [root];
  while (queue.length) {
    const current = queue.pop();
    if (!current) break;
    for (const next of neighbors(index, current)) {
      if (!found.has(next)) {
        found.add(next);
        queue.push(next);
      }
    }
  }
  return found;
}
