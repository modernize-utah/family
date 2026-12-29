"use client";

import { FormEvent, useState } from "react";
import { MealInstructions } from "@/components/meal-instructions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Meal, MealInput, MealRuleSet } from "@/server/meals/types";

const selectClass = "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

type DraftItem = { name: string };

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
}) {
  const initialRuleSetId = meal?.ruleSetId ?? defaultRuleSetId ?? "";
  const [name, setName] = useState(meal?.name ?? "");
  const [ruleSetId, setRuleSetId] = useState(initialRuleSetId);
  const [items, setItems] = useState<DraftItem[]>(meal?.items.map((item) => ({ name: item.name })) ?? []);
  const [itemName, setItemName] = useState("");
  const [error, setError] = useState("");

  const ruleSet = ruleSets.find((set) => set.id === (canChooseRuleSet ? ruleSetId : defaultRuleSetId)) ?? null;
  const pendingItem = itemName.trim();
  const allItems = pendingItem ? [...items, { name: pendingItem }] : items;
  const ready = allItems.length > 0;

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
                  <span>{item.name}</span>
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
