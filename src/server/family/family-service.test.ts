import type { Actor } from "@/server/auth/actor";
import { createFamilyService } from "@/server/family/family-service";
import type { FamilyMember } from "@/server/family/types";
import type { Person } from "@/server/profile/types";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/tenancy/errors";
import {
  addMembershipRecord,
  createFamilyRecord,
  createInviteRecord,
  createPersonRecord,
  findFamilyForUser,
  findPendingInvite,
  getDefaultFamilyForUser,
  getMembership,
  getMembershipByIdOrSlug,
  getMembershipForUser,
  listAllParentChild,
  listFamiliesForUser,
  listFamilyMembers,
  setDefaultFamilyForUser,
} from "@/server/db/family-records";
import {
  ensurePersonForUser,
  findCurrentPerson,
  findPersonByEmail,
  findUserByEmail,
  updateProfile,
} from "@/server/db/profile-records";
import {
  createConnectionRecord,
  findFamilyPreviewBySlug,
  getConnectionForUser,
  getPersonMembership,
  leaveHouseholdRecord,
  listConnectionsForFamily,
  updateConnectionStatus,
} from "@/server/db/connection-records";
import { createChildOnMuAuth, parentEmailForUser } from "@/server/auth/mu-auth-child";
import { setMuAuthChildPassword } from "@/server/auth/mu-auth-credentials";
import { updatePersonDetailsRecord } from "@/server/db/family-records";
import { addClaimedMemberToFamilyConversation, ensureFamilyConversation } from "@/server/db/chat-records";
import { sendFamilyInviteEmail } from "@/server/email/invite-email";

jest.mock("../privacy/fields-service", () => ({
  redactMemberPerson: async (_actor: unknown, member: unknown) => member,
  redactMemberSuffixAndMaidenName: async (_userId: string, members: unknown) => members,
  createFieldsService: () => ({
    inheritTemplatesForChild: jest.fn(),
    visiblePerson: jest.fn(),
  }),
}));

jest.mock("../db/family-records", () => ({
  addMembershipRecord: jest.fn(),
  createFamilyRecord: jest.fn(),
  createInviteRecord: jest.fn(),
  createPersonRecord: jest.fn(),
  deleteFamilyRecord: jest.fn(),
  findFamilyForUser: jest.fn(),
  findPendingInvite: jest.fn(),
  findPersonById: jest.fn(),
  getDefaultFamilyForUser: jest.fn(),
  getFamilyForUser: jest.fn(),
  getMembership: jest.fn(),
  getMembershipByIdOrSlug: jest.fn(),
  getMembershipForUser: jest.fn(),
  listAllParentChild: jest.fn(async () => []),
  listFamiliesForPerson: jest.fn(async () => []),
  listFamiliesForUser: jest.fn(async () => []),
  listFamilyMembers: jest.fn(async () => []),
  listInvites: jest.fn(async () => []),
  listRelationshipsForFamily: jest.fn(async () => []),
  listRelationshipsForPerson: jest.fn(async () => []),
  removeMembershipRecord: jest.fn(),
  revokeInvite: jest.fn(),
  setDefaultFamilyForUser: jest.fn(),
  updateFamilyRecord: jest.fn(),
  updateMembershipRecord: jest.fn(),
  updatePersonDetailsRecord: jest.fn(),
  upsertRelationship: jest.fn(),
}));

jest.mock("../db/profile-records", () => ({
  findPersonForUser: jest.fn(),
  findCurrentPerson: jest.fn(),
  ensurePersonForUser: jest.fn(),
  findPersonByEmail: jest.fn(),
  findUserByEmail: jest.fn(),
  updateProfile: jest.fn(),
}));

jest.mock("../auth/mu-auth-child", () => ({
  createChildOnMuAuth: jest.fn(),
  parentEmailForUser: jest.fn(async () => "ada@example.com"),
}));

jest.mock("../auth/mu-auth-credentials", () => ({
  setMuAuthChildPassword: jest.fn(),
}));

jest.mock("../db/chat-records", () => ({
  addClaimedMemberToFamilyConversation: jest.fn(),
  ensureFamilyConversation: jest.fn(),
}));

jest.mock("../email/invite-email", () => ({
  sendFamilyInviteEmail: jest.fn(),
  sendFamilyConnectionInviteEmail: jest.fn(),
}));

jest.mock("../db/connection-records", () => ({
  countFamilyMembers: jest.fn(async () => 1),
  createConnectionInviteRecord: jest.fn(),
  createConnectionRecord: jest.fn(),
  findConnectionBetween: jest.fn(async () => null),
  findFamilyPreviewBySlug: jest.fn(),
  getConnectionForUser: jest.fn(),
  getPersonMembership: jest.fn(async () => null),
  leaveHouseholdRecord: jest.fn(async () => true),
  listConnectionInvites: jest.fn(async () => []),
  listConnectionsForFamily: jest.fn(async () => []),
  updateConnectionStatus: jest.fn(),
  attachPendingConnectionInvites: jest.fn(),
}));

const actor: Actor = { tenantId: "tenant_1", userId: "user_1", method: "session" };

function person(overrides: Partial<Person> = {}): Person {
  return {
    id: "person_1",
    userId: "user_1",
    email: "ada@example.com",
    username: null,
    slug: "ada-lovelace",
    givenName: "Ada",
    middleName: "",
    familyName: "Lovelace",
    displayName: "Ada Lovelace",
    birthDate: null,
    sex: null,
    phone: "",
    altEmail: "",
    living: true,
    ...overrides,
  };
}

function member(overrides: Partial<FamilyMember> = {}): FamilyMember {
  const nextPerson = overrides.person ?? person();
  return {
    id: "fmem_1",
    familyId: "family_1",
    personId: nextPerson.id,
    kinship: "mother",
    accessRole: "owner",
    invitedByUserId: null,
    pendingInvite: false,
    ...overrides,
    person: nextPerson,
  };
}

describe("family service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getMembershipForUser).mockResolvedValue(member());
    jest.mocked(findFamilyForUser).mockResolvedValue({
      id: "family_1",
      name: "Lovelace",
      slug: "lovelace",
      description: "",
      createdByUserId: "user_1",
      createdAt: "",
      updatedAt: "",
      default: true,
    });
    jest.mocked(getMembershipByIdOrSlug).mockImplementation(async (_userId, _familyId, personId) =>
      jest.mocked(getMembership)(_userId, _familyId, personId),
    );
    jest.mocked(listFamilyMembers).mockResolvedValue([member()]);
    jest.mocked(listFamiliesForUser).mockResolvedValue([]);
    jest.mocked(getPersonMembership).mockResolvedValue(null);
    jest.mocked(leaveHouseholdRecord).mockResolvedValue(true);
    jest.mocked(listConnectionsForFamily).mockResolvedValue([]);
    jest.mocked(listAllParentChild).mockResolvedValue([]);
    jest.mocked(addClaimedMemberToFamilyConversation).mockResolvedValue(undefined);
    jest.mocked(ensureFamilyConversation).mockResolvedValue("conv_1");
    jest.mocked(parentEmailForUser).mockResolvedValue("ada@example.com");
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_new") {
        return member({
          id: "fmem_new",
          personId: "person_new",
          kinship: "child",
          accessRole: "viewer",
          person: person({ id: "person_new", userId: null, email: null, givenName: "Byron", displayName: "Byron" }),
        });
      }
      return null;
    });
  });

  it("blocks a viewer from editing a family", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(member({ accessRole: "viewer" }));
    const families = createFamilyService();
    await expect(families.update(actor, "family_1", { name: "New" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("blocks an editor from editing family settings", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(member({ accessRole: "editor" }));
    const families = createFamilyService();
    await expect(families.update(actor, "family_1", { name: "New" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("creates a person and pending invite for an unknown email", async () => {
    jest.mocked(findPersonByEmail).mockResolvedValue(null);
    jest.mocked(findUserByEmail).mockResolvedValue(null);
    jest.mocked(createPersonRecord).mockResolvedValue(
      person({ id: "person_new", userId: null, email: "new@example.com", givenName: "Annabella" }),
    );
    jest.mocked(getMembership)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        member({
          personId: "person_new",
          kinship: "spouse",
          accessRole: "editor",
          pendingInvite: true,
          person: person({ id: "person_new", userId: null, email: "new@example.com" }),
        }),
      );

    const families = createFamilyService();
    const added = await families.addMember(actor, "family_1", {
      givenName: "Annabella",
      familyName: "Milbanke",
      email: " New@Example.COM ",
      kinship: "spouse",
    });

    expect(createPersonRecord).toHaveBeenCalled();
    expect(createInviteRecord).toHaveBeenCalledWith("user_1", "family_1", {
      personId: "person_new",
      email: "new@example.com",
    });
    expect(sendFamilyInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "new@example.com",
        familyName: "Lovelace",
      }),
    );
    expect(addMembershipRecord).toHaveBeenCalled();
    expect(added.pendingInvite).toBe(true);
  });

  it("stores extra person details when creating a member", async () => {
    jest.mocked(findPersonByEmail).mockResolvedValue(null);
    jest.mocked(findUserByEmail).mockResolvedValue(null);
    jest.mocked(createPersonRecord).mockResolvedValue(
      person({
        id: "person_new",
        userId: null,
        email: "new@example.com",
        givenName: "Annabella",
        middleName: "Byron",
        phone: "555-0100",
      }),
    );
    jest.mocked(getMembership)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        member({
          personId: "person_new",
          kinship: "spouse",
          accessRole: "editor",
          pendingInvite: true,
          person: person({ id: "person_new", userId: null, email: "new@example.com" }),
        }),
      );

    const families = createFamilyService();
    await families.addMember(actor, "family_1", {
      givenName: "Annabella",
      middleName: "Byron",
      familyName: "Milbanke",
      suffix: " II ",
      maidenName: "Noel",
      email: "new@example.com",
      altEmail: "anna@example.com",
      phone: "555-0100",
      birthDate: "1815-12-10",
      sex: "Female",
      kinship: "spouse",
    });

    expect(createPersonRecord).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({
        givenName: "Annabella",
        middleName: "Byron",
        altEmail: "anna@example.com",
        suffix: "II",
        maidenName: "Noel",
        phone: "555-0100",
        birthDate: "1815-12-10",
        sex: "Female",
      }),
    );
  });

  it("attaches an existing person by email without creating a new invite target", async () => {
    const existing = person({ id: "person_existing", userId: "user_2", email: "claimed@example.com" });
    jest.mocked(findPersonByEmail).mockResolvedValue(existing);
    jest.mocked(getMembership)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        member({
          personId: "person_existing",
          kinship: "spouse",
          accessRole: "editor",
          person: existing,
        }),
      );

    const families = createFamilyService();
    await families.addMember(actor, "family_1", {
      givenName: "William",
      familyName: "King",
      email: "claimed@example.com",
      kinship: "spouse",
    });

    expect(createPersonRecord).not.toHaveBeenCalled();
    expect(ensurePersonForUser).not.toHaveBeenCalled();
    expect(createInviteRecord).not.toHaveBeenCalled();
    expect(addMembershipRecord).toHaveBeenCalledWith("user_1", "family_1", {
      personId: "person_existing",
      kinship: "spouse",
      accessRole: "editor",
    });
  });

  it("holds the invite email for imported members", async () => {
    jest.mocked(findPersonByEmail).mockResolvedValue(null);
    jest.mocked(findUserByEmail).mockResolvedValue(null);
    const created = person({ id: "person_new", userId: null, email: "new@example.com", givenName: "Annabella" });
    jest.mocked(createPersonRecord).mockResolvedValue(created);
    jest.mocked(getMembership)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(member({ personId: "person_new", kinship: "spouse", accessRole: "editor", pendingInvite: true, person: created }));
    await createFamilyService().addMember(
      actor,
      "family_1",
      { givenName: "Annabella", familyName: "Milbanke", preferredName: "Anna", email: "new@example.com", kinship: "spouse" },
      { holdInviteEmail: true, newPersonOnly: true },
    );
    expect(createPersonRecord).toHaveBeenCalledWith("user_1", "family_1", expect.objectContaining({ preferredName: "Anna" }));
    expect(createInviteRecord).toHaveBeenCalled();
    expect(sendFamilyInviteEmail).not.toHaveBeenCalled();
  });

  it("refuses to attach an existing person through import", async () => {
    jest.mocked(findPersonByEmail).mockResolvedValue(person({ id: "person_existing", userId: "user_2", email: "claimed@example.com" }));
    await expect(
      createFamilyService().addMember(actor, "family_1", { givenName: "W", familyName: "King", email: "claimed@example.com", kinship: "spouse" }, { newPersonOnly: true }),
    ).rejects.toThrow("Add member");
    expect(addMembershipRecord).not.toHaveBeenCalled();
  });

  it("rejects adding a parent as an immediate family member", async () => {
    const families = createFamilyService();
    await expect(
      families.addMember(actor, "family_1", {
        givenName: "William",
        familyName: "King",
        kinship: "father",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects adding the same person to a family twice", async () => {
    jest.mocked(findPersonByEmail).mockResolvedValue(person());
    jest.mocked(getMembership).mockResolvedValue(member());
    const families = createFamilyService();
    await expect(
      families.addMember(actor, "family_1", {
        givenName: "Ada",
        familyName: "Lovelace",
        email: "ada@example.com",
        kinship: "spouse",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("keeps the last owner in the family", async () => {
    const families = createFamilyService();
    await expect(families.removeMember(actor, "family_1", "person_1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("lets a claimed member update their own person details", async () => {
    jest.mocked(updateProfile).mockResolvedValue({
      id: "profile_1",
      userId: "user_1",
      givenName: "Augusta",
      middleName: "Ada",
      familyName: "Lovelace",
      preferredName: "",
      displayName: "Augusta Ada Lovelace",
      bio: "",
      birthDate: "1815-12-10",
      sex: "Female",
      phone: "555-0100",
      altEmail: "ada.alt@example.com",
      image: null,
      onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    });
    const families = createFamilyService();
    await families.updateMember(actor, "family_1", "person_1", {
      givenName: "Augusta",
      middleName: "Ada",
      familyName: "Lovelace",
      suffix: "Jr.",
      maidenName: "Byron",
      altEmail: "ada.alt@example.com",
      phone: "555-0100",
      birthDate: "1815-12-10",
      sex: "Female",
      slug: "ada-lovelace",
    });

    expect(updateProfile).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({
        givenName: "Augusta",
        middleName: "Ada",
        familyName: "Lovelace",
        suffix: "Jr.",
        maidenName: "Byron",
        altEmail: "ada.alt@example.com",
        phone: "555-0100",
        birthDate: "1815-12-10",
        sex: "Female",
        slug: "ada-lovelace",
      }),
    );
    expect(updatePersonDetailsRecord).not.toHaveBeenCalled();
  });

  it("resends a pending invite email", async () => {
    jest.mocked(getMembership).mockResolvedValue(
      member({
        personId: "person_new",
        pendingInvite: true,
        person: person({ id: "person_new", userId: null, email: "new@example.com", givenName: "Annabella", displayName: "Annabella" }),
      }),
    );
    jest.mocked(findPendingInvite).mockResolvedValue({
      id: "invite_1",
      familyId: "family_1",
      personId: "person_new",
      email: "new@example.com",
      status: "pending",
    });
    const families = createFamilyService();
    await families.resendInvite(actor, "family_1", "person_new");
    expect(sendFamilyInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "new@example.com",
        familyName: "Lovelace",
        inviteeName: "Annabella",
      }),
    );
  });

  it("rejects editing another claimed member's person details", async () => {
    const other = person({ id: "person_2", userId: "user_2", email: "other@example.com" });
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_2") {
        return member({
          id: "fmem_2",
          personId: "person_2",
          kinship: "father",
          accessRole: "editor",
          person: other,
        });
      }
      return null;
    });
    const families = createFamilyService();
    await expect(
      families.updateMember(actor, "family_1", "person_2", {
        givenName: "William",
        familyName: "King",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(families.updateMember(actor, "family_1", "person_2", { suffix: "Sr." })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(families.updateMember(actor, "family_1", "person_2", { maidenName: "Noel" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(updateProfile).not.toHaveBeenCalled();
    expect(updatePersonDetailsRecord).not.toHaveBeenCalled();
  });

  it("rejects a child account editing a parent or sibling", async () => {
    const childPerson = person({
      id: "person_child",
      userId: "user_child",
      email: "child@example.com",
      username: "byron",
      givenName: "Byron",
      displayName: "Byron",
    });
    const childMember = member({
      id: "fmem_child",
      personId: "person_child",
      kinship: "son",
      accessRole: "editor",
      person: childPerson,
    });
    const parentMember = member({
      kinship: "mother",
      accessRole: "owner",
      person: person({ userId: null }),
    });
    const siblingMember = member({
      id: "fmem_sibling",
      personId: "person_sibling",
      kinship: "daughter",
      accessRole: "viewer",
      person: person({
        id: "person_sibling",
        userId: null,
        email: null,
        username: "ada.sibling",
        givenName: "Ada",
        displayName: "Ada",
      }),
    });
    jest.mocked(getMembershipForUser).mockResolvedValue(childMember);
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_child") {
        return childMember;
      }
      if (personId === "person_1") {
        return parentMember;
      }
      if (personId === "person_sibling") {
        return siblingMember;
      }
      return null;
    });

    const families = createFamilyService();
    const childActor: Actor = { tenantId: "tenant_1", userId: "user_child", method: "session" };
    await expect(
      families.updateMember(childActor, "family_1", "person_1", {
        givenName: "Augusta",
        familyName: "Lovelace",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      families.updateMember(childActor, "family_1", "person_sibling", {
        givenName: "Annabella",
        familyName: "Lovelace",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(families.addMember(childActor, "family_1", {
      givenName: "New",
      familyName: "Person",
      kinship: "other",
    })).rejects.toBeInstanceOf(ForbiddenError);
    expect(updateProfile).not.toHaveBeenCalled();
    expect(updatePersonDetailsRecord).not.toHaveBeenCalled();
  });

  it("lets a child account update their own details but not their identity", async () => {
    const childPerson = person({
      id: "person_child",
      userId: "user_child",
      email: "child@example.com",
      username: "byron",
      givenName: "Byron",
      displayName: "Byron",
    });
    const childMember = member({
      id: "fmem_child",
      personId: "person_child",
      kinship: "son",
      accessRole: "viewer",
      person: childPerson,
    });
    jest.mocked(getMembershipForUser).mockResolvedValue(childMember);
    jest.mocked(getMembership).mockResolvedValue(childMember);
    jest.mocked(updateProfile).mockResolvedValue({
      id: "profile_child",
      userId: "user_child",
      givenName: "George",
      middleName: "",
      familyName: "Lovelace",
      preferredName: "",
      displayName: "George Lovelace",
      bio: "",
      birthDate: null,
      sex: null,
      phone: "",
      altEmail: "",
      image: null,
      onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    });

    const families = createFamilyService();
    const childActor: Actor = { tenantId: "tenant_1", userId: "user_child", method: "session" };
    await families.updateMember(childActor, "family_1", "person_child", {
      givenName: "George",
      familyName: "Lovelace",
    });
    expect(updateProfile).toHaveBeenCalledWith(
      "user_child",
      expect.objectContaining({ givenName: "George", familyName: "Lovelace" }),
    );
    await expect(
      families.updateMember(childActor, "family_1", "person_child", { kinship: "father" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("saves a suffix and maiden name for an unclaimed member", async () => {
    const other = person({ id: "person_new", userId: null, givenName: "Byron", familyName: "Lovelace", suffix: "Jr." });
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) =>
      personId === "person_1" ? member() : member({ id: "fmem_new", personId: "person_new", kinship: "son", accessRole: "viewer", person: other }),
    );
    await createFamilyService().updateMember(actor, "family_1", "person_new", { maidenName: " Noel " });
    expect(updatePersonDetailsRecord).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "person_new",
      expect.objectContaining({ maidenName: "Noel", displayName: "Byron Lovelace Jr." }),
    );
  });

  it("creates a Modernize Utah account for a child", async () => {
    const child = person({
      id: "person_new",
      userId: null,
      email: "byron@example.com",
      slug: "byron",
      givenName: "Byron",
      familyName: "Lovelace",
      displayName: "Byron Lovelace",
    });
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_new") {
        return member({
          id: "fmem_new",
          personId: "person_new",
          kinship: "son",
          accessRole: "viewer",
          person: {
            ...child,
            username: jest.mocked(updatePersonDetailsRecord).mock.calls.length ? "byron" : null,
          },
        });
      }
      return null;
    });
    jest.mocked(createChildOnMuAuth).mockResolvedValue({
      id: "user_child",
      username: "byron",
      firstName: "Byron",
      lastName: "Lovelace",
      allowOauth: false,
      childAccountEmail: "byron@example.com",
    });
    jest.mocked(updatePersonDetailsRecord).mockResolvedValue({ ...child, username: "byron" });

    const families = createFamilyService();
    const created = await families.createChildAccount(actor, "family_1", "person_new", {
      username: "byron",
      password: "correct-horse-battery",
    });

    expect(createChildOnMuAuth).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({
        username: "byron",
        password: "correct-horse-battery",
        parentAccountEmail: "ada@example.com",
        firstName: "Byron",
        lastName: "Lovelace",
        allowOauth: false,
        childAccountEmail: "byron@example.com",
      }),
    );
    expect(updatePersonDetailsRecord).toHaveBeenCalledWith("user_1", "family_1", "person_new", {
      email: "byron@example.com",
      username: "byron",
    });
    expect(created.person.username).toBe("byron");
  });

  it("allows OAuth login when the parent opts in", async () => {
    const child = person({
      id: "person_new",
      userId: null,
      email: "byron@example.com",
      slug: "byron",
      givenName: "Byron",
      familyName: "Lovelace",
      displayName: "Byron Lovelace",
    });
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_new") {
        return member({
          id: "fmem_new",
          personId: "person_new",
          kinship: "son",
          accessRole: "viewer",
          person: {
            ...child,
            username: jest.mocked(updatePersonDetailsRecord).mock.calls.length ? "byron" : null,
          },
        });
      }
      return null;
    });
    jest.mocked(createChildOnMuAuth).mockResolvedValue({
      id: "user_child",
      username: "byron",
      firstName: "Byron",
      lastName: "Lovelace",
      allowOauth: true,
      childAccountEmail: "byron@example.com",
    });
    jest.mocked(updatePersonDetailsRecord).mockResolvedValue({ ...child, username: "byron" });

    const families = createFamilyService();
    await families.createChildAccount(actor, "family_1", "person_new", {
      username: "byron",
      password: "correct-horse-battery",
      allowOauth: true,
    });

    expect(createChildOnMuAuth).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({
        allowOauth: true,
        childAccountEmail: "byron@example.com",
      }),
    );
  });

  it("creates a child account without email when OAuth login is off", async () => {
    const child = person({
      id: "person_new",
      userId: null,
      email: null,
      slug: "byron",
      givenName: "Byron",
      familyName: "Lovelace",
      displayName: "Byron Lovelace",
    });
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_new") {
        return member({
          id: "fmem_new",
          personId: "person_new",
          kinship: "son",
          accessRole: "viewer",
          person: {
            ...child,
            username: jest.mocked(updatePersonDetailsRecord).mock.calls.length ? "byron" : null,
          },
        });
      }
      return null;
    });
    jest.mocked(createChildOnMuAuth).mockResolvedValue({
      id: "user_child",
      username: "byron",
      firstName: "Byron",
      lastName: "Lovelace",
      allowOauth: false,
      childAccountEmail: null,
    });
    jest.mocked(updatePersonDetailsRecord).mockResolvedValue({ ...child, username: "byron" });

    const families = createFamilyService();
    await families.createChildAccount(actor, "family_1", "person_new", {
      username: "byron",
      password: "correct-horse-battery",
      allowOauth: false,
    });

    expect(createChildOnMuAuth).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({
        username: "byron",
        allowOauth: false,
      }),
    );
    expect(jest.mocked(createChildOnMuAuth).mock.calls[0]?.[1]).not.toHaveProperty("childAccountEmail");
    expect(updatePersonDetailsRecord).toHaveBeenCalledWith("user_1", "family_1", "person_new", {
      username: "byron",
    });
  });

  it("requires a child email when OAuth login is allowed", async () => {
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_new") {
        return member({
          id: "fmem_new",
          personId: "person_new",
          kinship: "son",
          accessRole: "viewer",
          person: person({
            id: "person_new",
            userId: null,
            email: null,
            slug: "byron",
            givenName: "Byron",
            familyName: "Lovelace",
            displayName: "Byron Lovelace",
          }),
        });
      }
      return null;
    });

    const families = createFamilyService();
    await expect(
      families.createChildAccount(actor, "family_1", "person_new", {
        username: "byron",
        password: "correct-horse-battery",
        allowOauth: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(createChildOnMuAuth).not.toHaveBeenCalled();
  });

  it("sets a child password for an existing Modernize Utah account", async () => {
    const child = person({
      id: "person_new",
      userId: null,
      username: "byron",
      email: "byron@example.com",
      slug: "byron",
      givenName: "Byron",
      familyName: "Lovelace",
      displayName: "Byron Lovelace",
    });
    jest.mocked(getMembershipByIdOrSlug).mockResolvedValue(
      member({
        id: "fmem_new",
        personId: "person_new",
        kinship: "son",
        accessRole: "viewer",
        person: child,
      }),
    );
    jest.mocked(getMembership).mockResolvedValue(
      member({
        id: "fmem_new",
        personId: "person_new",
        kinship: "son",
        accessRole: "viewer",
        person: child,
      }),
    );
    jest.mocked(setMuAuthChildPassword).mockResolvedValue({ status: true });

    const families = createFamilyService();
    const updated = await families.setChildPassword(actor, "family_1", "person_new", "new-child-password");

    expect(setMuAuthChildPassword).toHaveBeenCalledWith("user_1", "byron", "new-child-password");
    expect(updated.person.username).toBe("byron");
  });

  it("rejects setting a password before the child has an account", async () => {
    jest.mocked(getMembershipByIdOrSlug).mockResolvedValue(
      member({
        id: "fmem_new",
        personId: "person_new",
        kinship: "son",
        accessRole: "viewer",
        person: person({
          id: "person_new",
          userId: null,
          username: null,
          slug: "byron",
          givenName: "Byron",
          familyName: "Lovelace",
        }),
      }),
    );

    const families = createFamilyService();
    await expect(families.setChildPassword(actor, "family_1", "person_new", "new-child-password")).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(setMuAuthChildPassword).not.toHaveBeenCalled();
  });

  it("rejects creating a second immediate family", async () => {
    jest.mocked(findCurrentPerson).mockResolvedValue(person());
    jest.mocked(listFamiliesForUser).mockResolvedValue([
      {
        id: "family_1",
        name: "Lovelace",
        slug: "lovelace",
        description: "",
        createdByUserId: "user_1",
        createdAt: "",
        updatedAt: "",
        default: true,
      },
    ]);
    const families = createFamilyService();
    await expect(families.create(actor, { name: "Second" })).rejects.toBeInstanceOf(ConflictError);
    expect(createFamilyRecord).not.toHaveBeenCalled();
  });

  it("lets a partner leave a childhood household and join this family", async () => {
    const partner = person({ id: "person_partner", userId: "user_2", email: "partner@example.com" });
    jest.mocked(findPersonByEmail).mockResolvedValue(partner);
    jest.mocked(getPersonMembership).mockResolvedValue({
      familyId: "family_parents",
      kinship: "child",
      accessRole: "viewer",
    });
    jest.mocked(getMembership).mockImplementation(async (_userId, _familyId, personId) => {
      if (personId === "person_1") {
        return member();
      }
      if (personId === "person_partner" && jest.mocked(addMembershipRecord).mock.calls.length > 0) {
        return member({
          id: "fmem_partner",
          personId: "person_partner",
          kinship: "spouse",
          accessRole: "editor",
          person: partner,
        });
      }
      return null;
    });

    const families = createFamilyService();
    await families.addMember(actor, "family_1", {
      givenName: "Partner",
      familyName: "Lovelace",
      email: "partner@example.com",
      kinship: "spouse",
    });

    expect(leaveHouseholdRecord).toHaveBeenCalledWith("user_1", "person_partner", "family_parents");
    expect(createConnectionRecord).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({
        fromFamilyId: "family_1",
        toFamilyId: "family_parents",
        relationship: "in_laws",
        status: "accepted",
      }),
    );
    expect(addMembershipRecord).toHaveBeenCalledWith("user_1", "family_1", {
      personId: "person_partner",
      kinship: "spouse",
      accessRole: "editor",
    });
  });

  it("lets a child start their own family and attach the previous household as parents", async () => {
    const child = person({
      id: "person_child",
      userId: "user_child",
      email: "child@example.com",
      givenName: "Byron",
      displayName: "Byron",
    });
    const childActor: Actor = { tenantId: "tenant_1", userId: "user_child", method: "session" };
    jest.mocked(getDefaultFamilyForUser).mockResolvedValue({
      id: "family_1",
      name: "Lovelace",
      slug: "lovelace",
      description: "",
      createdByUserId: "user_1",
      createdAt: "",
      updatedAt: "",
      default: true,
    });
    jest.mocked(getMembershipForUser).mockResolvedValue(
      member({
        personId: "person_child",
        kinship: "son",
        accessRole: "editor",
        person: child,
      }),
    );
    jest.mocked(findCurrentPerson).mockResolvedValue(child);
    jest.mocked(listFamiliesForUser).mockResolvedValue([]);
    jest.mocked(createFamilyRecord).mockResolvedValue({
      id: "family_own",
      name: "Byron",
      slug: "byron",
      description: "",
      createdByUserId: "user_child",
      createdAt: "",
      updatedAt: "",
      default: true,
    });
    jest.mocked(setDefaultFamilyForUser).mockResolvedValue({
      id: "family_own",
      name: "Byron",
      slug: "byron",
      description: "",
      createdByUserId: "user_child",
      createdAt: "",
      updatedAt: "",
      default: true,
    });
    jest.mocked(findFamilyForUser).mockResolvedValue({
      id: "family_own",
      name: "Byron",
      slug: "byron",
      description: "",
      createdByUserId: "user_child",
      createdAt: "",
      updatedAt: "",
      default: true,
    });

    const families = createFamilyService();
    await families.startOwnFamily(childActor, { name: "Byron" });

    expect(leaveHouseholdRecord).toHaveBeenCalledWith("user_child", "person_child", "family_1");
    expect(createConnectionRecord).toHaveBeenCalledWith(
      "user_child",
      expect.objectContaining({
        fromFamilyId: "family_own",
        toFamilyId: "family_1",
        relationship: "parents",
        status: "accepted",
      }),
    );
  });

  it("invites another family by slug", async () => {
    jest.mocked(findCurrentPerson).mockResolvedValue(person());
    jest.mocked(findFamilyPreviewBySlug).mockResolvedValue({
      id: "family_2",
      name: "Byron",
      slug: "byron",
    });
    jest.mocked(createConnectionRecord).mockResolvedValue({
      id: "fcon_1",
      familyId: "family_1",
      otherFamilyId: "family_2",
      otherFamilyName: "Byron",
      otherFamilySlug: "byron",
      relationship: "parents",
      status: "pending",
      incoming: false,
    });

    const families = createFamilyService();
    await families.inviteConnection(actor, "family_1", { familySlug: "byron", relationship: "parents" });
    expect(createConnectionRecord).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({
        fromFamilyId: "family_1",
        toFamilyId: "family_2",
        relationship: "parents",
        status: "pending",
      }),
    );
  });

  it("accepts an incoming family connection", async () => {
    jest.mocked(getDefaultFamilyForUser).mockResolvedValue({
      id: "family_1",
      name: "Lovelace",
      slug: "lovelace",
      description: "",
      createdByUserId: "user_1",
      createdAt: "",
      updatedAt: "",
      default: true,
    });
    jest.mocked(getConnectionForUser)
      .mockResolvedValueOnce({
        id: "fcon_1",
        familyId: "family_1",
        otherFamilyId: "family_2",
        otherFamilyName: "Byron",
        otherFamilySlug: "byron",
        relationship: "parents",
        status: "pending",
        incoming: true,
        fromFamilyId: "family_2",
        toFamilyId: "family_1",
      })
      .mockResolvedValueOnce({
        id: "fcon_1",
        familyId: "family_1",
        otherFamilyId: "family_2",
        otherFamilyName: "Byron",
        otherFamilySlug: "byron",
        relationship: "parents",
        status: "accepted",
        incoming: true,
        fromFamilyId: "family_2",
        toFamilyId: "family_1",
      });

    const families = createFamilyService();
    await expect(families.acceptConnection(actor, "fcon_1")).resolves.toMatchObject({ status: "accepted" });
    expect(updateConnectionStatus).toHaveBeenCalledWith("user_1", "fcon_1", "accepted");
  });

  it("lists household and accepted extended people for messaging", async () => {
    jest.mocked(getDefaultFamilyForUser).mockResolvedValue({
      id: "family_1",
      name: "Lovelace",
      slug: "lovelace",
      description: "",
      createdByUserId: "user_1",
      createdAt: "",
      updatedAt: "",
      default: true,
    });
    jest.mocked(listFamilyMembers).mockImplementation(async (_userId, familyId) => {
      if (familyId === "family_1") {
        return [member()];
      }
      return [
        member({
          id: "fmem_ext",
          familyId: "family_2",
          personId: "person_ext",
          kinship: "spouse",
          person: person({ id: "person_ext", givenName: "Annabella", displayName: "Annabella" }),
        }),
      ];
    });
    jest.mocked(listConnectionsForFamily).mockResolvedValue([
      {
        id: "fcon_1",
        familyId: "family_1",
        otherFamilyId: "family_2",
        otherFamilyName: "Byron",
        otherFamilySlug: "byron",
        relationship: "parents",
        status: "accepted",
        incoming: false,
      },
    ]);

    const families = createFamilyService();
    await expect(families.listMessageablePeople(actor)).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ personId: "person_1" }),
        expect.objectContaining({ personId: "person_ext" }),
      ]),
    );
  });
});
