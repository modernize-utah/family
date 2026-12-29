import { Suspense } from "react";
import { EditRecipe } from "@/components/recipe-editor";

export const instant = false;

export default async function EditRecipePage({ params }: { params: Promise<{ recipeId: string }> }) {
  const { recipeId } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading recipes…</p>}>
      <EditRecipe recipeId={recipeId} />
    </Suspense>
  );
}
