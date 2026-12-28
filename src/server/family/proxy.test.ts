import { canActAsChild, proxyTargetsFor } from "@/server/family/proxy";
import { actingPersonCookie, readActingPersonIdFromCookieHeader } from "@/server/auth/proxy-cookie";
import { actingContextFromActor } from "@/server/auth/acting-context";

const memberships = [
  {
    familyId: "family_1",
    familyName: "Lovelace",
    personId: "person_mom",
    kinship: "mother",
    displayName: "Ada",
    slug: "ada",
    userId: "user_mom",
    username: null,
  },
  {
    familyId: "family_1",
    familyName: "Lovelace",
    personId: "person_child",
    kinship: "child",
    displayName: "Byron",
    slug: "byron",
    userId: "user_child",
    username: "byron",
  },
  {
    familyId: "family_1",
    familyName: "Lovelace",
    personId: "person_guest",
    kinship: "other",
    displayName: "Guest",
    slug: "guest",
    userId: null,
    username: null,
  },
  {
    familyId: "family_2",
    familyName: "Byron",
    personId: "person_child",
    kinship: "son",
    displayName: "Byron",
    slug: "byron",
    userId: "user_child",
    username: "byron",
  },
  {
    familyId: "family_2",
    familyName: "Byron",
    personId: "person_mom",
    kinship: "guardian",
    displayName: "Ada",
    slug: "ada",
    userId: "user_mom",
    username: null,
  },
];

describe("proxy targets", () => {
  it("lists children in families the actor parents or guards", () => {
    expect(proxyTargetsFor("person_mom", memberships)).toEqual([
      {
        personId: "person_child",
        displayName: "Byron",
        slug: "byron",
        username: "byron",
        hasAccount: true,
        familyNames: ["Lovelace", "Byron"],
      },
    ]);
  });

  it("does not treat a child or unrelated member as a proxy actor", () => {
    expect(proxyTargetsFor("person_child", memberships)).toEqual([]);
    expect(canActAsChild("person_child", "person_mom", memberships)).toBe(false);
    expect(canActAsChild("person_mom", "person_guest", memberships)).toBe(false);
    expect(canActAsChild("person_mom", "person_child", memberships)).toBe(true);
  });
});

describe("proxy cookie", () => {
  it("reads a valid acting person id from the cookie header", () => {
    expect(readActingPersonIdFromCookieHeader("a=1; family.acting_person=person_child1; b=2")).toBe("person_child1");
    expect(readActingPersonIdFromCookieHeader("family.acting_person=no")).toBeNull();
  });

  it("clears the cookie when proxying stops", () => {
    expect(actingPersonCookie(null)).toContain("Max-Age=0");
    expect(actingPersonCookie("person_child1")).toContain("family.acting_person=person_child1");
  });
});

describe("acting context", () => {
  it("does not fall back to the parent user when acting as a child without an account", () => {
    expect(
      actingContextFromActor({
        tenantId: "tenant_1",
        userId: "user_mom",
        method: "session",
        signedInUserId: "user_mom",
        actingPersonId: "person_child",
        actingUserId: null,
      }),
    ).toEqual({
      signedInUserId: "user_mom",
      actingPersonId: "person_child",
      actingUserId: null,
    });
  });
});
