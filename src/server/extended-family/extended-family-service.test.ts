import type { Actor } from "@/server/auth/actor";
import { createExtendedFamilyService } from "@/server/extended-family/extended-family-service";
import type { ExtendedFamilyContact } from "@/server/extended-family/types";
import * as records from "@/server/db/extended-family-records";
import { ForbiddenError } from "@/server/tenancy/errors";
import type { FamilyService } from "@/server/family/family-service";

jest.mock("../db/extended-family-records");
jest.mock("../db/connection-records", () => ({
  getPersonMembership: jest.fn(async () => null),
}));
jest.mock("../db/family-records", () => ({
  createPersonRecord: jest.fn(),
  findFamilyForUser: jest.fn(async () => ({ id: "family_1", name: "Lovelace", slug: "lovelace" })),
  findPersonById: jest.fn(),
  getFamilyForUser: jest.fn(),
  getMembership: jest.fn(),
  getMembershipForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
  updatePersonDetailsRecord: jest.fn(),
}));
jest.mock("../db/profile-records", () => ({
  findPersonByEmail: jest.fn(async () => null),
  findUserByEmail: jest.fn(async () => null),
  ensurePersonForUser: jest.fn(),
}));

const actor: Actor = { tenantId: "t1", userId: "user_owner", method: "jwt" };
const inviteConnection = jest.fn(async () => ({ id: "conn_1" }));
const service = createExtendedFamilyService({ inviteConnection } as unknown as FamilyService);
const db = jest.mocked(records);
const familyRecords = jest.requireMock("../db/family-records") as {
  getMembershipForUser: jest.Mock;
  listFamilyMembers: jest.Mock;
  createPersonRecord: jest.Mock;
  getMembership: jest.Mock;
};
const connections = jest.requireMock("../db/connection-records") as {
  getPersonMembership: jest.Mock;
};

const owner = {
  id: "fmem_owner",
  familyId: "family_1",
  personId: "person_owner",
  kinship: "mother",
  accessRole: "owner",
  invitedByUserId: null,
  pendingInvite: false,
  person: {
    id: "person_owner",
    userId: "user_owner",
    email: "owner@example.com",
    givenName: "Ada",
    familyTitle: "Mom",
    displayName: "Ada",
  },
};

function contact(overrides: Partial<ExtendedFamilyContact> = {}): ExtendedFamilyContact {
  return {
    id: "efc_1",
    familyId: "family_1",
    personId: "person_grandpa",
    relationship: "grandparents",
    emergencyPriority: "none",
    notes: "",
    member: false,
    otherFamilyId: null,
    connected: false,
    pendingInvite: false,
    relationships: [],
    addresses: [],
    createdAt: "",
    updatedAt: "",
    person: {
      id: "person_grandpa",
      userId: null,
      email: "grandpa@example.com",
      username: null,
      slug: "grandpa",
      altEmail: "",
      givenName: "George",
      middleName: "",
      familyName: "Lovelace",
      preferredName: "",
      familyTitle: "",
      profileColor: null,
      displayName: "George Lovelace",
      birthDate: null,
      sex: null,
      phone: "555-0100",
      living: true,
    },
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  familyRecords.getMembershipForUser.mockResolvedValue(owner);
  familyRecords.listFamilyMembers.mockResolvedValue([owner]);
  familyRecords.getMembership.mockResolvedValue(null);
  familyRecords.createPersonRecord.mockResolvedValue(contact().person);
  connections.getPersonMembership.mockResolvedValue(null);
  db.findExtendedFamilyContactByEmergencyPriority.mockResolvedValue(null);
  db.findExtendedFamilyContactByPerson.mockResolvedValue(null);
  db.createExtendedFamilyContactRecord.mockResolvedValue(contact());
  db.findExtendedFamilyContact.mockResolvedValue(contact());
  db.replaceExtendedFamilyContactRelationships.mockResolvedValue();
  db.listExtendedFamilyContacts.mockResolvedValue([]);
});

describe("extended family directory", () => {
  it("lets an editor add a person with optional details", async () => {
    familyRecords.getMembershipForUser.mockResolvedValue({ ...owner, accessRole: "editor" });
    db.findExtendedFamilyContact.mockResolvedValue(
      contact({
        relationships: [
          {
            id: "efr_1",
            memberPersonId: "person_owner",
            memberName: "Mom",
            relationship: "Dad",
            relatedThrough: "",
            label: "Mom's Dad",
          },
        ],
      }),
    );

    const created = await service.createContact(actor, "family_1", {
      givenName: "George",
      familyName: "Lovelace",
      phone: "555-0100",
      email: "grandpa@example.com",
      relationship: "grandparents",
      relationships: [{ memberPersonId: "person_owner", relationship: "Dad" }],
    });

    expect(familyRecords.createPersonRecord).toHaveBeenCalled();
    expect(db.createExtendedFamilyContactRecord).toHaveBeenCalledWith(
      "user_owner",
      "family_1",
      expect.objectContaining({ emergencyPriority: "none", relationship: "grandparents" }),
    );
    expect(created.relationships[0]?.label).toBe("Mom's Dad");
  });

  it("saves a suffix, maiden name, and related-through connection", async () => {
    familyRecords.listFamilyMembers.mockResolvedValue([
      owner,
      { ...owner, id: "fmem_jason", personId: "person_jason", person: { ...owner.person, id: "person_jason", givenName: "Jason" } },
    ]);
    db.findExtendedFamilyContact.mockResolvedValue(
      contact({
        relationships: [
          {
            id: "efr_2",
            memberPersonId: "person_jason",
            memberName: "Jason",
            relationship: "Niece",
            relatedThrough: "Sister",
            label: "Jason's Niece through Sister",
          },
        ],
      }),
    );

    await service.createContact(actor, "family_1", {
      givenName: "Brooke",
      familyName: "Bromley",
      suffix: "Jr.",
      maidenName: "Lee",
      relationships: [{ memberPersonId: "person_jason", relationship: "Niece", relatedThrough: "Sister" }],
    });

    expect(familyRecords.createPersonRecord).toHaveBeenCalledWith(
      "user_owner",
      "family_1",
      expect.objectContaining({ givenName: "Brooke", suffix: "Jr.", maidenName: "Lee" }),
    );
    expect(db.replaceExtendedFamilyContactRelationships).toHaveBeenCalledWith("user_owner", "family_1", "efc_1", [
      { memberPersonId: "person_jason", relationship: "Niece", relatedThrough: "Sister" },
    ]);
  });

  it("rejects a second primary emergency contact", async () => {
    db.findExtendedFamilyContactByEmergencyPriority.mockResolvedValue(contact({ emergencyPriority: "primary" }));
    await expect(
      service.createContact(actor, "family_1", {
        givenName: "Other",
        emergencyPriority: "primary",
      }),
    ).rejects.toThrow("already has a primary");
  });

  it("lets a family add more than one alternate emergency contact", async () => {
    db.findExtendedFamilyContactByEmergencyPriority.mockResolvedValue(contact({ emergencyPriority: "alternate" }));
    db.createExtendedFamilyContactRecord.mockResolvedValue(contact({ id: "efc_2", emergencyPriority: "alternate" }));
    db.findExtendedFamilyContact.mockResolvedValue(contact({ id: "efc_2", emergencyPriority: "alternate" }));

    const created = await service.createContact(actor, "family_1", {
      givenName: "Byron",
      emergencyPriority: "alternate",
    });

    expect(db.findExtendedFamilyContactByEmergencyPriority).not.toHaveBeenCalled();
    expect(created.emergencyPriority).toBe("alternate");
  });

  it("blocks viewers from adding people", async () => {
    familyRecords.getMembershipForUser.mockResolvedValue({ ...owner, accessRole: "viewer" });
    await expect(service.createContact(actor, "family_1", { givenName: "George" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("invites a person with no household by email", async () => {
    await service.inviteContact(actor, "family_1", "efc_1");
    expect(inviteConnection).toHaveBeenCalledWith(actor, "family_1", {
      email: "grandpa@example.com",
      relationship: "grandparents",
    });
  });

  it("attaches an existing household when the person already has a family", async () => {
    connections.getPersonMembership.mockResolvedValue({ familyId: "family_2", kinship: "other", accessRole: "owner" });
    db.findExtendedFamilyContact.mockResolvedValue(contact({ otherFamilyId: "family_2" }));
    await service.inviteContact(actor, "family_1", "efc_1");
    expect(inviteConnection).toHaveBeenCalledWith(actor, "family_1", {
      email: "grandpa@example.com",
      relationship: "grandparents",
    });
  });

  it("does not invite a household member to connect", async () => {
    db.findExtendedFamilyContact.mockResolvedValue(contact({ member: true }));
    await expect(service.inviteContact(actor, "family_1", "efc_1")).rejects.toThrow("already in this family");
    expect(inviteConnection).not.toHaveBeenCalled();
  });
});
