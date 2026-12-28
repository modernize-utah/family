import { CHILD_KINSHIPS } from "@/server/family/constants";
import { canonicalGender } from "@/server/family/person-fields";
import type { FamilyMember } from "@/server/family/types";

export function participantPillLabel(member: FamilyMember): string {
  if (CHILD_KINSHIPS.has(member.kinship) || Boolean(member.person.username)) {
    return member.person.givenName || member.person.displayName || "Child";
  }
  if (member.kinship === "mother") {
    return "Mom";
  }
  if (member.kinship === "father") {
    return "Dad";
  }
  const gender = canonicalGender(member.person.sex);
  if (gender === "Female") {
    return "Mom";
  }
  if (gender === "Male") {
    return "Dad";
  }
  return member.person.givenName || member.person.displayName || "Parent";
}
