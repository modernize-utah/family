import { compareBirthDatesOldestFirst } from "@/lib/birth-date";
import { treeIndex, type TreeIndex } from "@/lib/contacts/tree";
import type { TreeLink } from "@/lib/contacts/types";
import type { ChildBar, CollapseState, LayoutEdge, LayoutNode, PedigreeLayout, PedigreeLayoutMode, PedigreePerson } from "@/lib/pedigree/types";
import { canonicalGender } from "@/server/family/person-fields";

export const CARD_WIDTH = 92;
export const CARD_HEIGHT = 88;
const COUPLE_GAP = 10;
const SIBLING_GAP = 18;
const TREE_GAP = 28;
const GENERATION_GAP = 64;
const CHILD_BAR_OFFSET = 22;
const PAD = 48;

type PersonMap = Map<string, PedigreePerson>;

function coupleId(a: string, b?: string | null) {
  return b ? [a, b].sort().join("|") : a;
}

function primarySpouse(index: TreeIndex, personId: string, preferred?: string | null) {
  const partners = index.partners(personId);
  if (preferred && partners.includes(preferred)) return preferred;
  return partners[0] ?? null;
}

function extraSpouses(index: TreeIndex, personId: string, shown: Array<string | null | undefined>) {
  const visible = new Set(shown.filter((id): id is string => Boolean(id)));
  return index.partners(personId).filter((id) => !visible.has(id));
}

function spouseRowWidth(spouseCount: number) {
  return spouseCount ? CARD_WIDTH * (spouseCount + 1) + COUPLE_GAP * spouseCount : CARD_WIDTH;
}

function genderOf(people: PersonMap, personId: string) {
  return canonicalGender(people.get(personId)?.sex);
}

function orderCouple(a: string, b: string, people: PersonMap): [string, string] {
  const aGender = genderOf(people, a);
  const bGender = genderOf(people, b);
  if (aGender === "Male" && bGender !== "Male") return [a, b];
  if (bGender === "Male" && aGender !== "Male") return [b, a];
  if (aGender !== "Female" && bGender === "Female") return [a, b];
  if (bGender !== "Female" && aGender === "Female") return [b, a];
  return [a, b];
}

function parentsOf(index: TreeIndex, personId: string, people: PersonMap) {
  const parents = index.parents(personId).slice(0, 2);
  if (parents.length < 2) return parents;
  return orderCouple(parents[0]!, parents[1]!, people);
}

function childrenOfCouple(index: TreeIndex, a: string, b: string | null, people: PersonMap) {
  const kids = new Set(index.children(a));
  if (b) for (const child of index.children(b)) kids.add(child);
  return [...kids].sort((left, right) => {
    const byBirth = compareBirthDatesOldestFirst(people.get(left)?.birthDate, people.get(right)?.birthDate);
    if (byBirth !== 0) return byBirth;
    return (people.get(left)?.displayName ?? left).localeCompare(people.get(right)?.displayName ?? right);
  });
}

function ancestorWidth(
  index: TreeIndex,
  personId: string,
  collapsed: Set<string>,
  seen: Set<string>,
  canEdit: boolean,
  people: PersonMap,
): number {
  if (collapsed.has(personId) || seen.has(personId)) return CARD_WIDTH;
  const parents = parentsOf(index, personId, people);
  if (!parents.length) return canEdit ? CARD_WIDTH * 2 + COUPLE_GAP : CARD_WIDTH;
  const next = new Set(seen).add(personId);
  const widths = parents.map((parent) => ancestorWidth(index, parent, collapsed, next, canEdit, people));
  const parentSpan = widths.reduce((sum, width) => sum + width, 0) + TREE_GAP * (widths.length - 1);
  if (parents.length === 1 && canEdit) return Math.max(CARD_WIDTH, parentSpan + TREE_GAP + CARD_WIDTH);
  return Math.max(CARD_WIDTH, parentSpan);
}

function descendantWidth(
  index: TreeIndex,
  personId: string,
  spouseId: string | null,
  collapsed: Set<string>,
  people: PersonMap,
  seen: Set<string>,
): number {
  const extras = spouseId ? extraSpouses(index, personId, [personId, spouseId]) : [];
  const couple = spouseRowWidth((spouseId ? 1 : 0) + extras.length);
  if (collapsed.has(coupleId(personId, spouseId)) || seen.has(personId)) return couple;
  const children = childrenOfCouple(index, personId, spouseId, people);
  if (!children.length) return couple;
  const next = new Set(seen).add(personId);
  const childWidths = children.map((child) =>
    descendantWidth(index, child, primarySpouse(index, child), collapsed, people, next),
  );
  const childSpan = childWidths.reduce((sum, width) => sum + width, 0) + SIBLING_GAP * (childWidths.length - 1);
  return Math.max(couple, childSpan);
}

export function layoutPortrait(input: {
  rootPersonId: string;
  people: PedigreePerson[];
  links: TreeLink[];
  collapse?: CollapseState;
  canEdit?: boolean;
  mode?: PedigreeLayoutMode;
}): PedigreeLayout {
  const mode = input.mode ?? "portrait";
  const people = new Map(input.people.map((person) => [person.personId, person]));
  const index = treeIndex(input.links);
  const collapsedAncestors = new Set(input.collapse?.ancestors ?? []);
  const collapsedDescendants = new Set(input.collapse?.descendants ?? []);
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  const ancestorToggles: PedigreeLayout["ancestorToggles"] = [];
  const descendantToggles: PedigreeLayout["descendantToggles"] = [];
  const placed = new Set<string>();

  const addPerson = (personId: string, x: number, y: number) => {
    if (placed.has(personId) || !people.has(personId)) return;
    placed.add(personId);
    nodes.push({
      id: personId,
      kind: "person",
      personId,
      x,
      y,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
    });
  };

  const addSlot = (
    id: string,
    x: number,
    y: number,
    slot: LayoutNode["slot"],
    targetPersonId: string,
    label: string,
    parentRole?: LayoutNode["parentRole"],
  ) => {
    if (!input.canEdit) return;
    nodes.push({
      id,
      kind: "add",
      slot,
      targetPersonId,
      parentRole,
      label,
      x,
      y,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
    });
  };

  const spouseId = primarySpouse(index, input.rootPersonId);
  const extraHomeSpouses = extraSpouses(index, input.rootPersonId, [input.rootPersonId, spouseId]);
  const canEdit = input.canEdit === true;
  const [leftPersonId, rightPersonId] = spouseId
    ? orderCouple(input.rootPersonId, spouseId, people)
    : [input.rootPersonId, null];
  const leftWidth = ancestorWidth(index, leftPersonId, collapsedAncestors, new Set(), canEdit, people);
  const rightWidth = rightPersonId ? ancestorWidth(index, rightPersonId, collapsedAncestors, new Set(), canEdit, people) : 0;
  const ancestorWidthTotal = leftWidth + (spouseId ? TREE_GAP + rightWidth : 0);
  const descendantSpan = descendantWidth(index, input.rootPersonId, spouseId, collapsedDescendants, people, new Set());
  const coupleDistance = spouseId
    ? Math.max(CARD_WIDTH + COUPLE_GAP, leftWidth / 2 + TREE_GAP + rightWidth / 2)
    : 0;
  const extraHomeWidth = extraHomeSpouses.length * (CARD_WIDTH + COUPLE_GAP);
  const coupleSpan = (spouseId ? coupleDistance + CARD_WIDTH : CARD_WIDTH) + extraHomeWidth;
  const contentWidth = Math.max(ancestorWidthTotal, descendantSpan, coupleSpan);
  const originX = PAD + contentWidth / 2;

  const placeAncestors = (personId: string, centerX: number, y: number, seen: Set<string>) => {
    if (collapsedAncestors.has(personId) || seen.has(personId)) return;
    const parents = parentsOf(index, personId, people);
    const parentY = y - GENERATION_GAP - CARD_HEIGHT;
    if (!parents.length) {
      const fatherX = centerX - CARD_WIDTH - COUPLE_GAP / 2;
      const motherX = centerX + COUPLE_GAP / 2;
      addSlot(`add-father-${personId}`, fatherX, parentY, "parent", personId, "Add father", "father");
      addSlot(`add-mother-${personId}`, motherX, parentY, "parent", personId, "Add mother", "mother");
      if (input.canEdit) {
        const joinY = parentY + CARD_HEIGHT + GENERATION_GAP / 2;
        edges.push({
          id: `empty-parents-${personId}`,
          points: [
            { x: fatherX + CARD_WIDTH / 2, y: parentY + CARD_HEIGHT },
            { x: fatherX + CARD_WIDTH / 2, y: joinY },
            { x: motherX + CARD_WIDTH / 2, y: joinY },
            { x: motherX + CARD_WIDTH / 2, y: parentY + CARD_HEIGHT },
          ],
        });
        edges.push({
          id: `empty-parents-drop-${personId}`,
          points: [
            { x: centerX, y: joinY },
            { x: centerX, y },
          ],
        });
      }
      return;
    }
    const next = new Set(seen).add(personId);
    const widths = parents.map((parent) => ancestorWidth(index, parent, collapsedAncestors, next, canEdit, people));
    const parentSpan = widths.reduce((sum, width) => sum + width, 0) + TREE_GAP * (widths.length - 1);
    const missingWidth = parents.length === 1 && input.canEdit ? CARD_WIDTH : 0;
    const total = parentSpan + (missingWidth ? TREE_GAP + missingWidth : 0);
    let cursor = centerX - total / 2;
    const parentCenters: number[] = [];
    const missingOnLeft = parents.length === 1 && input.canEdit && genderOf(people, parents[0]!) === "Female";
    if (missingOnLeft) {
      addSlot(`add-parent-${personId}`, cursor, parentY, "parent", personId, "Add parent", "parent");
      parentCenters.push(cursor + CARD_WIDTH / 2);
      cursor += CARD_WIDTH + TREE_GAP;
    }
    parents.forEach((parent, i) => {
      const width = widths[i] ?? CARD_WIDTH;
      const parentCenter = cursor + width / 2;
      parentCenters.push(parentCenter);
      addPerson(parent, parentCenter - CARD_WIDTH / 2, parentY);
      ancestorToggles.push({
        personId: parent,
        x: parentCenter,
        y: parentY - 10,
        collapsed: collapsedAncestors.has(parent),
      });
      placeAncestors(parent, parentCenter, parentY, next);
      cursor += width + TREE_GAP;
    });
    if (parents.length === 1 && input.canEdit && !missingOnLeft) {
      addSlot(`add-parent-${personId}`, cursor, parentY, "parent", personId, "Add parent", "parent");
      parentCenters.push(cursor + CARD_WIDTH / 2);
    }
    if (parents.length === 2) {
      edges.push({
        id: `couple-${coupleId(parents[0]!, parents[1]!)}`,
        points: [
          { x: parentCenters[0]! + CARD_WIDTH / 2, y: parentY + CARD_HEIGHT / 2 },
          { x: parentCenters[1]! - CARD_WIDTH / 2, y: parentY + CARD_HEIGHT / 2 },
        ],
      });
    }
    const joinX = parentCenters.reduce((sum, value) => sum + value, 0) / parentCenters.length;
    const joinY = parentY + CARD_HEIGHT + GENERATION_GAP / 2;
    edges.push({
      id: `parents-${personId}`,
      points: [
        { x: joinX, y: parentY + CARD_HEIGHT },
        { x: joinX, y: joinY },
        { x: centerX, y: joinY },
        { x: centerX, y },
      ],
    });
  };

  const placeDescendants = (personId: string, spouse: string | null, centerX: number, y: number, seen: Set<string>) => {
    const id = coupleId(personId, spouse);
    const children = childrenOfCouple(index, personId, spouse, people);
    const childY = y + CARD_HEIGHT + GENERATION_GAP;
    descendantToggles.push({
      coupleId: id,
      x: centerX,
      y: y + CARD_HEIGHT + 36,
      collapsed: collapsedDescendants.has(id),
    });
    if (collapsedDescendants.has(id)) return;
    if (!children.length) return;
    const next = new Set(seen).add(personId);
    const widths = children.map((child) => descendantWidth(index, child, primarySpouse(index, child), collapsedDescendants, people, next));
    const total = widths.reduce((sum, width) => sum + width, 0) + SIBLING_GAP * (children.length - 1);
    let cursor = centerX - total / 2;
    const childCenters: number[] = [];
    children.forEach((child, i) => {
      const width = widths[i] ?? CARD_WIDTH;
      const childSpouse = primarySpouse(index, child);
      const childCenter = cursor + width / 2;
      childCenters.push(childCenter);
      const extras = childSpouse ? extraSpouses(index, child, [child, childSpouse]) : [];
      const [leftChildId, rightChildId] = childSpouse ? orderCouple(child, childSpouse, people) : [child, null];
      const rowWidth = spouseRowWidth((childSpouse ? 1 : 0) + extras.length);
      const cardCenter = childCenter - rowWidth / 2 + CARD_WIDTH / 2;
      addPerson(leftChildId, cardCenter - CARD_WIDTH / 2, childY);
      if (rightChildId) addPerson(rightChildId, cardCenter + CARD_WIDTH + COUPLE_GAP - CARD_WIDTH / 2, childY);
      extras.forEach((spouse, extraIndex) => {
        addPerson(spouse, cardCenter - CARD_WIDTH / 2 + (CARD_WIDTH + COUPLE_GAP) * (extraIndex + 2), childY);
      });
      placeDescendants(child, childSpouse, childCenter, childY, next);
      cursor += width + SIBLING_GAP;
    });
    const barY = y + CARD_HEIGHT + GENERATION_GAP / 2;
    edges.push({
      id: `desc-${id}`,
      points: [
        { x: centerX, y: y + CARD_HEIGHT },
        { x: centerX, y: barY },
      ],
    });
    if (childCenters.length) {
      edges.push({
        id: `desc-bar-${id}`,
        points: [
          { x: childCenters[0]!, y: barY },
          { x: childCenters[childCenters.length - 1]!, y: barY },
        ],
      });
      for (const childCenter of childCenters) {
        edges.push({
          id: `desc-drop-${id}-${childCenter}`,
          points: [
            { x: childCenter, y: barY },
            { x: childCenter, y: childY },
          ],
        });
      }
    }
  };

  const ancestorDepth = (personId: string, seen: Set<string>): number => {
    if (collapsedAncestors.has(personId) || seen.has(personId)) return 0;
    const parents = parentsOf(index, personId, people);
    if (!parents.length) return input.canEdit ? 1 : 0;
    const next = new Set(seen).add(personId);
    return 1 + Math.max(...parents.map((parent) => ancestorDepth(parent, next)));
  };
  const generationsUp = Math.max(ancestorDepth(input.rootPersonId, new Set()), spouseId ? ancestorDepth(spouseId, new Set()) : 0);
  const homeY = PAD + generationsUp * (CARD_HEIGHT + GENERATION_GAP);
  const leftCenter = rightPersonId ? originX - coupleDistance / 2 : originX;
  const rightCenter = rightPersonId ? originX + coupleDistance / 2 : null;
  addPerson(leftPersonId, leftCenter - CARD_WIDTH / 2, homeY);
  if (rightPersonId && rightCenter) {
    addPerson(rightPersonId, rightCenter - CARD_WIDTH / 2, homeY);
    edges.push({
      id: `home-couple`,
      points: [
        { x: leftCenter + CARD_WIDTH / 2, y: homeY + CARD_HEIGHT / 2 },
        { x: rightCenter - CARD_WIDTH / 2, y: homeY + CARD_HEIGHT / 2 },
      ],
    });
    extraHomeSpouses.forEach((spouse, extraIndex) => {
      const extraCenter = rightCenter + (CARD_WIDTH + COUPLE_GAP) * (extraIndex + 1);
      addPerson(spouse, extraCenter - CARD_WIDTH / 2, homeY);
    });
  } else {
    const addSpouseLeft = genderOf(people, input.rootPersonId) === "Female";
    addSlot(
      "add-spouse",
      addSpouseLeft ? leftCenter - CARD_WIDTH / 2 - COUPLE_GAP - CARD_WIDTH : leftCenter + CARD_WIDTH / 2 + COUPLE_GAP,
      homeY,
      "spouse",
      input.rootPersonId,
      "Add spouse",
    );
  }

  ancestorToggles.push({
    personId: leftPersonId,
    x: leftCenter,
    y: homeY - 10,
    collapsed: collapsedAncestors.has(leftPersonId),
  });
  if (rightPersonId && rightCenter) {
    ancestorToggles.push({
      personId: rightPersonId,
      x: rightCenter,
      y: homeY - 10,
      collapsed: collapsedAncestors.has(rightPersonId),
    });
  }

  placeAncestors(leftPersonId, leftCenter, homeY, new Set());
  if (rightPersonId && rightCenter) placeAncestors(rightPersonId, rightCenter, homeY, new Set());
  placeDescendants(input.rootPersonId, spouseId, originX, homeY, new Set());

  const childBars = childBarsFor(nodes, people, index);

  const minX = Math.min(...nodes.map((node) => node.x), 0);
  const minY = Math.min(...nodes.map((node) => node.y), 0);
  const shiftX = minX < PAD ? PAD - minX : 0;
  const shiftY = minY < PAD ? PAD - minY : 0;
  const shift = (value: number, delta: number) => value + delta;
  for (const node of nodes) {
    node.x = shift(node.x, shiftX);
    node.y = shift(node.y, shiftY);
  }
  for (const edge of edges) {
    edge.points = edge.points.map((point) => ({ x: shift(point.x, shiftX), y: shift(point.y, shiftY) }));
  }
  for (const bar of childBars) {
    bar.x1 = shift(bar.x1, shiftX);
    bar.x2 = shift(bar.x2, shiftX);
    bar.y = shift(bar.y, shiftY);
    for (const parent of bar.parents) {
      parent.x = shift(parent.x, shiftX);
      parent.y = shift(parent.y, shiftY);
    }
    for (const dot of bar.dots) {
      dot.x = shift(dot.x, shiftX);
      dot.y = shift(dot.y, shiftY);
    }
  }
  for (const toggle of ancestorToggles) {
    toggle.x = shift(toggle.x, shiftX);
    toggle.y = shift(toggle.y, shiftY);
  }
  for (const toggle of descendantToggles) {
    toggle.x = shift(toggle.x, shiftX);
    toggle.y = shift(toggle.y, shiftY);
  }

  const width = Math.max(...nodes.map((node) => node.x + node.width), CARD_WIDTH) + PAD;
  const height = Math.max(...nodes.map((node) => node.y + node.height), CARD_HEIGHT) + PAD;
  return { mode, width, height, nodes, edges, childBars, ancestorToggles, descendantToggles };
}

function childBarsFor(nodes: LayoutNode[], people: PersonMap, index: TreeIndex): ChildBar[] {
  const placed = new Map(nodes.filter((node) => node.kind === "person" && node.personId).map((node) => [node.personId!, node]));
  const groups = new Map<string, string[]>();
  for (const person of people.values()) {
    const parents = parentsOf(index, person.personId, people);
    if (!parents.length) continue;
    const id = [...parents].sort().join("|");
    if (!groups.has(id)) groups.set(id, [...parents].sort());
  }
  for (const personId of placed.keys()) {
    const spouseId = primarySpouse(index, personId);
    if (!spouseId || !placed.has(spouseId)) continue;
    const id = coupleId(personId, spouseId);
    if (!groups.has(id)) groups.set(id, [personId, spouseId].sort());
  }

  const bars: ChildBar[] = [];
  const claimed = new Set<string>();
  const orderedGroups = [...groups.entries()].sort((left, right) => right[1].length - left[1].length);
  for (const [id, parentIds] of orderedGroups) {
    const parentNodes = parentIds.map((personId) => placed.get(personId)).filter((node): node is LayoutNode => Boolean(node));
    if (!parentNodes.length) continue;
    const spouseId = parentIds.length === 1 ? primarySpouse(index, parentIds[0]!) : parentIds[1]!;
    const childIds =
      parentIds.length === 2
        ? childrenOfCouple(index, parentIds[0]!, parentIds[1]!, people)
        : childrenOfCouple(index, parentIds[0]!, spouseId && placed.has(spouseId) ? spouseId : null, people);
    const children = childIds
      .filter((personId) => people.has(personId) && !claimed.has(personId))
      .map((personId) => people.get(personId)!);
    if (!children.length) continue;
    for (const child of children) claimed.add(child.personId);

    const left = Math.min(...parentNodes.map((node) => node.x));
    const right = Math.max(...parentNodes.map((node) => node.x + node.width));
    const y = Math.max(...parentNodes.map((node) => node.y + node.height)) + CHILD_BAR_OFFSET;
    const pad = 10;
    const span = Math.max(right - left, pad * 2);
    bars.push({
      id,
      x1: left,
      x2: right,
      y,
      parents: parentNodes.map((node) => ({
        personId: node.personId!,
        x: node.x + node.width / 2,
        y: node.y + node.height,
      })),
      dots: children.map((child, i) => ({
        personId: child.personId,
        x: children.length === 1 ? (left + right) / 2 : left + pad + ((span - pad * 2) * i) / (children.length - 1),
        y,
        sex: child.sex,
      })),
    });
  }
  return bars;
}

export function layoutPedigree(input: Parameters<typeof layoutPortrait>[0]): PedigreeLayout {
  return layoutPortrait({ ...input, mode: input.mode ?? "portrait" });
}

export function descendantCoupleId(personId: string, spouseId?: string | null) {
  return coupleId(personId, spouseId);
}
