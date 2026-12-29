"use client";

import { Camera, Link2, Loader2, PencilLine } from "lucide-react";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { RecipeForm } from "@/components/recipe-form";
import { PhotoPicker, errorText } from "@/components/recipe-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePreviewRecipe, useRecipe, useRecipes } from "@/hooks/use-recipes";
import { RECIPE_SOURCE_IMAGES_MAX, recipePath, type RecipePreview } from "@/lib/recipes";

type Mode = "choose" | "blank" | "photo" | "url";

function NewRecipeFlow({ canImport, onDone }: { canImport: boolean; onDone: () => void }) {
  const uid = useId();
  const importer = usePreviewRecipe();
  const [mode, setMode] = useState<Mode>("choose");
  const [url, setUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<RecipePreview | null>(null);
  const [error, setError] = useState("");

  function choose(next: Mode) {
    setMode(next);
    setError("");
    setPreview(null);
  }

  async function run(source: { url: string } | { files: File[] }) {
    setError("");
    try {
      setPreview(await importer.mutateAsync(source));
    } catch (caught) {
      setError(errorText(caught, "That recipe could not be imported"));
    }
  }

  if (mode === "blank" || preview) {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={() => choose("choose")}>
            Start over
          </Button>
        </div>
        <RecipeForm preview={preview ?? undefined} onDone={onDone} />
      </div>
    );
  }

  const busy = importer.isPending;
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="How to start">
        <Button type="button" variant="outline" disabled={busy} onClick={() => choose("blank")}>
          <PencilLine aria-hidden /> Start blank
        </Button>
        <Button type="button" variant={mode === "photo" ? "secondary" : "outline"} aria-pressed={mode === "photo"} disabled={busy || !canImport} onClick={() => choose("photo")}>
          <Camera aria-hidden /> Upload photo
        </Button>
        <Button type="button" variant={mode === "url" ? "secondary" : "outline"} aria-pressed={mode === "url"} disabled={busy || !canImport} onClick={() => choose("url")}>
          <Link2 aria-hidden /> Paste URL
        </Button>
      </div>
      {!canImport ? (
        <p className="text-sm text-muted-foreground">Importing is unavailable right now. You can still start blank.</p>
      ) : null}

      {mode === "photo" ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">
            Take or choose up to {RECIPE_SOURCE_IMAGES_MAX} photos of one recipe. AI reads them and fills in the form for you to check.
          </p>
          {files.length ? (
            <ol className="list-decimal pl-5 text-sm">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="break-all">{file.name}</li>
              ))}
            </ol>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <PhotoPicker
              multiple
              label="Recipe photo files"
              disabled={busy || files.length >= RECIPE_SOURCE_IMAGES_MAX}
              onPick={(picked) => {
                const all = [...files, ...picked];
                setError(all.length > RECIPE_SOURCE_IMAGES_MAX ? `Only the first ${RECIPE_SOURCE_IMAGES_MAX} photos were kept.` : "");
                setFiles(all.slice(0, RECIPE_SOURCE_IMAGES_MAX));
              }}
            >
              {files.length ? "Add another page" : "Choose photos"}
            </PhotoPicker>
            {files.length ? (
              <>
                <Button type="button" disabled={busy} onClick={() => void run({ files })}>Read recipe</Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => setFiles([])}>Clear</Button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {mode === "url" ? (
        <form
          className="flex flex-col gap-3 rounded-lg border p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void run({ url });
          }}
        >
          <Label htmlFor={`${uid}-url`}>Recipe link</Label>
          <Input id={`${uid}-url`} type="text" inputMode="url" placeholder="https://example.com/recipe" value={url} disabled={busy} onChange={(e) => setUrl(e.target.value)} />
          <p className="text-sm text-muted-foreground">Use a public page that needs no login. AI reads it and fills in the form for you to check.</p>
          <div>
            <Button type="submit" disabled={busy || !url.trim()}>Read recipe</Button>
          </div>
        </form>
      ) : null}

      {busy ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Reading the recipe. This can take a moment…
        </p>
      ) : null}
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
    </div>
  );
}

export function NewRecipe() {
  const list = useRecipes();
  // Next keeps visited pages alive, so a finished form is replaced with a fresh one.
  const [round, setRound] = useState(0);
  if (list.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (!list.data) {
    return <p className="text-sm text-destructive">Recipes could not be loaded.</p>;
  }
  if (!list.data.hasFamily) {
    return <p className="text-sm text-muted-foreground">Create or join a family to keep recipes.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">New recipe</h2>
      <NewRecipeFlow key={round} canImport={list.data.canImport} onDone={() => setRound((value) => value + 1)} />
    </div>
  );
}

export function EditRecipe({ recipeId }: { recipeId: string }) {
  const query = useRecipe(recipeId);
  const [round, setRound] = useState(0);
  if (query.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading recipe…</p>;
  }
  if (!query.data) {
    return <p className="text-sm text-destructive">{errorText(query.error, "Recipe not found")}</p>;
  }
  if (!query.data.canEdit) {
    return (
      <p className="text-sm text-muted-foreground">
        You cannot change this recipe.{" "}
        <Link className="underline" href={recipePath(recipeId)}>Back to recipe</Link>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Edit recipe</h2>
      <RecipeForm key={round} recipe={query.data} onDone={() => setRound((value) => value + 1)} />
    </div>
  );
}
