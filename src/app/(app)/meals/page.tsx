import { Suspense } from "react";
import { MealsPanel } from "@/components/meals-panel";

export const instant = false;

export default function MealsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading meals…</p>}>
      <MealsPanel />
    </Suspense>
  );
}
