"use client";

import { ArrowDown, ArrowUp, ImagePlus, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { PhotoPicker, RecipePhoto, SourceLink, SourcePhotos, errorText, hostOf } from "@/components/recipe-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { prepareRecipeImage, useSaveRecipe, type RecipeImageEdit } from "@/hooks/use-recipes";
import { parseAmount } from "@/lib/recipe-amounts";
import {
  RECIPE_INGREDIENT_NAME_MAX,
  RECIPE_INGREDIENTS_MAX,
  RECIPE_NOTE_MAX,
  RECIPE_SERVINGS_MAX,
  RECIPE_STEP_MAX,
  RECIPE_STEPS_MAX,
  RECIPE_TITLE_MAX,
  RECIPE_UNIT_MAX,
  ingredientToInput,
  normalizeRecipe,
  recipePath,
  type Recipe,
  type RecipeInput,
  type RecipePreview,
} from "@/lib/recipes";

type Row = { key: number; name: string; amount: string; unit: string; note: string };
type Step = { key: number; text: string };

const UNITS = ["cup", "cups", "tablespoon", "teaspoon", "tbsp", "tsp", "ounce", "pound", "g", "kg", "ml", "can", "clove", "pinch", "stick", "package"];
const MISSING: Record<string, string> = {
  title: "a title",
  baseServings: "the number of servings",
  ingredients: "ingredients",
  instructions: "instructions",
};

const blankRow = (key: number): Row => ({ key, name: "", amount: "", unit: "", note: "" });
const isBlank = (row: Row) => !row.name.trim() && !row.amount.trim() && !row.unit.trim() && !row.note.trim();

function move<T>(list: T[], index: number, by: number) {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + by, 0, item);
  return next;
}

export function RecipeForm({
  recipe,
  preview,
  onDone,
}: {
  recipe?: Recipe;
  preview?: RecipePreview;
  onDone?: () => void;
}) {
  const router = useRouter();
  const uid = useId();
  const save = useSaveRecipe();
  const initialIngredients = recipe?.ingredients.map(ingredientToInput) ?? preview?.draft.ingredients ?? [];
  const initialSteps = recipe?.instructions ?? preview?.draft.instructions ?? [];
  const counter = useRef(1000);
  const nextKey = () => (counter.current += 1);

  const [savedId, setSavedId] = useState(recipe?.id ?? null);
  const [title, setTitle] = useState(recipe?.title ?? preview?.draft.title ?? "");
  const [servings, setServings] = useState(String(recipe?.baseServings ?? preview?.draft.baseServings ?? ""));
  const [rows, setRows] = useState<Row[]>(
    initialIngredients.length ? initialIngredients.map((row, key) => ({ ...row, key })) : [blankRow(0)],
  );
  const [steps, setSteps] = useState<Step[]>(
    (initialSteps.length ? initialSteps : [""]).map((text, key) => ({ key, text })),
  );
  const [shared, setShared] = useState(recipe?.visibility === "extended");
  const [image, setImage] = useState<RecipeImageEdit>(null);
  const importedImage = preview?.imageUrl ?? null;
  const [imagePreview, setImagePreview] = useState<string | null>(recipe?.imageUrl ?? importedImage);
  const [error, setError] = useState("");

  const sourceUrl = recipe?.sourceUrl ?? preview?.sourceUrl ?? null;
  const sourceImages = recipe?.sourceImageUrls ?? preview?.sourceImageUrls ?? [];
  const sideBySide = Boolean(preview) && sourceImages.length > 0;

  function leave(href: string) {
    router.push(href);
    onDone?.();
  }

  function patchRow(key: number, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function pickImage(file: File) {
    setError("");
    try {
      const blob = await prepareRecipeImage(file, "dish");
      setImage(blob);
      if (imagePreview?.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreview);
      }
      setImagePreview(URL.createObjectURL(blob));
    } catch (caught) {
      setError(errorText(caught, "That image could not be read"));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const input: RecipeInput = {
      title,
      baseServings: Number(servings),
      ingredients: rows.filter((row) => !isBlank(row)).map(({ name, amount, unit, note }) => ({ name, amount, unit, note })),
      instructions: steps.map((step) => step.text.trim()).filter(Boolean),
      visibility: shared ? "extended" : "immediate",
      ...(savedId || !preview
        ? {}
        : {
            sourceToken: preview.sourceToken,
            ...(importedImage && imagePreview !== importedImage ? { skipImportedImage: true } : {}),
          }),
    };
    try {
      normalizeRecipe(input);
      const result = await save.mutateAsync({ id: savedId, input, image });
      if (result.imageError) {
        setSavedId(result.recipe.id);
        setError(`The recipe was saved, but the photo was not: ${result.imageError}`);
        return;
      }
      leave(recipePath(result.recipe.id));
    } catch (caught) {
      setError(errorText(caught, "Could not save this recipe"));
    }
  }

  const missing = preview?.missing.map((field) => MISSING[field] ?? field) ?? [];

  return (
    <div className={sideBySide ? "grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : "max-w-3xl"}>
      <form className="flex min-w-0 flex-col gap-6" onSubmit={submit} noValidate>
        {preview ? (
          <div className="flex flex-col gap-1 rounded-lg border bg-muted/50 p-3 text-sm" role="status">
            <p className="font-medium">Check the imported recipe before saving.</p>
            {missing.length ? <p>We could not find {missing.join(", ")}. Please fill that in.</p> : null}
            {preview.warnings.map((warning, index) => (
              <p key={index}>{warning}</p>
            ))}
          </div>
        ) : null}
        {sourceUrl ? (
          <div>
            <SourceLink url={sourceUrl}>View original on {hostOf(sourceUrl)}</SourceLink>
          </div>
        ) : null}
        {!sideBySide && sourceImages.length ? (
          <details className="text-sm">
            <summary className="cursor-pointer underline underline-offset-4">View original</summary>
            <div className="mt-3 max-w-md">
              <SourcePhotos urls={sourceImages} />
            </div>
          </details>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${uid}-title`}>Title</Label>
            <Input id={`${uid}-title`} value={title} maxLength={RECIPE_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Grandma's pancakes" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${uid}-servings`}>Servings</Label>
            <Input
              id={`${uid}-servings`}
              type="number"
              inputMode="numeric"
              min={1}
              max={RECIPE_SERVINGS_MAX}
              value={servings}
              aria-invalid={Boolean(preview?.missing.includes("baseServings")) && !servings}
              onChange={(e) => setServings(e.target.value)}
              placeholder="4"
            />
          </div>
        </div>

        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className="mb-3 font-semibold">Ingredients</legend>
          <datalist id={`${uid}-units`}>
            {UNITS.map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
          {rows.map((row, index) => {
            const n = index + 1;
            const badAmount = Boolean(row.amount.trim()) && !parseAmount(row.amount);
            return (
              <div
                key={row.key}
                role="group"
                aria-label={`Ingredient ${n}`}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] gap-2 rounded-lg border p-2 sm:grid-cols-[5.5rem_7rem_minmax(0,1fr)_auto]"
              >
                <Input aria-label={`Amount for ingredient ${n}`} placeholder="Amount" value={row.amount} aria-invalid={badAmount} onChange={(e) => patchRow(row.key, { amount: e.target.value })} />
                <Input aria-label={`Unit for ingredient ${n}`} placeholder="Unit" list={`${uid}-units`} maxLength={RECIPE_UNIT_MAX} value={row.unit} onChange={(e) => patchRow(row.key, { unit: e.target.value })} />
                <Input className="col-span-3 sm:col-span-1" aria-label={`Name for ingredient ${n}`} placeholder="Ingredient" maxLength={RECIPE_INGREDIENT_NAME_MAX} value={row.name} onChange={(e) => patchRow(row.key, { name: e.target.value })} />
                <Button type="button" size="icon" variant="ghost" className="col-start-3 row-start-1 sm:col-start-4" aria-label={`Remove ingredient ${n}`} onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}>
                  <X aria-hidden />
                </Button>
                <Input className="col-span-3" aria-label={`Note for ingredient ${n}`} placeholder="Note, such as diced or to taste (optional)" maxLength={RECIPE_NOTE_MAX} value={row.note} onChange={(e) => patchRow(row.key, { note: e.target.value })} />
                {badAmount ? <p className="col-span-full text-xs text-destructive">Use an amount like 1 1/2, 0.5, or 2-3.</p> : null}
              </div>
            );
          })}
          <div>
            <Button type="button" variant="outline" disabled={rows.length >= RECIPE_INGREDIENTS_MAX} onClick={() => {
              const row = blankRow(nextKey());
              setRows((current) => [...current, row]);
            }}>
              <Plus aria-hidden /> Add ingredient
            </Button>
          </div>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className="mb-3 font-semibold">Instructions</legend>
          {steps.map((step, index) => (
            <div key={step.key} className="flex items-start gap-2">
              <span className="w-5 pt-2 text-sm text-muted-foreground" aria-hidden>{index + 1}.</span>
              <Textarea
                aria-label={`Step ${index + 1}`}
                value={step.text}
                maxLength={RECIPE_STEP_MAX}
                onChange={(e) => setSteps((current) => current.map((s) => (s.key === step.key ? { ...s, text: e.target.value } : s)))}
              />
              <div className="flex flex-col-reverse sm:flex-row-reverse">
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove step ${index + 1}`} onClick={() => setSteps((current) => current.filter((s) => s.key !== step.key))}>
                  <X aria-hidden />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${index + 1} up`} disabled={index === 0} onClick={() => setSteps((current) => move(current, index, -1))}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${index + 1} down`} disabled={index === steps.length - 1} onClick={() => setSteps((current) => move(current, index, 1))}>
                  <ArrowDown aria-hidden />
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button type="button" variant="outline" disabled={steps.length >= RECIPE_STEPS_MAX} onClick={() => {
              const step = { key: nextKey(), text: "" };
              setSteps((current) => [...current, step]);
            }}>
              <Plus aria-hidden /> Add step
            </Button>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 font-semibold">Photo of the dish</legend>
          {imagePreview ? <RecipePhoto src={imagePreview} alt="Dish preview" className="max-h-56 w-fit max-w-full rounded-lg object-cover" /> : null}
          <div className="flex flex-wrap gap-2">
            <PhotoPicker label="Dish photo file" onPick={([file]) => void pickImage(file)}>
              <ImagePlus aria-hidden /> {imagePreview ? "Change photo" : "Add photo"}
            </PhotoPicker>
            {imagePreview ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setImage(recipe?.imageUrl ? "remove" : null);
                  setImagePreview(null);
                }}
              >
                Remove photo
              </Button>
            ) : null}
          </div>
        </fieldset>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>
            Share with extended family
            <span className="block text-muted-foreground">Connected families can view this recipe but cannot change it.</span>
          </span>
        </label>

        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save recipe"}</Button>
          <Button type="button" variant="outline" disabled={save.isPending} onClick={() => leave(savedId ? recipePath(savedId) : "/recipes")}>
            Cancel
          </Button>
        </div>
      </form>
      {sideBySide ? (
        <aside aria-label="Original recipe" className="order-first flex flex-col gap-2 lg:sticky lg:top-0 lg:order-none lg:max-h-[80vh] lg:overflow-y-auto">
          <h3 className="font-semibold">Original</h3>
          <div className="max-h-80 overflow-y-auto lg:max-h-none">
            <SourcePhotos urls={sourceImages} />
          </div>
        </aside>
      ) : null}
    </div>
  );
}
