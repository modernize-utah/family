import { Suspense } from "react";
import { TurnsPanel } from "@/components/turns-panel";

export const instant = false;

export default function ResponsibilitiesPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading responsibilities…</p>}>
      <TurnsPanel view="responsibilities" />
    </Suspense>
  );
}
