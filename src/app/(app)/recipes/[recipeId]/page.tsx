import { Suspense } from "react";
import { RecipeDetail } from "@/components/recipe-detail";

export const instant = false;

export default async function RecipePage({ params }: { params: Promise<{ recipeId: string }> }) {
  const { recipeId } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading recipes…</p>}>
      <RecipeDetail recipeId={recipeId} />
    </Suspense>
  );
}
