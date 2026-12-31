import type { Actor } from "@/server/auth/actor";
import { UNLOCK_COOKIE } from "@/server/privacy/constants";
import { encryptSecret, fieldToken } from "@/server/privacy/crypto";
import type { FamilyMember } from "@/server/family/types";
import { createFieldsService, redactMemberPerson, redactMemberSuffixAndMaidenName } from "@/server/privacy/fields-service";
import { createUnlockGrant } from "@/server/privacy/unlock";

const mockFields: Record<string, Record<string, unknown>> = {};
const mockWrite = jest.fn(async () => ({}));

jest.mock("../auth/mu-auth-credentials", () => ({}));
jest.mock("../email/secret-access-email", () => ({}));
jest.mock("../db/favorite-records", () => ({}));
jest.mock("../db/interest-records", () => ({}));
jest.mock("../db/milestone-records", () => ({}));
jest.mock("../milestones/access", () => ({}));
jest.mock("../db/profile-records", () => ({}));
jest.mock("../favorites/access", () => ({}));
jest.mock("../interests/access", () => ({}));
jest.mock("../db/family-records", () => ({
  findFamilyForUser: async () => ({ id: "fam" }),
  listFamilyMembers: async () => [{ personId: "me", kinship: "father", accessRole: "owner" }],
}));
jest.mock("../privacy/graph", () => ({
  loadViewerPersonId: async () => "me",
  loadRelationshipIndex: async () => ({
    viewerPersonId: "me",
    immediate: new Set(["me", "sib"]),
    extended: new Set(["me", "sib"]),
    parentedChildren: new Set(),
    unclaimedParentedChildren: new Set(),
  }),
}));
jest.mock("../db/privacy-records", () => ({
  listProfileImages: async (_user: string, ids: string[]) =>
    [
      { personId: "me", image: "me.jpg", visibility: "private" },
      { personId: "sib", image: "sib.jpg", visibility: "immediate" },
      { personId: "cousin", image: "cousin.jpg", visibility: "immediate" },
    ].filter((row) => ids.includes(row.personId)),
  listVisibilities: async () => ({ suffix: "immediate", maidenName: "private", phone: "private" }),
  findCustomField: async (_user: string, id: string) => mockFields[id] ?? null,
  findTemplate: async () => ({ id: "t", secret: true, visibility: "immediate" }),
  createCustomField: () => mockWrite(),
  updateCustomField: () => mockWrite(),
  deleteCustomField: () => mockWrite(),
  createTemplate: () => mockWrite(),
  updateTemplate: () => mockWrite(),
  deleteTemplate: () => mockWrite(),
}));

const service = createFieldsService();
const agent: Actor = { tenantId: "t", userId: "u", method: "jwt" };
const browser: Actor = { ...agent, method: "session" };
const previous = process.env.AUTH_SECRET;

function field(id: string, extra: Record<string, unknown>) {
  mockFields[id] = { id, personId: "me", label: id, valueKind: "short", visibility: "immediate", secret: false, valueText: "", valueCipher: "", tokenNonce: "n", templateId: null, ...extra };
}

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret";
  field("plain", { valueText: "blue" });
  field("hidden", { secret: true, valueCipher: encryptSecret("locker-42") });
  field("theirs", { personId: "sib", visibility: "private", secret: true, valueCipher: encryptSecret("nope") });
});
afterAll(() => {
  process.env.AUTH_SECRET = previous;
});
beforeEach(() => mockWrite.mockClear());

it("returns only the profile images the viewer may see", async () => {
  expect([...(await service.visibleImages(browser, ["me", "sib", "cousin"]))]).toEqual([
    ["me", "me.jpg"],
    ["sib", "sib.jpg"],
  ]);
  expect((await service.visibleImages(browser, [])).size).toBe(0);
});

it("applies visibility to a member's suffix and maiden name", async () => {
  const member = { personId: "sib", person: { id: "sib", givenName: "Ada", suffix: "II", maidenName: "Byron", phone: "555" } } as FamilyMember;
  expect((await redactMemberPerson(browser, member)).person).toMatchObject({ suffix: "II", maidenName: "", phone: "" });
  const [partial] = await redactMemberSuffixAndMaidenName("u", [member]);
  expect(partial.person).toMatchObject({ suffix: "II", maidenName: "", phone: "555" });
});

it.each(["jwt", "oauth", "api-key"] as const)("blocks %s callers from changing secrets", async (method) => {
  const actor = { ...agent, method };
  const attempts = [
    service.createOwnField(actor, { label: "x", value: "y", secret: true }),
    service.updateOwnField(actor, "hidden", { secret: false }, null),
    service.updateOwnField(actor, "hidden", { label: "x" }, null),
    service.updateOwnField(actor, "plain", { secret: true }, null),
    service.deleteOwnField(actor, "hidden"),
    service.createFamilyTemplate(actor, "fam", { label: "x", secret: true }),
    service.updateFamilyTemplate(actor, "fam", "t", { secret: false }),
    service.deleteFamilyTemplate(actor, "fam", "t"),
  ];
  for (const result of await Promise.allSettled(attempts)) {
    expect(result).toMatchObject({ status: "rejected", reason: { message: "Secret fields can only be managed in the app" } });
  }
  expect(mockWrite).not.toHaveBeenCalled();
});

it("still lets agents edit plain fields", async () => {
  await service.updateOwnField(agent, "plain", { value: "red" }, null);
  expect(mockWrite).toHaveBeenCalled();
});

it("interpolates only non-secret tokens", async () => {
  const plain = fieldToken("me", "plain", "n");
  expect(await service.interpolateTokens(agent, [plain, fieldToken("me", "hidden", "n")])).toEqual({ [plain]: "blue" });
});

it("resolves secrets only for an unlocked browser session with visibility", async () => {
  const hidden = fieldToken("me", "hidden", "n");
  const theirs = fieldToken("sib", "theirs", "n");
  const cookie = `${UNLOCK_COOKIE}=${createUnlockGrant("u", "me")}`;
  await expect(service.resolveTokens(agent, [hidden], cookie)).rejects.toThrow();
  expect((await service.resolveTokens(browser, [hidden], null)).fields[hidden]).toMatchObject({ locked: true, value: null });
  const open = await service.resolveTokens(browser, [hidden, theirs, fieldToken("me", "hidden", "wrong")], cookie);
  expect(Object.keys(open.fields)).toEqual([hidden]);
  expect(open.fields[hidden].value).toBe("locker-42");
});
