import { assertCreateChildInput, normalizeChildUsername, type CreateChildContract } from "@/server/auth/mu-auth-child-contract";
import { ValidationError } from "@/server/tenancy/errors";

const contract: CreateChildContract = {
  method: "POST",
  fields: {
    username: { type: "string", required: true },
    password: { type: "string", required: true, minLength: 12, maxLength: 128 },
    parentAccountEmail: { type: "string", required: true },
    firstName: { type: "string", required: true },
    lastName: { type: "string", required: true },
    allowOauth: { type: "boolean", required: false, default: false },
    childAccountEmail: { type: "string", required: false, requiredWhen: { allowOauth: true } },
  },
};

describe("create-child contract", () => {
  it("normalizes a child username", () => {
    expect(normalizeChildUsername("Byron-Lovelace", "ignored")).toBe("byron.lovelace");
  });

  it("rejects a short password", () => {
    expect(() =>
      assertCreateChildInput(contract, {
        username: "byron",
        password: "short",
        parentAccountEmail: "ada@example.com",
        firstName: "Byron",
        lastName: "Lovelace",
        allowOauth: true,
        childAccountEmail: "byron@example.com",
      }),
    ).toThrow(ValidationError);
  });

  it("requires a child email when OAuth is allowed", () => {
    expect(() =>
      assertCreateChildInput(contract, {
        username: "byron",
        password: "correct-horse-battery",
        parentAccountEmail: "ada@example.com",
        firstName: "Byron",
        lastName: "Lovelace",
        allowOauth: true,
      }),
    ).toThrow(ValidationError);
  });
});
