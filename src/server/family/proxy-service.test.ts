import type { Actor } from "@/server/auth/actor";
import { authenticateMemberPincode } from "@/server/auth/mu-auth-credentials";
import { verifySwitchCredentials } from "@/server/family/proxy-service";
import type { Person } from "@/server/profile/types";

jest.mock("../auth/mu-auth-credentials", () => {
  const actual = jest.requireActual("../auth/mu-auth-credentials") as typeof import("../auth/mu-auth-credentials");
  return {
    ...actual,
    authenticateMemberPincode: jest.fn(),
  };
});

jest.mock("../auth/mu-auth-child", () => ({
  muAuthAccessTokenForUser: jest.fn(),
}));

jest.mock("../auth/mu-auth", () => ({
  muAuthIssuer: () => "https://mu-auth.test",
}));

const actor: Actor = {
  tenantId: "tenant_1",
  userId: "user_naomi",
  method: "session",
  signedInUserId: "user_naomi",
};

function person(overrides: Partial<Person> = {}): Person {
  return {
    id: "person_jason",
    userId: "user_jason",
    email: "jason@example.com",
    username: null,
    slug: "jason-scott-baddley",
    altEmail: "",
    givenName: "Jason",
    middleName: "Scott",
    familyName: "Baddley",
    displayName: "Jason Scott Baddley",
    birthDate: null,
    sex: null,
    phone: "",
    living: true,
    ...overrides,
  };
}

beforeEach(() => {
  jest.mocked(authenticateMemberPincode).mockReset();
  jest.mocked(authenticateMemberPincode).mockResolvedValue(undefined);
});

describe("verifySwitchCredentials", () => {
  it("accepts a signed-in member who has a Modernize Utah account and no username", async () => {
    await verifySwitchCredentials(actor, person(), { pincode: "482917" });
    expect(authenticateMemberPincode).toHaveBeenCalledWith("user_naomi", person(), "482917");
  });

  it("checks a signed-in child pincode as that child", async () => {
    const child = person({
      id: "person_cambry",
      userId: "user_cambry",
      username: "cambry",
      displayName: "Cambry Elizabeth Baddley",
    });
    await verifySwitchCredentials(actor, child, { pincode: "193746" });
    expect(authenticateMemberPincode).toHaveBeenCalledWith("user_naomi", child, "193746");
  });

  it("rejects a member who has no Modernize Utah account", async () => {
    await expect(
      verifySwitchCredentials(actor, person({ userId: null, username: null }), { pincode: "482917" }),
    ).rejects.toThrow("This member needs a Modernize Utah account before you can switch to them");
    expect(authenticateMemberPincode).not.toHaveBeenCalled();
  });
});
