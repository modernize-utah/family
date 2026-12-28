import { participantPillLabel } from "./participant-label";
import type { FamilyMember } from "@/server/family/types";

function member(partial: Partial<FamilyMember> & { kinship: string; givenName: string; sex?: string | null }): FamilyMember {
  return {
    id: "mem_1",
    familyId: "family_1",
    personId: "person_1",
    kinship: partial.kinship,
    accessRole: "viewer",
    invitedByUserId: null,
    pendingInvite: false,
    person: {
      id: "person_1",
      userId: null,
      email: null,
      username: partial.person?.username ?? null,
      slug: "person",
      altEmail: "",
      givenName: partial.givenName,
      middleName: "",
      familyName: "Lovelace",
      displayName: partial.givenName,
      birthDate: null,
      sex: partial.sex ?? null,
      phone: "",
      living: true,
    },
  };
}

describe("participant pill labels", () => {
  it("uses a child's first name and Mom or Dad for parents", () => {
    expect(participantPillLabel(member({ kinship: "daughter", givenName: "Ada" }))).toBe("Ada");
    expect(participantPillLabel(member({ kinship: "mother", givenName: "Ann" }))).toBe("Mom");
    expect(participantPillLabel(member({ kinship: "father", givenName: "Ben" }))).toBe("Dad");
    expect(participantPillLabel(member({ kinship: "parent", givenName: "Cara", sex: "Female" }))).toBe("Mom");
  });
});
