import { Suspense } from "react";
import { AssignmentsPanel } from "@/components/assignments-panel";

export const instant = false;

export default async function FamilyAssignmentPage({
  params,
}: {
  params: Promise<{ familySlug: string; assignmentId: string }>;
}) {
  const { familySlug, assignmentId } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading assignments…</p>}>
      <AssignmentsPanel familyId={familySlug} assignmentId={assignmentId} />
    </Suspense>
  );
}
