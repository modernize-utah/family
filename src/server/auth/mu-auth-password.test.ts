import { muAuthAccessTokenForUser } from "@/server/auth/mu-auth-child";
import { checkMuAuthPassword } from "@/server/auth/mu-auth-password";
import {
  assertMuAuthPassword,
  CHECK_PASSWORD_CONTRACT,
  parseCheckPasswordContract,
} from "@/server/auth/mu-auth-password-contract";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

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

describe("mu-auth password check contract", () => {
  it("requires a 12 to 128 character password", () => {
    expect(() => assertMuAuthPassword("short")).toThrow(ValidationError);
    expect(() => assertMuAuthPassword("correct-horse")).not.toThrow();
  });

  it("reads the published contract, including a path wrapper", () => {
    expect(parseCheckPasswordContract(CHECK_PASSWORD_CONTRACT)).toEqual(CHECK_PASSWORD_CONTRACT);
    expect(
      parseCheckPasswordContract({
        path: "/api/auth/check-password",
        contract: CHECK_PASSWORD_CONTRACT,
      }),
    ).toEqual(CHECK_PASSWORD_CONTRACT);
  });
});

describe("checkMuAuthPassword", () => {
  it("loads the contract and accepts { status: true }", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(CHECK_PASSWORD_CONTRACT))
      .mockResolvedValueOnce(Response.json({ status: true }));
    await expect(checkMuAuthPassword("user_1", "correct-horse-battery")).resolves.toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://mu-auth.test/api/auth/check-password",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://mu-auth.test/api/auth/check-password",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ password: "correct-horse-battery" }),
      }),
    );
  });

  it("treats INVALID_PASSWORD as a failed check", async () => {
    fetchMock.mockResolvedValueOnce(Response.json(CHECK_PASSWORD_CONTRACT)).mockResolvedValueOnce(
      Response.json({ error: "The password was not accepted.", code: "INVALID_PASSWORD" }, { status: 401 }),
    );
    await expect(checkMuAuthPassword("user_1", "wrong-password-value")).resolves.toBe(false);
  });

  it("asks the person to sign in again when the access token is rejected", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Sign in required" }, { status: 401 }));
    await expect(checkMuAuthPassword("user_1", "correct-horse-battery")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects a short password before calling mu-auth", async () => {
    await expect(checkMuAuthPassword("user_1", "short")).rejects.toBeInstanceOf(ValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
