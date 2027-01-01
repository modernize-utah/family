import { metric } from "@vercel/functions";
import { householdName } from "@/lib/person-name";
import {
  canonicalLink,
  defaultSubtype,
  describeKinship,
  describeRelation,
  linkKey,
  treeIndex,
  unionLinks,
} from "@/lib/contacts/tree";
import { PedigreeEditError, planRelativeLinks, presentPedigree } from "@/lib/pedigree/graph";
import type { TreeLink } from "@/lib/contacts/types";
import type {
  AddRelativeInput,
  LinkExistingInput,
  MoveRelativeInput,
  PedigreePerson,
  PedigreeRelation,
  PedigreeView,
} from "@/lib/pedigree/types";
import type { Actor } from "@/server/auth/actor";
import {
  addTreeLinks,
  attachTreePerson,
  deleteTreeLinksForPerson,
  detachTreePerson,
  listTreeDetachments,
  listTreeLinks,
} from "@/server/db/contact-transfer-records";
import {
  deleteRelationshipsForPerson,
  findFamilyForUser,
  getFamilyForUser,
  getMembershipForUser,
  listRelationshipsForFamily,
} from "@/server/db/family-records";
import { findCurrentPerson } from "@/server/db/profile-records";
import type { ExtendedFamilyService } from "@/server/extended-family/extended-family-service";
import { canManageFamilyMembers } from "@/server/family/constants";
import type { FamilyService } from "@/server/family/family-service";
import { assertNoCycle } from "@/server/family/relationships";
import { createFieldsService } from "@/server/privacy/fields-service";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const RELATIONS = new Set(["parent", "spouse", "child", "sibling"]);
const HOUSEHOLD_DESTINATIONS = new Set(["spouse", "partner", "child", "son", "daughter"]);

function requireUser(actor: Actor): string {
  if (!actor.userId) throw new ForbiddenError("A signed-in user is required");
  return actor.userId;
}

async function resolveFamily(userId: string, idOrSlug: string) {
  const family = (await findFamilyForUser(userId, idOrSlug)) ?? (await getFamilyForUser(userId, idOrSlug));
  if (!family) throw new NotFoundError("Family not found");
  return family;
}

function pedigreePersonFrom(
  person: {
    id: string;
    givenName: string;
    middleName?: string;
    familyName: string;
    suffix?: string;
    maidenName?: string;
    preferredName?: string;
    familyTitle?: string;
    displayName?: string;
    sex: string | null;
    birthDate: string | null;
    profileColor?: string | null;
  },
  extra: { household: boolean; living: boolean; displayName?: string },
): PedigreePerson {
  return {
    personId: person.id,
    givenName: person.givenName,
    middleName: person.middleName ?? "",
    familyName: person.familyName,
    suffix: person.suffix ?? "",
    maidenName: person.maidenName ?? "",
    preferredName: person.preferredName ?? "",
    familyTitle: person.familyTitle ?? "",
    displayName: extra.displayName ?? householdName(person),
    sex: person.sex,
    birthDate: person.birthDate,
    living: extra.living,
    image: null,
    profileColor: person.profileColor ?? null,
    household: extra.household,
    relation: "",
    relationGroup: "other",
  };
}

function householdLinks(rows: Array<{ fromPersonId: string; toPersonId: string; type: string; subtype: string }>): TreeLink[] {
  return rows
    .filter((row) => row.type === "parent_child" || row.type === "couple")
    .map((row) =>
      canonicalLink({
        from: row.fromPersonId,
        to: row.toPersonId,
        type: row.type as TreeLink["type"],
        subtype: (row.subtype as TreeLink["subtype"]) ?? defaultSubtype(row.type as TreeLink["type"]),
      }),
    );
}

export function createPedigreeService(families: FamilyService, extendedFamily: ExtendedFamilyService) {
  const fields = createFieldsService();

  async function context(actor: Actor, familyRef: string, edit: boolean) {
    const userId = requireUser(actor);
    const family = await resolveFamily(userId, familyRef);
    const membership = await getMembershipForUser(userId, family.id);
    if (!membership) throw new NotFoundError("Family not found");
    if (edit && !canManageFamilyMembers(membership)) throw new ForbiddenError("You cannot change this family");
    return { userId, family, membership, canEdit: canManageFamilyMembers(membership) };
  }

  async function loadGraph(actor: Actor, familyId: string, persistHousehold: boolean) {
    const members = await families.listMembers(actor, familyId);
    const contacts = await extendedFamily.listContacts(actor, familyId);
    const detached = new Set(await listTreeDetachments(requireUser(actor), familyId));
    const household = householdLinks(await listRelationshipsForFamily(requireUser(actor), familyId)).filter(
      (link) => !detached.has(link.from) && !detached.has(link.to),
    );
    const stored = (await listTreeLinks(requireUser(actor), familyId)).filter(
      (link) => !detached.has(link.from) && !detached.has(link.to),
    );
    if (persistHousehold) {
      const seen = new Set(stored.map(linkKey));
      const missing = household.filter((link) => !seen.has(linkKey(link)));
      if (missing.length) await addTreeLinks(requireUser(actor), familyId, missing);
    }
    const links = unionLinks(household, stored);
    const people = new Map<string, PedigreePerson>();
    for (const member of members) {
      people.set(member.personId, pedigreePersonFrom(member.person, { household: true, living: member.person.living }));
    }
    for (const contact of contacts) {
      if (people.has(contact.personId)) continue;
      people.set(
        contact.personId,
        pedigreePersonFrom(contact.person, {
          household: contact.member,
          living: contact.person.living && !contact.deceased,
          displayName: householdName(contact.person, contact.person.displayName || "Family member"),
        }),
      );
    }
    const ids = [...people.keys()];
    const [images, colors] = await Promise.all([fields.visibleImages(actor, ids), fields.profileColors(actor, ids)]);
    for (const person of people.values()) {
      person.image = images.get(person.personId) ?? null;
      person.profileColor = colors.get(person.personId) ?? person.profileColor;
    }
    return { members, contacts, links, people };
  }

  function ensureKnown(people: Map<string, PedigreePerson>, personId: string) {
    if (!people.has(personId)) throw new NotFoundError("Person not found");
  }

  async function writeLinks(userId: string, familyId: string, existing: TreeLink[], next: TreeLink[]) {
    const edges = existing.map((link) => ({ fromPersonId: link.from, toPersonId: link.to, type: link.type }));
    const fresh: TreeLink[] = [];
    const seen = new Set(existing.map(linkKey));
    for (const raw of next) {
      const link = canonicalLink(raw);
      if (link.from === link.to) throw new ValidationError("A person cannot be linked to themselves");
      if (seen.has(linkKey(link))) continue;
      const edge = { fromPersonId: link.from, toPersonId: link.to, type: link.type };
      assertNoCycle(edges, edge);
      seen.add(linkKey(link));
      edges.push(edge);
      fresh.push(link);
    }
    if (fresh.length) await addTreeLinks(userId, familyId, fresh);
    return unionLinks(existing, fresh);
  }

  function viewFromGraph(
    familyId: string,
    canEdit: boolean,
    graph: { people: Map<string, PedigreePerson>; links: TreeLink[] },
    rootPersonId: string,
  ): PedigreeView {
    return presentPedigree(
      {
        familyId,
        rootPersonId,
        canEdit,
        people: [...graph.people.values()],
        links: graph.links,
        unplacedPersonIds: [],
      },
      rootPersonId,
    );
  }

  function rethrowEdit(error: unknown): never {
    if (error instanceof PedigreeEditError) {
      throw error.conflict ? new ConflictError(error.message) : new ValidationError(error.message);
    }
    throw error;
  }

  async function unlinkPerson(userId: string, familyId: string, personId: string) {
    await deleteTreeLinksForPerson(userId, familyId, personId);
    await deleteRelationshipsForPerson(userId, familyId, personId);
    await detachTreePerson(userId, familyId, personId);
  }

  return {
    async getPedigree(actor: Actor, familyRef: string, rootPersonId?: string | null): Promise<PedigreeView> {
      const startedAt = performance.now();
      try {
        const { family, canEdit } = await context(actor, familyRef, false);
        const graph = await loadGraph(actor, family.id, false);
        const current = await findCurrentPerson(requireUser(actor));
        const root = rootPersonId && graph.people.has(rootPersonId) ? rootPersonId : current && graph.people.has(current.id) ? current.id : [...graph.people.keys()][0];
        if (!root) throw new NotFoundError("No people are available for this tree");
        metric("pedigree.read", 1, { outcome: "success" });
        return viewFromGraph(family.id, canEdit, graph, root);
      } catch (error) {
        metric("pedigree.read", 1, { outcome: "error" });
        throw error;
      } finally {
        metric("pedigree.read.duration_ms", performance.now() - startedAt);
      }
    },

    async describeRelation(actor: Actor, familyRef: string, fromPersonId: string, toPersonId: string): Promise<PedigreeRelation> {
      const view = await this.getPedigree(actor, familyRef, fromPersonId);
      const from = view.people.find((person) => person.personId === fromPersonId);
      const to = view.people.find((person) => person.personId === toPersonId);
      if (!from || !to) throw new NotFoundError("Person not found");
      const described = describeKinship(treeIndex(view.links), fromPersonId, toPersonId, to.sex ?? "", (id) => view.people.find((person) => person.personId === id)?.displayName ?? "");
      return { fromPersonId, toPersonId, label: described.label, group: described.group };
    },

    async addRelative(actor: Actor, familyRef: string, input: AddRelativeInput): Promise<{ personId: string; pedigree: PedigreeView }> {
      const startedAt = performance.now();
      try {
        const { userId, family, canEdit } = await context(actor, familyRef, true);
        if (!RELATIONS.has(input.relation)) throw new ValidationError("Choose parent, spouse, child, or sibling");
        const graph = await loadGraph(actor, family.id, true);
        ensureKnown(graph.people, input.targetPersonId);
        await attachTreePerson(userId, family.id, input.targetPersonId);
        let personId = input.personId?.trim() || "";
        let contactId = "";
        let household = false;
        if (personId) {
          ensureKnown(graph.people, personId);
          household = Boolean(graph.people.get(personId)?.household);
        } else {
          const givenName = input.givenName?.trim() ?? "";
          if (!givenName) throw new ValidationError("Given name is required");
          const destination = input.destination ?? "directory";
          const targetIsMember = graph.members.some((member) => member.personId === input.targetPersonId);
          const householdOk =
            HOUSEHOLD_DESTINATIONS.has(destination) &&
            targetIsMember &&
            (input.relation === "spouse" || input.relation === "child" || input.relation === "sibling");
          if (householdOk) {
            const member = await families.addMember(actor, family.id, {
              givenName,
              familyName: input.familyName ?? "",
              middleName: input.middleName,
              suffix: input.suffix,
              maidenName: input.maidenName,
              kinship: destination,
              birthDate: input.birthDate,
              sex: input.sex,
            });
            personId = member.personId;
            household = true;
            graph.people.set(personId, pedigreePersonFrom(member.person, { household: true, living: member.person.living }));
          } else {
            const contact = await extendedFamily.createContact(actor, family.id, {
              givenName,
              familyName: input.familyName,
              middleName: input.middleName,
              suffix: input.suffix,
              maidenName: input.maidenName,
              birthDate: input.birthDate,
              sex: input.sex,
              relationship: "other",
              deceased: input.living === false,
            });
            personId = contact.personId;
            contactId = contact.id;
            graph.people.set(
              personId,
              pedigreePersonFrom(contact.person, {
                household: false,
                living: contact.person.living && !contact.deceased,
                displayName: householdName(contact.person, contact.person.displayName || "Family member"),
              }),
            );
          }
        }

        let next: TreeLink[] = [];
        try {
          next = planRelativeLinks(graph.links, input, personId);
        } catch (error) {
          rethrowEdit(error);
        }
        await attachTreePerson(userId, family.id, personId);
        const links = await writeLinks(userId, family.id, graph.links, next);
        graph.links = links;
        const created = graph.people.get(personId);
        if (created && !household) {
          const labels = graph.members
            .map((member) => {
              const described = describeRelation(treeIndex(links), member.personId, personId, created.sex ?? "");
              return described
                ? { memberPersonId: member.personId, relationship: described.label, relatedThrough: "" }
                : null;
            })
            .filter((row): row is { memberPersonId: string; relationship: string; relatedThrough: string } => Boolean(row));
          const contact = contactId
            ? { id: contactId }
            : graph.contacts.find((item) => item.personId === personId);
          if (contact && labels.length) {
            await extendedFamily.updateContact(actor, family.id, contact.id, {
              relationship: labels[0]?.relationship === "Dad" || labels[0]?.relationship === "Mom" || labels[0]?.relationship === "Parent" ? "parents" : "other",
              relationships: labels,
            });
          }
        }
        metric("pedigree.relative_added", 1, { outcome: "success", relation: input.relation });
        return { personId, pedigree: viewFromGraph(family.id, canEdit, graph, input.targetPersonId) };
      } catch (error) {
        metric("pedigree.relative_added", 1, { outcome: "error", relation: input.relation });
        throw error;
      } finally {
        metric("pedigree.relative_added.duration_ms", performance.now() - startedAt);
      }
    },

    async linkExisting(actor: Actor, familyRef: string, input: LinkExistingInput): Promise<PedigreeView> {
      const { userId, family, canEdit } = await context(actor, familyRef, true);
      const graph = await loadGraph(actor, family.id, true);
      ensureKnown(graph.people, input.fromPersonId);
      ensureKnown(graph.people, input.toPersonId);
      if (input.type !== "parent_child" && input.type !== "couple") throw new ValidationError("Choose a parent or spouse link");
      if (input.type === "parent_child" && treeIndex(graph.links).parents(input.toPersonId).length >= 2) {
        throw new ConflictError("This person already has two parents");
      }
      await attachTreePerson(userId, family.id, input.fromPersonId);
      await attachTreePerson(userId, family.id, input.toPersonId);
      graph.links = await writeLinks(userId, family.id, graph.links, [
        canonicalLink({
          from: input.fromPersonId,
          to: input.toPersonId,
          type: input.type,
          subtype: input.subtype ?? defaultSubtype(input.type),
        }),
      ]);
      return viewFromGraph(family.id, canEdit, graph, input.toPersonId);
    },

    async removeFromTree(actor: Actor, familyRef: string, personId: string): Promise<PedigreeView> {
      const { userId, family, canEdit } = await context(actor, familyRef, true);
      const graph = await loadGraph(actor, family.id, true);
      ensureKnown(graph.people, personId);
      const current = await findCurrentPerson(userId);
      if (current?.id === personId) throw new ValidationError("You cannot remove yourself from the tree");
      await unlinkPerson(userId, family.id, personId);
      graph.links = graph.links.filter((link) => link.from !== personId && link.to !== personId);
      const root = graph.people.has(current?.id ?? "") ? current!.id : [...graph.people.keys()][0];
      if (!root) throw new NotFoundError("No people are available for this tree");
      return viewFromGraph(family.id, canEdit, graph, root);
    },

    async deleteFromTree(actor: Actor, familyRef: string, personId: string): Promise<PedigreeView> {
      const { userId, family, canEdit } = await context(actor, familyRef, true);
      const graph = await loadGraph(actor, family.id, true);
      ensureKnown(graph.people, personId);
      const current = await findCurrentPerson(userId);
      if (current?.id === personId) throw new ValidationError("You cannot delete yourself");
      const member = graph.members.find((item) => item.personId === personId);
      const contact = graph.contacts.find((item) => item.personId === personId);
      if (member?.person.userId || contact?.person.userId) {
        throw new ValidationError("Claimed accounts stay in the family. Remove them from the tree instead.");
      }
      await unlinkPerson(userId, family.id, personId);
      if (member) await families.removeMember(actor, family.id, personId);
      if (contact) await extendedFamily.removeContact(actor, family.id, contact.id);
      graph.people.delete(personId);
      graph.links = graph.links.filter((link) => link.from !== personId && link.to !== personId);
      const root =
        current && graph.people.has(current.id) ? current.id : [...graph.people.keys()][0];
      if (!root) throw new NotFoundError("No people are available for this tree");
      return viewFromGraph(family.id, canEdit, graph, root);
    },

    async moveRelative(actor: Actor, familyRef: string, input: MoveRelativeInput): Promise<PedigreeView> {
      const { userId, family, canEdit } = await context(actor, familyRef, true);
      if (!RELATIONS.has(input.relation)) throw new ValidationError("Choose parent, spouse, child, or sibling");
      const graph = await loadGraph(actor, family.id, true);
      ensureKnown(graph.people, input.personId);
      ensureKnown(graph.people, input.targetPersonId);
      if (input.personId === input.targetPersonId) throw new ValidationError("A person cannot be linked to themselves");
      const remaining = graph.links.filter((link) => link.from !== input.personId && link.to !== input.personId);
      let next: TreeLink[] = [];
      try {
        next = planRelativeLinks(remaining, {
          targetPersonId: input.targetPersonId,
          relation: input.relation,
          personId: input.personId,
          otherParentId: input.otherParentId,
        }, input.personId);
      } catch (error) {
        rethrowEdit(error);
      }
      await unlinkPerson(userId, family.id, input.personId);
      await attachTreePerson(userId, family.id, input.personId);
      await attachTreePerson(userId, family.id, input.targetPersonId);
      graph.links = await writeLinks(userId, family.id, remaining, next);
      return viewFromGraph(family.id, canEdit, graph, input.targetPersonId);
    },
  };
}

export type PedigreeService = ReturnType<typeof createPedigreeService>;
