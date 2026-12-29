"use client";

import { ArrowLeft, Minus, Pencil, Plus, Printer, Share2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useState } from "react";
import { RecipePhoto, SourceLink, SourcePhotos, errorText, hostOf, servingsLabel } from "@/components/recipe-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeleteRecipe, useRecipe, useShareRecipe } from "@/hooks/use-recipes";
import { formatMeasure } from "@/lib/recipe-amounts";
import { RECIPE_SERVINGS_MAX, isServings, recipePath, type Recipe } from "@/lib/recipes";

function ShareDialog({ recipe, open, onOpenChange }: { recipe: Recipe; open: boolean; onOpenChange: (open: boolean) => void }) {
  const share = useShareRecipe(recipe.id);
  const [status, setStatus] = useState("");
  const shared = recipe.visibility === "extended";
  const link = open ? new URL(recipePath(recipe.id), window.location.origin).toString() : "";

  async function copy(prefix = "") {
    try {
      await navigator.clipboard.writeText(link);
      setStatus(`${prefix}Link copied.`);
    } catch {
      setStatus(`${prefix}Copy the link below to send it.`);
    }
  }

  async function change(next: "immediate" | "extended") {
    setStatus("");
    try {
      await share.mutateAsync(next);
    } catch (caught) {
      setStatus(errorText(caught, "Could not update sharing"));
      return;
    }
    if (next === "extended") {
      await copy("Shared with extended family. ");
    } else {
      setStatus("Only your immediate family can see this recipe now.");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setStatus("");
        onOpenChange(value);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share recipe</DialogTitle>
          <DialogDescription>
            {shared
              ? "Connected families can view this recipe after signing in. They cannot change it."
              : "Share this recipe with connected families. They can view it after signing in but cannot change it."}
          </DialogDescription>
        </DialogHeader>
        {shared ? (
          <Input readOnly aria-label="Recipe link" value={link} onFocus={(e) => e.currentTarget.select()} />
        ) : null}
        <div className="flex flex-wrap gap-2">
          {shared ? (
            <>
              <Button type="button" onClick={() => void copy()}>Copy link</Button>
              <Button type="button" variant="outline" disabled={share.isPending} onClick={() => void change("immediate")}>Stop sharing</Button>
            </>
          ) : (
            <Button type="button" disabled={share.isPending} onClick={() => void change("extended")}>
              Share and copy link
            </Button>
          )}
        </div>
        {status ? <p className="text-sm text-muted-foreground" role="status">{status}</p> : null}
      </DialogContent>
    </Dialog>
  );
}

export function RecipeView({ recipe }: { recipe: Recipe }) {
  const uid = useId();
  const router = useRouter();
  const remove = useDeleteRecipe(recipe.id);
  const [servings, setServings] = useState(recipe.baseServings);
  const [typed, setTyped] = useState(String(recipe.baseServings));
  const [dialog, setDialog] = useState<"share" | "source" | "delete" | null>(null);

  useLayoutEffect(() => () => setDialog(null), []);

  function set(value: number) {
    const next = Math.min(RECIPE_SERVINGS_MAX, Math.max(1, value));
    setServings(next);
    setTyped(String(next));
  }
  const toggle = (name: NonNullable<typeof dialog>) => (open: boolean) => setDialog(open ? name : null);
  const scaled = servings !== recipe.baseServings;

  return (
    <article data-print-recipe className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link href="/recipes"><ArrowLeft aria-hidden /> All recipes</Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => window.print()}><Printer aria-hidden /> Print</Button>
          {recipe.canEdit ? (
            <>
              <Button type="button" variant="outline" onClick={() => setDialog("share")}><Share2 aria-hidden /> Share</Button>
              <Button asChild variant="outline">
                <Link href={`${recipePath(recipe.id)}/edit`}><Pencil aria-hidden /> Edit</Link>
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Delete recipe" title="Delete" onClick={() => setDialog("delete")}>
                <Trash2 aria-hidden />
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold break-words">{recipe.title}</h2>
        <p className="hidden print:block">
          {servingsLabel(servings)}
          {scaled ? ` (scaled from ${recipe.baseServings})` : ""}
        </p>
        {recipe.shared ? (
          <p className="text-sm text-muted-foreground">Shared by {recipe.familyName || "extended family"}</p>
        ) : recipe.visibility === "extended" ? (
          <Badge variant="secondary" className="print:hidden">Shared with extended family</Badge>
        ) : null}
        {recipe.sourceUrl ? (
          <>
            <div className="print:hidden">
              <SourceLink url={recipe.sourceUrl}>View original on {hostOf(recipe.sourceUrl)}</SourceLink>
            </div>
            <p className="hidden text-xs break-all print:block">Source: {recipe.sourceUrl}</p>
          </>
        ) : null}
        {recipe.sourceImageUrls.length ? (
          <div className="print:hidden">
            <button type="button" className="text-sm underline underline-offset-4" onClick={() => setDialog("source")}>
              View original
            </button>
          </div>
        ) : null}
      </div>

      {recipe.imageUrl ? (
        <RecipePhoto src={recipe.imageUrl} alt={recipe.title} className="max-h-96 w-full rounded-xl object-cover print:max-h-56 print:w-auto print:self-start" />
      ) : null}

      <section aria-labelledby={`${uid}-ingredients`} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id={`${uid}-ingredients`} className="text-lg font-semibold">Ingredients</h3>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Label htmlFor={`${uid}-servings`}>Servings</Label>
            <Button type="button" size="icon" variant="outline" aria-label="Fewer servings" disabled={servings <= 1} onClick={() => set(servings - 1)}>
              <Minus aria-hidden />
            </Button>
            <Input
              id={`${uid}-servings`}
              type="number"
              inputMode="numeric"
              min={1}
              max={RECIPE_SERVINGS_MAX}
              className="w-20 text-center"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                const value = Number(e.target.value);
                if (isServings(value)) setServings(value);
              }}
              onBlur={() => setTyped(String(servings))}
            />
            <Button type="button" size="icon" variant="outline" aria-label="More servings" disabled={servings >= RECIPE_SERVINGS_MAX} onClick={() => set(servings + 1)}>
              <Plus aria-hidden />
            </Button>
            {scaled ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => set(recipe.baseServings)}>
                Reset to {recipe.baseServings}
              </Button>
            ) : null}
          </div>
        </div>
        <ul className="flex flex-col divide-y rounded-lg border print:border-0" aria-live="polite">
          {recipe.ingredients.map((item) => {
            const { amount, unit } = formatMeasure(item, recipe.baseServings, servings);
            const measure = [amount, unit].filter(Boolean).join(" ");
            return (
              <li key={item.id} className="break-inside-avoid px-3 py-2 break-words print:px-0 print:py-1">
                {measure ? <span className="font-medium">{measure} </span> : null}
                {item.name}
                {item.note ? <span className="text-muted-foreground">, {item.note}</span> : null}
              </li>
            );
          })}
        </ul>
      </section>

      {recipe.instructions.length ? (
        <section aria-labelledby={`${uid}-steps`} className="flex flex-col gap-3">
          <h3 id={`${uid}-steps`} className="text-lg font-semibold">Instructions</h3>
          {scaled ? (
            <p className="text-sm text-muted-foreground">Amounts written inside the steps are for the original {servingsLabel(recipe.baseServings)}.</p>
          ) : null}
          <ol className="flex list-decimal flex-col gap-3 pl-6">
            {recipe.instructions.map((step, index) => (
              <li key={index} className="break-inside-avoid break-words whitespace-pre-line">{step}</li>
            ))}
          </ol>
        </section>
      ) : null}

      {recipe.canEdit ? <ShareDialog recipe={recipe} open={dialog === "share"} onOpenChange={toggle("share")} /> : null}
      <Dialog open={dialog === "source"} onOpenChange={toggle("source")}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Original recipe</DialogTitle>
            <DialogDescription>Select a photo to open it full size.</DialogDescription>
          </DialogHeader>
          <SourcePhotos urls={recipe.sourceImageUrls} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "delete"} onOpenChange={toggle("delete")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this recipe?</DialogTitle>
            <DialogDescription>“{recipe.title}” will be removed for everyone. Meals that use it keep the name.</DialogDescription>
          </DialogHeader>
          {remove.error ? <p className="text-sm text-destructive" role="alert">{errorText(remove.error, "Could not delete")}</p> : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    setDialog(null);
                    router.push("/recipes");
                  },
                })
              }
            >
              Delete
            </Button>
            <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}

export function RecipeDetail({ recipeId }: { recipeId: string }) {
  const query = useRecipe(recipeId);
  if (query.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading recipe…</p>;
  }
  if (!query.data || query.isError) {
    return (
      <div className="flex flex-col items-start gap-3 text-sm">
        <p className="text-muted-foreground">This recipe could not be found, or it is no longer shared with you.</p>
        <Button asChild variant="outline"><Link href="/recipes">All recipes</Link></Button>
      </div>
    );
  }
  return <RecipeView key={`${query.data.id}:${query.data.baseServings}`} recipe={query.data} />;
}
