import {
  changeMuAuthOwnPassword,
  changeMuAuthUsername,
  checkMuAuthOwnPassword,
} from "./mu-auth-credentials";
import { readChildSignIn, updateChildSignIn } from "./child-sign-in";
import { findPersonForUser, updatePersonSignIn } from "../db/profile-records";
import { ForbiddenError, ValidationError } from "../tenancy/errors";

jest.mock("./mu-auth-credentials", () => ({
  changeMuAuthOwnPassword: jest.fn(),
  changeMuAuthUsername: jest.fn(),
  checkMuAuthOwnPassword: jest.fn(),
}));

jest.mock("../db/profile-records", () => ({
  findPersonForUser: jest.fn(),
  updatePersonSignIn: jest.fn(),
}));

const childActor = {
  tenantId: "tenant_1",
  userId: "user_child",
  method: "session" as const,
};

const childPerson = {
  id: "person_child",
  userId: "user_child",
  email: "kid.one@child.accounts.invalid",
  username: "kid.one",
  slug: "kid-one",
  altEmail: "",
  givenName: "Kid",
  middleName: "",
  familyName: "One",
  displayName: "Kid One",
  birthDate: null,
  sex: null,
  phone: "",
  living: true,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(findPersonForUser).mockResolvedValue(childPerson);
  jest.mocked(changeMuAuthUsername).mockResolvedValue({
    username: "kid.two",
    email: "kid.two@child.accounts.invalid",
  });
  jest.mocked(updatePersonSignIn).mockResolvedValue({ ...childPerson, username: "kid.two" });
  jest.mocked(changeMuAuthOwnPassword).mockResolvedValue({ status: true });
});

describe("child sign-in", () => {
  it("returns the signed-in child's username", async () => {
    await expect(readChildSignIn(childActor)).resolves.toEqual({ username: "kid.one" });
  });

  it("rejects a parent who is switched into the child", async () => {
    await expect(
      updateChildSignIn(
        { ...childActor, signedInUserId: "user_parent", actingPersonId: "person_child" },
        { username: "kid.two", currentPassword: "child-password-1" },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(changeMuAuthUsername).not.toHaveBeenCalled();
  });

  it("changes the child's username after checking the current password", async () => {
    await expect(
      updateChildSignIn(childActor, { username: "Kid.Two", currentPassword: "child-password-1" }),
    ).resolves.toEqual({ username: "kid.two" });
    expect(checkMuAuthOwnPassword).toHaveBeenCalledWith("user_child", "child-password-1");
    expect(changeMuAuthUsername).toHaveBeenCalledWith("user_child", "kid.two");
    expect(updatePersonSignIn).toHaveBeenCalledWith("user_child", {
      username: "kid.two",
      email: "kid.two@child.accounts.invalid",
    });
  });

  it("changes username before password when both are requested", async () => {
    await expect(
      updateChildSignIn(childActor, {
        username: "kid.two",
        currentPassword: "child-password-1",
        newPassword: "new-child-password",
      }),
    ).resolves.toEqual({ username: "kid.two" });
    expect(checkMuAuthOwnPassword).toHaveBeenCalledWith("user_child", "child-password-1");
    expect(jest.mocked(changeMuAuthUsername).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(changeMuAuthOwnPassword).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("changes the child's password with the current password", async () => {
    await expect(
      updateChildSignIn(childActor, {
        currentPassword: "child-password-1",
        newPassword: "new-child-password",
      }),
    ).resolves.toEqual({ username: "kid.one" });
    expect(changeMuAuthOwnPassword).toHaveBeenCalledWith("user_child", "child-password-1", "new-child-password");
    expect(changeMuAuthUsername).not.toHaveBeenCalled();
  });

  it("requires a new username or a new password", async () => {
    await expect(
      updateChildSignIn(childActor, { username: "kid.one", currentPassword: "child-password-1" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
