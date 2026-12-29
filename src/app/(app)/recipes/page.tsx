import { Suspense } from "react";
import { RecipesPanel } from "@/components/recipes-panel";

export const instant = false;

export default function RecipesPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading recipes…</p>}>
      <RecipesPanel />
    </Suspense>
  );
}
