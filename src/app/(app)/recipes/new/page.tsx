import { Suspense } from "react";
import { NewRecipe } from "@/components/recipe-editor";

export const instant = false;

export default function NewRecipePage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading recipes…</p>}>
      <NewRecipe />
    </Suspense>
  );
}
