"use client";

import { ChefHat } from "lucide-react";
import { FormEvent, useState } from "react";
import { MealInstructions } from "@/components/meal-instructions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Recipe } from "@/lib/recipes";
import type { Meal, MealInput, MealItemInput, MealRuleSet } from "@/server/meals/types";

const selectClass = "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

type DraftItem = MealItemInput;
type RecipeOption = Pick<Recipe, "id" | "title" | "shared" | "familyName">;

export function MealBuilderDialog({
  open,
  onOpenChange,
  ruleSets,
  defaultRuleSetId,
  canChooseRuleSet,
  meal,
  saving,
  onSave,
  requestNote,
  recipes = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ruleSets: MealRuleSet[];
  defaultRuleSetId: string | null;
  canChooseRuleSet: boolean;
  meal?: Meal | null;
  saving: boolean;
  onSave: (input: MealInput) => Promise<void>;
  requestNote?: string;
  recipes?: RecipeOption[];
}) {
  const initialRuleSetId = meal?.ruleSetId ?? defaultRuleSetId ?? "";
  const [name, setName] = useState(meal?.name ?? "");
  const [ruleSetId, setRuleSetId] = useState(initialRuleSetId);
  const [items, setItems] = useState<DraftItem[]>(meal?.items.map((item) => (item.recipeId ? { name: item.name, recipeId: item.recipeId } : { name: item.name })) ?? []);
  const [itemName, setItemName] = useState("");
  const [error, setError] = useState("");

  const ruleSet = ruleSets.find((set) => set.id === (canChooseRuleSet ? ruleSetId : defaultRuleSetId)) ?? null;
  const pendingItem = itemName.trim();
  const allItems = pendingItem ? [...items, { name: pendingItem }] : items;
  const ready = allItems.length > 0;
  const available = recipes.filter((recipe) => !items.some((item) => item.recipeId === recipe.id));
  const ownRecipes = available.filter((recipe) => !recipe.shared);
  const sharedRecipes = available.filter((recipe) => recipe.shared);

  function addRecipe(id: string) {
    const recipe = recipes.find((entry) => entry.id === id);
    if (!recipe) {
      return;
    }
    setItems((current) => [...current, { name: recipe.title, recipeId: recipe.id }]);
    if (!name.trim()) {
      setName(recipe.title.slice(0, 80));
    }
  }

  function addItem() {
    if (!pendingItem) {
      return;
    }
    setItems((current) => [...current, { name: pendingItem }]);
    setItemName("");
  }

  async function save(submit: boolean) {
    setError("");
    try {
      await onSave({
        name,
        ruleSetId: canChooseRuleSet ? ruleSetId || null : defaultRuleSetId,
        items: allItems,
        submit,
      });
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this meal");
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save(true);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{meal ? "Edit meal" : "Add a meal"}</DialogTitle>
          <DialogDescription className="break-words">{requestNote || "Name the meal and add each part."}</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="meal-name">Meal name</Label>
            <Input
              id="meal-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Tacos"
              required
            />
          </div>
          {canChooseRuleSet && ruleSets.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="meal-rule-set">Rule set</Label>
              <select
                id="meal-rule-set"
                className={selectClass}
                value={ruleSetId}
                onChange={(event) => setRuleSetId(event.target.value)}
              >
                {ruleSets.map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.name}
                    {set.isDefault ? " (default)" : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <MealInstructions ruleSet={ruleSet} />
          {recipes.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="meal-recipe">Add a recipe</Label>
              <select
                id="meal-recipe"
                className={selectClass}
                value=""
                disabled={available.length === 0}
                onChange={(event) => addRecipe(event.target.value)}
              >
                <option value="">{available.length ? "Choose a recipe" : "Every recipe is added"}</option>
                {ownRecipes.length ? (
                  <optgroup label="Our recipes">
                    {ownRecipes.map((recipe) => (
                      <option key={recipe.id} value={recipe.id}>{recipe.title}</option>
                    ))}
                  </optgroup>
                ) : null}
                {sharedRecipes.length ? (
                  <optgroup label="Shared with us">
                    {sharedRecipes.map((recipe) => (
                      <option key={recipe.id} value={recipe.id}>
                        {recipe.familyName ? `${recipe.title} (${recipe.familyName})` : recipe.title}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label htmlFor="meal-item">Add to this meal</Label>
            <div className="flex gap-2">
              <Input
                id="meal-item"
                value={itemName}
                onChange={(event) => setItemName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    addItem();
                  }
                }}
                placeholder="Chicken"
              />
              <Button type="button" variant="outline" onClick={addItem}>
                Add item
              </Button>
            </div>
          </div>
          {items.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {items.map((item, index) => (
                <li key={`${item.name}-${index}`} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2 break-words">
                    {item.recipeId ? <ChefHat className="size-4 shrink-0 text-muted-foreground" aria-label="Recipe" /> : null}
                    {item.name}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={saving || !name.trim()} onClick={() => void save(false)}>
              Save draft
            </Button>
            <Button type="submit" disabled={saving || !ready || !name.trim()}>
              {canChooseRuleSet ? "Save to catalog" : "Submit suggestion"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
