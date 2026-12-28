import { Suspense } from "react";
import { AssignmentsPanel } from "@/components/assignments-panel";

export const instant = false;

export default async function AssignmentPage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading assignments…</p>}>
      <AssignmentsPanel assignmentId={assignmentId} />
    </Suspense>
  );
}
