import type { Actor } from "@/server/auth/actor";
import { createPedigreeService } from "@/server/pedigree/pedigree-service";
import type { FamilyService } from "@/server/family/family-service";
import type { ExtendedFamilyService } from "@/server/extended-family/extended-family-service";
import { ForbiddenError } from "@/server/tenancy/errors";

jest.mock("../db/contact-transfer-records", () => ({
  listTreeLinks: jest.fn(async () => [{ from: "stephen", to: "jason", type: "parent_child", subtype: "biological" }]),
  addTreeLinks: jest.fn(async () => undefined),
  listTreeDetachments: jest.fn(async () => []),
  deleteTreeLinksForPerson: jest.fn(async () => undefined),
  detachTreePerson: jest.fn(async () => undefined),
  attachTreePerson: jest.fn(async () => undefined),
}));

jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(async () => ({ id: "family_1", name: "Lovelace", slug: "lovelace" })),
  getFamilyForUser: jest.fn(),
  getMembershipForUser: jest.fn(),
  listRelationshipsForFamily: jest.fn(async () => [
    { fromPersonId: "jason", toPersonId: "naomi", type: "couple", subtype: "married" },
    { fromPersonId: "jason", toPersonId: "cambry", type: "parent_child", subtype: "biological" },
  ]),
  deleteRelationshipsForPerson: jest.fn(async () => undefined),
}));

jest.mock("../db/profile-records", () => ({
  findCurrentPerson: jest.fn(async () => ({ id: "jason" })),
}));

jest.mock("../privacy/fields-service", () => ({
  createFieldsService: () => ({
    visibleImages: async () => new Map(),
    profileColors: async () => new Map(),
  }),
}));

const actor: Actor = { tenantId: "t1", userId: "user_jason", method: "jwt" };
const familyRecords = jest.requireMock("../db/family-records") as { getMembershipForUser: jest.Mock };
const treeRecords = jest.requireMock("../db/contact-transfer-records") as { addTreeLinks: jest.Mock };

const person = (id: string, givenName: string, household: boolean) => ({
  id,
  userId: household ? `user_${id}` : null,
  email: null,
  username: null,
  slug: id,
  altEmail: "",
  givenName,
  middleName: "",
  familyName: "Baddley",
  displayName: givenName,
  birthDate: null,
  sex: "Male",
  phone: "",
  living: true,
});

const members = [
  { id: "m1", familyId: "family_1", personId: "jason", kinship: "spouse", accessRole: "owner", invitedByUserId: null, pendingInvite: false, person: person("jason", "Jason", true) },
  { id: "m2", familyId: "family_1", personId: "naomi", kinship: "spouse", accessRole: "editor", invitedByUserId: null, pendingInvite: false, person: person("naomi", "Naomi", true) },
  { id: "m3", familyId: "family_1", personId: "cambry", kinship: "child", accessRole: "viewer", invitedByUserId: null, pendingInvite: false, person: person("cambry", "Cambry", true) },
];

const contacts = [
  {
    id: "efc_1",
    familyId: "family_1",
    personId: "stephen",
    relationship: "parents",
    emergencyPriority: "none",
    notes: "",
    person: person("stephen", "Stephen", false),
    member: false,
    otherFamilyId: null,
    connected: false,
    pendingInvite: false,
    relationships: [],
    addresses: [],
    createdAt: "",
    updatedAt: "",
  },
];

const addMember = jest.fn(async (_actor, _family, input: { givenName: string }) => ({
  ...members[2],
  personId: "new_child",
  person: person("new_child", input.givenName, true),
}));
const createContact = jest.fn(async (_actor, _family, input: { givenName?: string }) => ({
  ...contacts[0],
  id: "efc_new",
  personId: "new_parent",
  person: person("new_parent", input.givenName ?? "Pat", false),
}));
const updateContact = jest.fn(async () => contacts[0]);

const removeMember = jest.fn(async () => undefined);
const removeContact = jest.fn(async () => undefined);
const families = {
  listMembers: jest.fn(async () => members),
  addMember,
  removeMember,
} as unknown as FamilyService;
const extended = {
  listContacts: jest.fn(async () => contacts),
  createContact,
  updateContact,
  removeContact,
} as unknown as ExtendedFamilyService;

const service = createPedigreeService(families, extended);

describe("pedigree service", () => {
  beforeEach(() => {
    familyRecords.getMembershipForUser.mockResolvedValue({
      kinship: "spouse",
      accessRole: "owner",
      person: { username: null },
    });
    addMember.mockClear();
    createContact.mockClear();
    treeRecords.addTreeLinks.mockClear();
  });

  it("returns a home-person pedigree with household and imported links", async () => {
    const view = await service.getPedigree(actor, "lovelace");
    expect(view.rootPersonId).toBe("jason");
    expect(view.people.map((item) => item.personId).sort()).toEqual(["cambry", "jason", "naomi", "stephen"]);
    expect(view.links.some((link) => link.from === "stephen" && link.to === "jason")).toBe(true);
    expect(view.people.find((item) => item.personId === "stephen")?.relation).toBe("Dad");
  });

  it("adds a parent to extended family", async () => {
    await service.addRelative(actor, "lovelace", {
      targetPersonId: "jason",
      relation: "parent",
      givenName: "Ralph",
      familyName: "Baddley",
      sex: "Male",
    });
    expect(createContact).toHaveBeenCalled();
    expect(addMember).not.toHaveBeenCalled();
    expect(treeRecords.addTreeLinks).toHaveBeenCalled();
  });

  it("adds a household child when asked", async () => {
    await service.addRelative(actor, "lovelace", {
      targetPersonId: "jason",
      relation: "child",
      destination: "child",
      givenName: "Maya",
      familyName: "Baddley",
    });
    expect(addMember).toHaveBeenCalled();
  });

  it("refuses edits from a viewer", async () => {
    familyRecords.getMembershipForUser.mockResolvedValue({
      kinship: "spouse",
      accessRole: "viewer",
      person: { username: null },
    });
    await expect(
      service.addRelative(actor, "lovelace", { targetPersonId: "jason", relation: "parent", givenName: "Ralph" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("removes a mistaken relative from the tree without deleting them", async () => {
    const view = await service.removeFromTree(actor, "lovelace", "stephen");
    expect(view.people.some((person) => person.personId === "stephen")).toBe(true);
    expect(view.links.some((link) => link.from === "stephen" || link.to === "stephen")).toBe(false);
    expect(view.unplacedPersonIds).toContain("stephen");
  });

  it("moves a person to a corrected relationship", async () => {
    const view = await service.moveRelative(actor, "lovelace", {
      personId: "stephen",
      targetPersonId: "jason",
      relation: "spouse",
    });
    expect(view.links.some((link) => link.type === "couple" && [link.from, link.to].includes("stephen"))).toBe(true);
    expect(view.links.some((link) => link.from === "stephen" && link.to === "jason" && link.type === "parent_child")).toBe(false);
  });

  it("deletes an unclaimed tree person", async () => {
    await service.deleteFromTree(actor, "lovelace", "stephen");
    expect(removeContact).toHaveBeenCalledWith(actor, "family_1", "efc_1");
  });

  it("refuses to delete a claimed account", async () => {
    await expect(service.deleteFromTree(actor, "lovelace", "naomi")).rejects.toThrow("Claimed accounts stay in the family");
  });
});
