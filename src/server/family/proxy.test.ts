import { canSwitchToMember, proxyTargetsFor } from "@/server/family/proxy";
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
];

describe("proxy targets", () => {
  it("lists every other member in families the actor belongs to", () => {
    expect(proxyTargetsFor("person_mom", memberships)).toEqual([
      {
        personId: "person_child",
        displayName: "Byron",
        slug: "byron",
        username: "byron",
        hasAccount: true,
        familyNames: ["Lovelace"],
      },
      {
        personId: "person_guest",
        displayName: "Guest",
        slug: "guest",
        username: null,
        hasAccount: false,
        familyNames: ["Lovelace"],
      },
    ]);
  });

  it("orders switch targets from oldest to youngest", () => {
    expect(
      proxyTargetsFor("person_mom", [
        ...memberships,
        {
          familyId: "family_1",
          familyName: "Lovelace",
          personId: "person_older",
          kinship: "child",
          displayName: "Annabella",
          slug: "annabella",
          userId: "user_older",
          username: "annabella",
          birthDate: "1815-12-10",
        },
        {
          familyId: "family_1",
          familyName: "Lovelace",
          personId: "person_younger",
          kinship: "child",
          displayName: "Allegra",
          slug: "allegra",
          userId: "user_younger",
          username: "allegra",
          birthDate: "1817-01-12",
        },
      ]).map((target) => target.personId),
    ).toEqual(["person_older", "person_younger", "person_child", "person_guest"]);
  });

  it("lets any family member switch to another member of the same family", () => {
    expect(proxyTargetsFor("person_child", memberships).map((target) => target.personId)).toEqual([
      "person_mom",
      "person_guest",
    ]);
    expect(canSwitchToMember("person_child", "person_mom", memberships)).toBe(true);
    expect(canSwitchToMember("person_mom", "person_guest", memberships)).toBe(true);
    expect(canSwitchToMember("person_mom", "person_child", memberships)).toBe(true);
    expect(canSwitchToMember("person_mom", "person_mom", memberships)).toBe(false);
    expect(canSwitchToMember("person_guest", "person_other", memberships)).toBe(false);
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
