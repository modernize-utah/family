import type { Milestone } from "@/lib/milestones";
import { listMilestones, listPublicMilestones } from "@/server/db/milestone-records";
import { canViewCustomField, type RelationshipIndex } from "@/server/privacy/visibility";

export function canViewMilestone(milestone: Pick<Milestone, "visibility" | "personId">, index: RelationshipIndex) {
  return canViewCustomField(milestone.visibility, false, milestone.personId, index);
}

export function canManageMilestones(personId: string, index: RelationshipIndex) {
  return index.viewerPersonId === personId || index.parentedChildren.has(personId);
}

export async function listVisibleMilestones(userId: string, personId: string, index: RelationshipIndex) {
  return (await listMilestones(userId, personId)).filter((milestone) => canViewMilestone(milestone, index));
}

export { listPublicMilestones };
