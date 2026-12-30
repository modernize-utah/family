import type { Interest } from "@/lib/interests";
import { listInterests } from "@/server/db/interest-records";
import { canViewCustomField, type RelationshipIndex } from "@/server/privacy/visibility";

export function canViewInterest(interest: Pick<Interest, "visibility" | "personId">, index: RelationshipIndex) {
  return canViewCustomField(interest.visibility, false, interest.personId, index);
}

export async function listVisibleInterests(userId: string, personId: string, index: RelationshipIndex) {
  return (await listInterests(userId, personId)).filter((interest) => canViewInterest(interest, index));
}
