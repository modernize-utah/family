import { Suspense } from "react";
import { RecipeUpload } from "@/components/recipe-upload";

export const instant = false;

export default async function RecipeUploadPage({ params }: { params: Promise<{ uploadId: string }> }) {
  const { uploadId } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading recipes…</p>}>
      <RecipeUpload uploadId={uploadId} />
    </Suspense>
  );
}
