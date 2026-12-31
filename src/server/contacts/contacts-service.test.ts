import type { Address } from "@/lib/addresses";
import type { Actor } from "@/server/auth/actor";
import { createContactsService } from "@/server/contacts/contacts-service";
import * as records from "@/server/db/contact-records";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

jest.mock("../db/contact-records");
jest.mock("../db/extended-family-records", () => ({
  findExtendedFamilyContactByPerson: jest.fn(async () => null),
  listExtendedFamilyContacts: jest.fn(async () => []),
}));
jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(async () => ({ id: "family_1", name: "Lovelace", slug: "lovelace" })),
  getDefaultFamilyForUser: jest.fn(async () => ({ id: "family_1", name: "Lovelace", slug: "lovelace", default: true })),
  getFamilyForUser: jest.fn(),
  getMembership: jest.fn(),
  getMembershipForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
}));
jest.mock("../db/profile-records", () => ({
  findCurrentPerson: jest.fn(async () => ({ id: "person_owner", email: "owner@example.com" })),
}));

const actor: Actor = { tenantId: "t1", userId: "user_owner", method: "jwt" };
const service = createContactsService();
const db = jest.mocked(records);
const familyRecords = jest.requireMock("../db/family-records") as {
  getMembershipForUser: jest.Mock;
  listFamilyMembers: jest.Mock;
  getMembership: jest.Mock;
};
const directoryRecords = jest.requireMock("../db/extended-family-records") as {
  findExtendedFamilyContactByPerson: jest.Mock;
  listExtendedFamilyContacts: jest.Mock;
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

beforeEach(() => {
  jest.clearAllMocks();
  familyRecords.getMembershipForUser.mockResolvedValue(owner);
  familyRecords.listFamilyMembers.mockResolvedValue([owner]);
  familyRecords.getMembership.mockResolvedValue(null);
  directoryRecords.findExtendedFamilyContactByPerson.mockResolvedValue(null);
  directoryRecords.listExtendedFamilyContacts.mockResolvedValue([]);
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
    familyRecords.listFamilyMembers.mockResolvedValue([
      owner,
      { ...owner, personId: "person_dad", person: { ...owner.person, id: "person_dad" } },
    ]);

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

  it("lets an editor add an address to an unclaimed directory person", async () => {
    directoryRecords.findExtendedFamilyContactByPerson.mockResolvedValue({
      personId: "person_directory",
      person: { id: "person_directory", userId: null },
    });
    db.listAddresses.mockResolvedValue([]);
    db.createAddress.mockImplementation(async (_user, personId, draft) => ({
      id: "addr_dir",
      personId,
      people: [],
      createdAt: "",
      updatedAt: "",
      ...draft,
    }));

    const saved = await service.createPersonAddress(actor, "family_1", "person_directory", {
      label: "Home",
      line1: "12 Verify Lane",
      city: "Salt Lake City",
      region: "UT",
      postalCode: "84101",
      country: "United States",
    });

    expect(saved.personId).toBe("person_directory");
    expect(db.createAddress).toHaveBeenCalled();
  });

  it("blocks a viewer from changing a directory person's address", async () => {
    familyRecords.getMembershipForUser.mockResolvedValue({ ...owner, accessRole: "viewer" });
    directoryRecords.findExtendedFamilyContactByPerson.mockResolvedValue({
      personId: "person_directory",
      person: { id: "person_directory", userId: null },
    });

    await expect(
      service.createPersonAddress(actor, "family_1", "person_directory", {
        label: "Home",
        line1: "12 Verify Lane",
        city: "Salt Lake City",
        region: "UT",
        postalCode: "84101",
        country: "United States",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
