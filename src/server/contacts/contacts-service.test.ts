import type { Address } from "@/lib/addresses";
import type { Actor } from "@/server/auth/actor";
import { createContactsService } from "@/server/contacts/contacts-service";
import type { EmergencyContact } from "@/server/contacts/types";
import * as records from "@/server/db/contact-records";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

jest.mock("../db/contact-records");
jest.mock("../db/connection-records", () => ({
  getPersonMembership: jest.fn(async () => null),
}));
jest.mock("../db/family-records", () => ({
  addMembershipRecord: jest.fn(),
  createInviteRecord: jest.fn(),
  createPersonRecord: jest.fn(),
  findFamilyForUser: jest.fn(async () => ({ id: "family_1", name: "Lovelace", slug: "lovelace" })),
  findPendingInvite: jest.fn(async () => null),
  findPersonById: jest.fn(),
  getDefaultFamilyForUser: jest.fn(async () => ({ id: "family_1", name: "Lovelace", slug: "lovelace", default: true })),
  getFamilyForUser: jest.fn(),
  getMembership: jest.fn(),
  getMembershipForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
  updatePersonDetailsRecord: jest.fn(),
}));
jest.mock("../db/profile-records", () => ({
  findCurrentPerson: jest.fn(async () => ({ id: "person_owner", email: "owner@example.com" })),
  findPersonByEmail: jest.fn(async () => null),
  findUserByEmail: jest.fn(async () => null),
  ensurePersonForUser: jest.fn(),
}));
jest.mock("../email/invite-email", () => ({
  sendFamilyInviteEmail: jest.fn(),
}));

const actor: Actor = { tenantId: "t1", userId: "user_owner", method: "jwt" };
const service = createContactsService();
const db = jest.mocked(records);
const familyRecords = jest.requireMock("../db/family-records") as {
  getMembershipForUser: jest.Mock;
  listFamilyMembers: jest.Mock;
  createPersonRecord: jest.Mock;
  getMembership: jest.Mock;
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

const mom = owner;
const dad = {
  ...owner,
  id: "fmem_dad",
  personId: "person_dad",
  kinship: "father",
  person: { ...owner.person, id: "person_dad", givenName: "Alan", familyTitle: "Dad" },
};

function contact(overrides: Partial<EmergencyContact> = {}): EmergencyContact {
  return {
    id: "emc_1",
    familyId: "family_1",
    personId: "person_grandpa",
    priority: "primary",
    notes: "",
    member: false,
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
  familyRecords.listFamilyMembers.mockResolvedValue([mom, dad]);
  familyRecords.getMembership.mockResolvedValue(null);
  familyRecords.createPersonRecord.mockResolvedValue(contact().person);
  db.findEmergencyContactByPriority.mockResolvedValue(null);
  db.findEmergencyContactByPerson.mockResolvedValue(null);
  db.createEmergencyContactRecord.mockResolvedValue(contact());
  db.findEmergencyContact.mockResolvedValue(contact());
  db.replaceEmergencyContactRelationships.mockResolvedValue();
  db.listEmergencyContacts.mockResolvedValue([]);
});

describe("emergency contacts", () => {
  it("lets an owner add a primary contact related to a member", async () => {
    db.findEmergencyContact.mockResolvedValue(
      contact({
        relationships: [
          {
            id: "emr_1",
            memberPersonId: "person_owner",
            memberName: "Mom",
            relationship: "Dad",
            label: "Mom's Dad",
          },
        ],
      }),
    );

    const created = await service.createContact(actor, "family_1", {
      priority: "primary",
      givenName: "George",
      familyName: "Lovelace",
      phone: "555-0100",
      email: "grandpa@example.com",
      relationships: [{ memberPersonId: "person_owner", relationship: "Dad" }],
    });

    expect(familyRecords.createPersonRecord).toHaveBeenCalled();
    expect(db.replaceEmergencyContactRelationships).toHaveBeenCalledWith("user_owner", "family_1", "emc_1", [
      { memberPersonId: "person_owner", relationship: "Dad" },
    ]);
    expect(created.relationships[0]?.label).toBe("Mom's Dad");
  });

  it("rejects a second primary contact", async () => {
    db.findEmergencyContactByPriority.mockResolvedValue(contact());
    await expect(
      service.createContact(actor, "family_1", { priority: "primary", givenName: "Other" }),
    ).rejects.toThrow("already has a primary");
  });

  it("blocks non-owners from adding contacts", async () => {
    familyRecords.getMembershipForUser.mockResolvedValue({ ...owner, accessRole: "editor" });
    await expect(
      service.createContact(actor, "family_1", { priority: "primary", givenName: "George" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets an owner add more than one alternate contact", async () => {
    db.findEmergencyContactByPriority.mockResolvedValue(contact({ priority: "alternate" }));
    db.createEmergencyContactRecord.mockResolvedValue(contact({ id: "emc_2", priority: "alternate" }));
    db.findEmergencyContact.mockResolvedValue(contact({ id: "emc_2", priority: "alternate" }));

    const created = await service.createContact(actor, "family_1", {
      priority: "alternate",
      givenName: "Byron",
    });

    expect(db.findEmergencyContactByPriority).not.toHaveBeenCalled();
    expect(created.priority).toBe("alternate");
  });
});

describe("addresses", () => {
  it("makes the first address primary", async () => {
    db.listAddresses.mockResolvedValue([]);
    db.createAddress.mockImplementation(async (_user, personId, draft) => ({
      id: "addr_1",
      personId,
      people: [],
      createdAt: "",
      updatedAt: "",
      ...draft,
    }));

    const saved = await service.createOwnAddress(actor, {
      label: "Home",
      line1: "1 Main St",
      city: "Provo",
      region: "UT",
      postalCode: "84601",
      country: "United States",
    });

    expect(saved.isPrimary).toBe(true);
  });

  it("requires address fields", async () => {
    db.listAddresses.mockResolvedValue([]);
    await expect(service.createOwnAddress(actor, { label: "Home" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("promotes another address when the primary is deleted", async () => {
    const primary: Address = {
      id: "addr_1",
      personId: "person_owner",
      label: "Home",
      line1: "1 Main St",
      line2: "",
      city: "Provo",
      region: "UT",
      postalCode: "84601",
      country: "United States",
      isPrimary: true,
      people: [],
      createdAt: "",
      updatedAt: "",
    };
    db.findAddress.mockResolvedValue(primary);
    db.deleteAddress.mockResolvedValue(true);
    db.promotePrimaryAddress.mockResolvedValue();

    await service.removeOwnAddress(actor, "addr_1");
    expect(db.promotePrimaryAddress).toHaveBeenCalledWith("user_owner", "person_owner", "family_1");
  });

  it("connects a person to an existing family address", async () => {
    db.listAddresses.mockResolvedValue([]);
    db.linkAddress.mockResolvedValue({
      id: "addr_home",
      personId: "person_owner",
      label: "Home",
      line1: "1 Main St",
      line2: "",
      city: "Provo",
      region: "UT",
      postalCode: "84601",
      country: "United States",
      isPrimary: true,
      people: [
        { personId: "person_owner", name: "Ada" },
        { personId: "person_dad", name: "Alan" },
      ],
      createdAt: "",
      updatedAt: "",
    });

    const saved = await service.createOwnAddress(actor, { addressId: "addr_home", personIds: ["person_dad"] });
    expect(db.linkAddress).toHaveBeenCalledWith(
      "user_owner",
      "person_owner",
      "addr_home",
      true,
      "family_1",
      ["person_dad"],
    );
    expect(saved.people).toHaveLength(2);
  });
});
