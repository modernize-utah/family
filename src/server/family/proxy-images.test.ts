import { actingPersonId, runWithActingContext } from "@/server/auth/acting-context";
import type { Actor } from "@/server/auth/actor";
import { createProxyService } from "@/server/family/proxy-service";

const mockMom = { id: "person_mom", userId: "user_mom", givenName: "Ada", slug: "ada", username: null, birthDate: null, profileColor: "#2563eb" };
const mockKid = { id: "person_kid", userId: "user_kid", givenName: "Byron", slug: "byron", username: null, birthDate: null };
const mockSib = { id: "person_sib", userId: null, givenName: "Cora", slug: "cora", username: null, birthDate: null, profileColor: "#16a34a" };

jest.mock("../auth/mu-auth-credentials", () => ({}));
jest.mock("../db/records", () => ({}));
jest.mock("../db/profile-records", () => ({ findPersonForUser: async () => mockMom }));
jest.mock("../db/family-records", () => ({
  findPersonById: async () => mockKid,
  listFamiliesForUser: async () => [{ id: "family_1", name: "Lovelace" }],
  listFamilyMembers: async () =>
    [mockMom, mockKid, mockSib].map((person) => ({ personId: person.id, kinship: "other", person })),
}));

it("loads switcher photos as the signed-in user, even while switched", async () => {
  const actor: Actor = {
    tenantId: "tenant_kid",
    userId: "user_kid",
    method: "session",
    signedInUserId: "user_mom",
    actingPersonId: "person_kid",
    actingUserId: "user_kid",
  };
  const visibleImages = jest.fn(async () => {
    expect(actingPersonId()).toBeNull();
    return new Map([
      ["person_mom", "mom.jpg"],
      ["person_kid", "kid.jpg"],
    ]);
  });
  const service = createProxyService({ fields: { visibleImages } });

  const state = await runWithActingContext(actor, () => service.state(actor));

  expect(visibleImages).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "user_mom", actingPersonId: null }),
    ["person_mom", "person_kid", "person_sib"],
  );
  expect(state.self).toEqual({ displayName: "Ada", image: "mom.jpg", profileColor: "#2563eb" });
  expect(state.targets[1]?.profileColor).toBe("#16a34a");
  expect(state.targets.map((target) => target.image)).toEqual(["kid.jpg", null]);
});
