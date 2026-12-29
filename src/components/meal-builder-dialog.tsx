"use client";

import { FormEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mealSatisfiesRuleSet } from "@/lib/meal-rules";
import type { Meal, MealInput, MealRuleSet } from "@/server/meals/types";

const selectClass = "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

type DraftItem = { name: string; requirementLabel: string };

export function MealBuilderDialog({
  open,
  onOpenChange,
  ruleSets,
  defaultRuleSetId,
  canChooseRuleSet,
  meal,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ruleSets: MealRuleSet[];
  defaultRuleSetId: string | null;
  canChooseRuleSet: boolean;
  meal?: Meal | null;
  saving: boolean;
  onSave: (input: MealInput) => Promise<void>;
}) {
  const initialRuleSetId = meal?.ruleSetId ?? defaultRuleSetId ?? "";
  const [name, setName] = useState(meal?.name ?? "");
  const [ruleSetId, setRuleSetId] = useState(initialRuleSetId);
  const [items, setItems] = useState<DraftItem[]>(
    meal?.items.map((item) => ({ name: item.name, requirementLabel: item.requirementLabel })) ?? [],
  );
  const [itemName, setItemName] = useState("");
  const [itemRequirement, setItemRequirement] = useState("");
  const [forbidChecks, setForbidChecks] = useState<string[]>(meal?.forbidChecks ?? []);
  const [error, setError] = useState("");

  const ruleSet = ruleSets.find((set) => set.id === (canChooseRuleSet ? ruleSetId : defaultRuleSetId)) ?? null;
  const requireRules = ruleSet?.rules.filter((rule) => rule.kind === "require") ?? [];
  const forbidRules = ruleSet?.rules.filter((rule) => rule.kind === "forbid") ?? [];
  const ready = useMemo(
    () => items.length > 0 && mealSatisfiesRuleSet({ items, forbidChecks }, ruleSet?.rules ?? []),
    [forbidChecks, items, ruleSet],
  );

  function addItem() {
    const trimmed = itemName.trim();
    if (!trimmed) {
      return;
    }
    setItems((current) => [...current, { name: trimmed, requirementLabel: itemRequirement }]);
    setItemName("");
    setItemRequirement("");
  }

  async function save(submit: boolean) {
    setError("");
    try {
      await onSave({
        name,
        ruleSetId: canChooseRuleSet ? ruleSetId || null : defaultRuleSetId,
        items,
        forbidChecks,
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
          <DialogDescription>
            Name the meal, add each part, and tag what requirement it meets.
          </DialogDescription>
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
          ) : ruleSet ? (
            <p className="text-sm text-muted-foreground">This meal uses the {ruleSet.name} rules.</p>
          ) : (
            <p className="text-sm text-muted-foreground">No meal rules yet. Add the foods that belong on this meal.</p>
          )}
          {requireRules.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Must include</p>
              <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                {requireRules.map((rule) => (
                  <li key={rule.id}>{rule.label}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label htmlFor="meal-item">Add to this meal</Label>
            <Input
              id="meal-item"
              value={itemName}
              onChange={(event) => setItemName(event.target.value)}
              placeholder="Chicken"
            />
            {requireRules.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={itemRequirement === "" ? "secondary" : "outline"}
                  onClick={() => setItemRequirement("")}
                >
                  Extra
                </Button>
                {requireRules.map((rule) => (
                  <Button
                    key={rule.id}
                    type="button"
                    size="sm"
                    variant={itemRequirement === rule.label ? "secondary" : "outline"}
                    onClick={() => setItemRequirement(rule.label)}
                  >
                    {rule.label}
                  </Button>
                ))}
              </div>
            ) : null}
            <Button type="button" variant="outline" onClick={addItem}>
              Add item
            </Button>
          </div>
          {items.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {items.map((item, index) => (
                <li key={`${item.name}-${index}`} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <span>
                    {item.name}
                    {item.requirementLabel ? (
                      <span className="text-muted-foreground"> · {item.requirementLabel}</span>
                    ) : null}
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
          {forbidRules.map((rule) => (
            <label key={rule.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={forbidChecks.some((label) => label.toLowerCase() === rule.label.toLowerCase())}
                onChange={(event) => {
                  setForbidChecks((current) =>
                    event.target.checked
                      ? [...current.filter((label) => label.toLowerCase() !== rule.label.toLowerCase()), rule.label]
                      : current.filter((label) => label.toLowerCase() !== rule.label.toLowerCase()),
                  );
                }}
              />
              This meal does not include {rule.label}
            </label>
          ))}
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
