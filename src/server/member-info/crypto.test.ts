import { randomBytes } from "node:crypto";
import { canEditEntry, canShareInfo, canViewEntry, type AccessFields, type InfoContext } from "./access";
import { decryptBytes, decryptJson, decryptText, encryptBytes, encryptJson, encryptText, parseKeyring } from "./crypto";

const env = process.env as Record<string, string | undefined>;
const k1 = `k1:${randomBytes(32).toString("base64")}`;
const k2 = `k2:${randomBytes(32).toString("hex")}`;

afterEach(() => {
  delete env.MEMBER_INFO_ENCRYPTION_KEYS;
  env.NODE_ENV = "test";
});

describe("encryption", () => {
  it("round-trips and binds ciphertext to its location", () => {
    env.MEMBER_INFO_ENCRYPTION_KEYS = k1;
    const text = encryptText("secret", "a");
    expect(text).not.toContain("secret");
    expect(decryptText(text, "a")).toBe("secret");
    expect(() => decryptText(text, "b")).toThrow();
    expect(decryptJson(encryptJson({ a: 1 }, "a"), "a")).toEqual({ a: 1 });
    expect(decryptBytes(encryptBytes(Buffer.from("img"), "a"), "a").toString()).toBe("img");
  });
  it("supports key rotation", () => {
    env.MEMBER_INFO_ENCRYPTION_KEYS = k1;
    const old = encryptJson({ a: 1 }, "a");
    env.MEMBER_INFO_ENCRYPTION_KEYS = `${k2},${k1}`;
    expect(decryptJson(old, "a")).toEqual({ a: 1 });
    expect(encryptJson({}, "a").kid).toBe("k2");
  });
  it("requires a valid key in production", () => {
    env.NODE_ENV = "production";
    expect(() => encryptText("x", "a")).toThrow(/MEMBER_INFO_ENCRYPTION_KEYS/);
    expect(() => parseKeyring("k1:short")).toThrow();
  });
});

describe("access", () => {
  const ctx: InfoContext = { viewerId: "mom", viewerFamilyId: "f", viewerIsChild: false, viewerIsManager: true, subjectId: "kid", subjectFamilyId: "f", subjectIsChild: true, extended: true, emergencyContact: false };
  const entry: AccessFields = { personId: "kid", familyId: "f", visibility: "private", managedByFamily: false, memberCanEdit: true, createdByPersonId: "kid", hasSecrets: false, locked: false };

  it("lets managers edit a child's private entries but not an adult's", () => {
    expect(canEditEntry(ctx, entry)).toBe(true);
    const adult = { ...ctx, subjectIsChild: false };
    expect(canViewEntry(adult, entry)).toBe(false);
    expect(canEditEntry(adult, { ...entry, managedByFamily: true, createdByPersonId: "mom" })).toBe(true);
  });
  it("honors locks and blocks children from sharing", () => {
    const self = { ...ctx, viewerId: "kid", viewerIsChild: true, viewerIsManager: false };
    expect(canEditEntry(self, entry)).toBe(true);
    expect(canEditEntry(self, { ...entry, locked: true })).toBe(false);
    expect(canShareInfo(self)).toBe(false);
  });
  it("includes emergency contacts in immediate", () => {
    const contact = { ...ctx, viewerId: "gran", viewerFamilyId: null, viewerIsManager: false, extended: false, emergencyContact: true };
    expect(canViewEntry(contact, { ...entry, visibility: "immediate" })).toBe(true);
    expect(canViewEntry(contact, entry)).toBe(false);
    expect(canEditEntry(contact, entry)).toBe(false);
  });
});
