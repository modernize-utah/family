import { muAuthAccessTokenForUser } from "@/server/auth/mu-auth-child";
import {
  authenticateMemberPincode,
  changeMuAuthOwnPassword,
  changeMuAuthUsername,
  memberHasMuAuthAccount,
  muAuthPincodeCheckForMember,
  saveMuAuthPincode,
  setMuAuthChildPassword,
} from "@/server/auth/mu-auth-credentials";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/tenancy/errors";

jest.mock("./mu-auth-child", () => ({
  muAuthAccessTokenForUser: jest.fn(),
}));

jest.mock("./mu-auth", () => ({
  muAuthIssuer: () => "https://mu-auth.test",
}));

const fetchMock = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.mocked(muAuthAccessTokenForUser).mockResolvedValue("access-token");
});

describe("saveMuAuthPincode", () => {
  it("creates a pincode when status says none is set", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ hasPincode: false, userId: "user_1" }))
      .mockResolvedValueOnce(Response.json({ status: true, userId: "user_1" }, { status: 201 }));

    await expect(saveMuAuthPincode("user_1", { pincode: "482917" })).resolves.toEqual({ hasPincode: true });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://mu-auth.test/api/auth/pincode-status",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://mu-auth.test/api/auth/create-pincode",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("creates a pincode when Modernize Utah has no status route", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ status: true, userId: "user_1" }, { status: 201 }));

    await expect(saveMuAuthPincode("user_1", { pincode: "482917" })).resolves.toEqual({ hasPincode: true });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://mu-auth.test/api/auth/create-pincode",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("updates a pincode when status is unavailable and the current pincode is given", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ status: true }))
      .mockResolvedValueOnce(Response.json({ status: true, userId: "user_1" }));

    await expect(
      saveMuAuthPincode("user_1", { pincode: "610384", currentPincode: "482917" }),
    ).resolves.toEqual({ hasPincode: true });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://mu-auth.test/api/auth/authenticate-pincode",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "https://mu-auth.test/api/auth/update-pincode",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("still requires the current pincode when status says one is set", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ hasPincode: true, userId: "user_1" }));
    await expect(saveMuAuthPincode("user_1", { pincode: "610384" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects a short pincode before calling mu-auth", async () => {
    await expect(saveMuAuthPincode("user_1", { pincode: "123" })).rejects.toBeInstanceOf(ValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("setMuAuthChildPassword", () => {
  it("sets a child password with the signed-in parent token and username", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: true, userId: "user_child" }));

    await expect(setMuAuthChildPassword("user_1", "Byron", "new-child-password")).resolves.toEqual({ status: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mu-auth.test/api/auth/set-password",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ password: "new-child-password", username: "byron" }),
      }),
    );
  });

  it("rejects a short password before calling mu-auth", async () => {
    await expect(setMuAuthChildPassword("user_1", "byron", "short")).rejects.toBeInstanceOf(ValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("changeMuAuthOwnPassword", () => {
  it("changes the signed-in child's password", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: true, userId: "user_child" }));

    await expect(changeMuAuthOwnPassword("user_child", "child-password-1", "new-child-password")).resolves.toEqual({
      status: true,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mu-auth.test/api/auth/change-password",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ currentPassword: "child-password-1", newPassword: "new-child-password" }),
      }),
    );
  });
});

describe("changeMuAuthUsername", () => {
  it("updates the signed-in child's username", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        status: true,
        userId: "user_child",
        username: "kid.two",
        email: "kid.two@child.accounts.invalid",
      }),
    );

    await expect(changeMuAuthUsername("user_child", "Kid.Two")).resolves.toEqual({
      username: "kid.two",
      email: "kid.two@child.accounts.invalid",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mu-auth.test/api/auth/update-username",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ username: "kid.two" }),
      }),
    );
  });

  it("rejects a taken username", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "That username is already taken.", code: "USERNAME_TAKEN" }, { status: 409 }),
    );
    await expect(changeMuAuthUsername("user_child", "kid.two")).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("muAuthPincodeCheckForMember", () => {
  it("treats a signed-in member without a username as having an account", () => {
    expect(memberHasMuAuthAccount({ userId: "user_jason", username: null })).toBe(true);
    expect(muAuthPincodeCheckForMember("user_naomi", { userId: "user_jason", username: null })).toEqual({
      tokenUserId: "user_jason",
    });
  });

  it("checks a signed-in child pincode with that child's own account", () => {
    expect(muAuthPincodeCheckForMember("user_jason", { userId: "user_cambry", username: "cambry" })).toEqual({
      tokenUserId: "user_cambry",
    });
  });

  it("checks a child pincode with the parent token when the child has not signed in", () => {
    expect(muAuthPincodeCheckForMember("user_jason", { userId: null, username: "cambry" })).toEqual({
      tokenUserId: "user_jason",
      target: { username: "cambry" },
    });
  });

  it("rejects a member with neither a user id nor a username", () => {
    expect(memberHasMuAuthAccount({ userId: null, username: null })).toBe(false);
    expect(muAuthPincodeCheckForMember("user_jason", { userId: null, username: "  " })).toBeNull();
  });
});

describe("authenticateMemberPincode", () => {
  it("checks a signed-in child with that child's token", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: true }));
    await authenticateMemberPincode("user_sabrina", { userId: "user_cambry", username: "cambry.baddley" }, "193746");
    expect(muAuthAccessTokenForUser).toHaveBeenCalledWith("user_cambry");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mu-auth.test/api/auth/authenticate-pincode",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ pincode: "193746" }),
      }),
    );
  });

  it("falls back to the parent token and username when the child has no stored session", async () => {
    jest.mocked(muAuthAccessTokenForUser).mockImplementation(async (userId: string) => {
      if (userId === "user_cambry") {
        throw new Error("missing token");
      }
      return "parent-token";
    });
    fetchMock.mockResolvedValueOnce(Response.json({ status: true }));
    await authenticateMemberPincode("user_jason", { userId: "user_cambry", username: "cambry.baddley" }, "193746");
    expect(muAuthAccessTokenForUser).toHaveBeenCalledWith("user_jason");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mu-auth.test/api/auth/authenticate-pincode",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ pincode: "193746", username: "cambry.baddley" }),
      }),
    );
  });
});
