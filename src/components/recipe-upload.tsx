"use client";

import { Camera } from "lucide-react";
import { PhotoPicker, SourcePhotos, errorText } from "@/components/recipe-shared";
import { Button } from "@/components/ui/button";
import { useRecipeUpload } from "@/hooks/use-recipes";
import { RECIPE_SOURCE_IMAGES_MAX } from "@/lib/recipes";

export function RecipeUpload({ uploadId }: { uploadId: string }) {
  const { photos, add, clear } = useRecipeUpload(uploadId);
  if (photos.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (!photos.data) {
    return <p className="text-sm text-destructive">{errorText(photos.error, "This upload link is not valid")}</p>;
  }
  const count = photos.data.length;
  const room = RECIPE_SOURCE_IMAGES_MAX - count;
  const busy = add.isPending || clear.isPending;
  const error = add.error ?? clear.error;
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h2 className="text-xl font-semibold">Add recipe photos</h2>
      <p className="text-sm text-muted-foreground" role="status">
        {count
          ? "Done adding pages? Go back to your assistant and tell it the photos are ready. Nothing is saved until you confirm there."
          : `Take or choose up to ${RECIPE_SOURCE_IMAGES_MAX} photos of one recipe for your assistant to read.`}
      </p>
      <div className="flex flex-wrap gap-2">
        <PhotoPicker multiple label="Recipe photo files" disabled={busy || room <= 0} onPick={(files) => add.mutate(files.slice(0, room))}>
          <Camera aria-hidden /> {add.isPending ? "Uploading…" : count ? "Add another page" : "Take or choose a photo"}
        </PhotoPicker>
        {count ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => clear.mutate()}>Start over</Button>
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{errorText(error, "The photo could not be uploaded")}</p> : null}
      <SourcePhotos urls={photos.data} />
    </div>
  );
}
