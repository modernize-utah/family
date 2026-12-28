import { Suspense } from "react";
import { AssignmentsPanel } from "@/components/assignments-panel";

export const instant = false;

export default function AssignmentsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading assignments…</p>}>
      <AssignmentsPanel />
    </Suspense>
  );
}
