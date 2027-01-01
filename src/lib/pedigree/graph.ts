import {
  canonicalLink,
  connectedPeople,
  describeKinship,
  linkKey,
  treeIndex,
  unionLinks,
} from "@/lib/contacts/tree";
import type { TreeLink } from "@/lib/contacts/types";
import { householdName } from "@/lib/person-name";
import type { AddRelativeInput, MoveRelativeInput, PedigreePerson, PedigreeTombstones, PedigreeView } from "@/lib/pedigree/types";

const HOUSEHOLD_DESTINATIONS = new Set(["spouse", "partner", "child", "son", "daughter"]);

export class PedigreeEditError extends Error {
  readonly conflict: boolean;

  constructor(message: string, conflict = false) {
    super(message);
    this.name = "PedigreeEditError";
    this.conflict = conflict;
  }
}

export function isLocalPersonId(personId: string) {
  return personId.startsWith("local_");
}

export function createLocalPersonId() {
  return `local_${crypto.randomUUID()}`;
}

export function remapPersonId(personId: string, idMap: Record<string, string>) {
  return idMap[personId] ?? personId;
}

export function remapAddRelativeInput(input: AddRelativeInput, idMap: Record<string, string>): AddRelativeInput {
  return {
    ...input,
    targetPersonId: remapPersonId(input.targetPersonId, idMap),
    personId: input.personId ? remapPersonId(input.personId, idMap) : undefined,
    otherParentId: input.otherParentId ? remapPersonId(input.otherParentId, idMap) : undefined,
  };
}

export function addRelativeDependsOnLocalId(input: AddRelativeInput, idMap: Record<string, string>) {
  const ids = [input.targetPersonId, input.personId, input.otherParentId].filter((id): id is string => Boolean(id));
  return ids.some((id) => isLocalPersonId(id) && !idMap[id]);
}

export function planRelativeLinks(links: TreeLink[], input: AddRelativeInput, personId: string): TreeLink[] {
  if (personId === input.targetPersonId) {
    throw new PedigreeEditError("A person cannot be linked to themselves");
  }
  const index = treeIndex(links);
  if (input.relation === "parent") {
    if (index.parents(input.targetPersonId).length >= 2) {
      throw new PedigreeEditError("This person already has two parents", true);
    }
    const next: TreeLink[] = [{ from: personId, to: input.targetPersonId, type: "parent_child", subtype: "biological" }];
    const otherParent = index.parents(input.targetPersonId)[0];
    if (otherParent && otherParent !== personId) {
      next.push({ from: personId, to: otherParent, type: "couple", subtype: "married" });
    }
    return next;
  }
  if (input.relation === "spouse") {
    const next: TreeLink[] = [{ from: input.targetPersonId, to: personId, type: "couple", subtype: "married" }];
    for (const child of index.children(input.targetPersonId)) {
      if (index.parents(child).length < 2) {
        next.push({ from: personId, to: child, type: "parent_child", subtype: "biological" });
      }
    }
    return next;
  }
  if (input.relation === "child") {
    const next: TreeLink[] = [{ from: input.targetPersonId, to: personId, type: "parent_child", subtype: "biological" }];
    const otherParent = input.otherParentId || index.partners(input.targetPersonId)[0];
    if (otherParent && otherParent !== personId) {
      next.push({ from: otherParent, to: personId, type: "parent_child", subtype: "biological" });
    }
    return next;
  }
  const parents = index.parents(input.targetPersonId);
  if (!parents.length) {
    throw new PedigreeEditError("Add a parent before adding a sibling");
  }
  return parents.map((parent) => ({ from: parent, to: personId, type: "parent_child" as const, subtype: "biological" as const }));
}

export function presentPedigree(view: PedigreeView, rootPersonId = view.rootPersonId): PedigreeView {
  const root = view.people.some((person) => person.personId === rootPersonId) ? rootPersonId : view.rootPersonId;
  const index = treeIndex(view.links);
  const placed = connectedPeople(view.links, root);
  const names = new Map(view.people.map((person) => [person.personId, person.displayName]));
  const people = view.people.map((person) => {
    const described = describeKinship(index, root, person.personId, person.sex ?? "", (id) => names.get(id) ?? "");
    return {
      ...person,
      relation: person.personId === root ? "Self" : described.label,
      relationGroup: described.group,
    };
  });
  return {
    ...view,
    rootPersonId: root,
    people,
    unplacedPersonIds: people.filter((person) => !placed.has(person.personId)).map((person) => person.personId),
  };
}

function householdDestination(input: AddRelativeInput, target: PedigreePerson) {
  const destination = input.destination ?? "directory";
  return (
    HOUSEHOLD_DESTINATIONS.has(destination) &&
    target.household &&
    (input.relation === "spouse" || input.relation === "child" || input.relation === "sibling")
  );
}

export function applyAddRelative(view: PedigreeView, input: AddRelativeInput, personId: string): PedigreeView {
  const target = view.people.find((person) => person.personId === input.targetPersonId);
  if (!target) {
    throw new PedigreeEditError("Person not found");
  }
  let people = view.people;
  if (input.personId) {
    if (!view.people.some((person) => person.personId === input.personId)) {
      throw new PedigreeEditError("Person not found");
    }
  } else if (!people.some((person) => person.personId === personId)) {
    const givenName = input.givenName?.trim() ?? "";
    if (!givenName) {
      throw new PedigreeEditError("Given name is required");
    }
    const familyName = input.familyName?.trim() ?? "";
    const middleName = input.middleName?.trim() ?? "";
    const suffix = input.suffix?.trim() ?? "";
    const maidenName = input.maidenName?.trim() ?? "";
    const household = householdDestination(input, target);
    people = [
      ...people,
      {
        personId,
        givenName,
        middleName,
        familyName,
        suffix,
        maidenName,
        displayName: householdName({ givenName, familyName }),
        sex: input.sex ?? null,
        birthDate: input.birthDate ?? null,
        living: input.living !== false,
        image: null,
        profileColor: null,
        household,
        relation: "",
        relationGroup: "other",
      },
    ];
  }
  const links = unionLinks(view.links, planRelativeLinks(view.links, input, personId).map(canonicalLink));
  return presentPedigree({ ...view, people, links }, view.rootPersonId);
}

export function remapPedigreeIds(view: PedigreeView, idMap: Record<string, string>): PedigreeView {
  const remap = (id: string) => remapPersonId(id, idMap);
  return presentPedigree(
    {
      ...view,
      rootPersonId: remap(view.rootPersonId),
      people: view.people.map((person) => ({ ...person, personId: remap(person.personId) })),
      links: view.links.map((link) => canonicalLink({ ...link, from: remap(link.from), to: remap(link.to) })),
      unplacedPersonIds: view.unplacedPersonIds.map(remap),
    },
    remap(view.rootPersonId),
  );
}

export function linksForPerson(links: TreeLink[], personId: string) {
  return links.filter((link) => link.from === personId || link.to === personId);
}

export function withoutPersonLinks(links: TreeLink[], personId: string) {
  return links.filter((link) => link.from !== personId && link.to !== personId);
}

export function applyRemoveFromTree(view: PedigreeView, personId: string): PedigreeView {
  if (!view.people.some((person) => person.personId === personId)) {
    throw new PedigreeEditError("Person not found");
  }
  return presentPedigree({ ...view, links: withoutPersonLinks(view.links, personId) }, view.rootPersonId);
}

export function applyDeleteFromTree(view: PedigreeView, personId: string): PedigreeView {
  if (!view.people.some((person) => person.personId === personId)) {
    throw new PedigreeEditError("Person not found");
  }
  const people = view.people.filter((person) => person.personId !== personId);
  const rootPersonId = view.rootPersonId === personId ? (people[0]?.personId ?? view.rootPersonId) : view.rootPersonId;
  return presentPedigree({ ...view, people, links: withoutPersonLinks(view.links, personId), rootPersonId }, rootPersonId);
}

export function applyMoveRelative(view: PedigreeView, input: MoveRelativeInput): PedigreeView {
  if (input.personId === input.targetPersonId) {
    throw new PedigreeEditError("A person cannot be linked to themselves");
  }
  if (!view.people.some((person) => person.personId === input.personId)) {
    throw new PedigreeEditError("Person not found");
  }
  if (!view.people.some((person) => person.personId === input.targetPersonId)) {
    throw new PedigreeEditError("Person not found");
  }
  const detached = { ...view, links: withoutPersonLinks(view.links, input.personId) };
  return applyAddRelative(
    detached,
    {
      targetPersonId: input.targetPersonId,
      relation: input.relation,
      personId: input.personId,
      otherParentId: input.otherParentId,
    },
    input.personId,
  );
}

export function mergeServerPedigree(
  local: PedigreeView | null,
  server: PedigreeView,
  pendingLocalIds: Set<string>,
  tombstones: PedigreeTombstones = {},
): PedigreeView {
  const removedPeople = new Set(tombstones.personIds ?? []);
  const removedLinks = new Set(tombstones.linkKeys ?? []);
  if (!local) {
    const people = server.people.filter((person) => !removedPeople.has(person.personId));
    const links = server.links.filter(
      (link) => !removedLinks.has(linkKey(link)) && !removedPeople.has(link.from) && !removedPeople.has(link.to),
    );
    const root = people.some((person) => person.personId === server.rootPersonId)
      ? server.rootPersonId
      : (people[0]?.personId ?? server.rootPersonId);
    return presentPedigree({ ...server, people, links, rootPersonId: root }, root);
  }
  const people = new Map(server.people.map((person) => [person.personId, person]));
  for (const person of local.people) {
    if (removedPeople.has(person.personId) && !pendingLocalIds.has(person.personId) && !isLocalPersonId(person.personId)) {
      continue;
    }
    if (!people.has(person.personId) || pendingLocalIds.has(person.personId) || isLocalPersonId(person.personId)) {
      people.set(person.personId, person);
    }
  }
  for (const personId of removedPeople) {
    if (!pendingLocalIds.has(personId) && !isLocalPersonId(personId)) people.delete(personId);
  }
  const links = unionLinks(server.links, local.links).filter(
    (link) => !removedLinks.has(linkKey(link)) && !removedPeople.has(link.from) && !removedPeople.has(link.to) && people.has(link.from) && people.has(link.to),
  );
  const root = people.has(local.rootPersonId) ? local.rootPersonId : server.rootPersonId;
  return presentPedigree(
    {
      familyId: server.familyId,
      rootPersonId: people.has(root) ? root : (people.keys().next().value ?? server.rootPersonId),
      canEdit: server.canEdit,
      people: [...people.values()],
      links,
      unplacedPersonIds: [],
    },
    people.has(root) ? root : (people.keys().next().value ?? server.rootPersonId),
  );
}
