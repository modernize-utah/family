import { decryptSecret, encryptSecret, fieldToken, hashPin, parseFieldToken, verifyPin } from "@/server/privacy/crypto";

describe("secret crypto", () => {
  const previous = process.env.AUTH_SECRET;

  beforeAll(() => {
    process.env.AUTH_SECRET = "test-auth-secret-for-fields";
  });

  afterAll(() => {
    process.env.AUTH_SECRET = previous;
  });

  it("round-trips AES-GCM secret values", () => {
    const cipher = encryptSecret("locker-42");
    expect(cipher).not.toContain("locker-42");
    expect(decryptSecret(cipher)).toBe("locker-42");
  });

  it("hashes and verifies a PIN", () => {
    const stored = hashPin("123456");
    expect(verifyPin("123456", stored)).toBe(true);
    expect(verifyPin("000000", stored)).toBe(false);
  });

  it("parses field tokens", () => {
    const token = fieldToken("person_1", "cfield_1", "abc");
    expect(parseFieldToken(token)).toEqual({ personId: "person_1", fieldId: "cfield_1", nonce: "abc" });
  });
});
