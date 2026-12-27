import { Suspense } from "react";
import { AssignmentsPanel } from "@/components/assignments-panel";

export const instant = false;

export default async function FamilyAssignmentsPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading assignments…</p>}>
      <AssignmentsPanel familyId={familySlug} />
    </Suspense>
  );
}
