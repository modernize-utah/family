"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDefaultFamily, useFamilyMembers } from "@/hooks/use-families";
import {
  useCreateMealRuleSet,
  useDeleteMealRuleSet,
  useMealRuleSets,
  useUpdateMealRuleSet,
} from "@/hooks/use-meals";
import { useMe } from "@/hooks/use-me";
import { canManageMeals } from "@/server/family/constants";
import type { MealRuleSet } from "@/server/meals/types";

const WEEKDAYS = [
  { id: 0, label: "Sun" },
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
];

type RuleDraft = { kind: "require" | "forbid"; label: string };

function emptyDraft() {
  return {
    name: "",
    isDefault: false,
    daysOfWeek: [] as number[],
    requiresPermission: false,
    birthdayOnly: false,
    rules: [] as RuleDraft[],
  };
}

function draftFromSet(ruleSet: MealRuleSet) {
  return {
    name: ruleSet.name,
    isDefault: ruleSet.isDefault,
    daysOfWeek: ruleSet.daysOfWeek,
    requiresPermission: ruleSet.requiresPermission,
    birthdayOnly: ruleSet.birthdayOnly,
    rules: ruleSet.rules.map((rule) => ({ kind: rule.kind, label: rule.label })),
  };
}

export function MealsSettingsPanel() {
  const family = useDefaultFamily();
  const members = useFamilyMembers(family.data?.id ?? "");
  const me = useMe();
  const self = members.data?.find((member) => member.personId === me.data?.person.id);
  const canManage = Boolean(self && canManageMeals(self));
  const familyId = family.data?.id ?? "";
  const ruleSets = useMealRuleSets(familyId);
  const createRuleSet = useCreateMealRuleSet(familyId);
  const updateRuleSet = useUpdateMealRuleSet(familyId);
  const deleteRuleSet = useDeleteMealRuleSet(familyId);
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ruleKind, setRuleKind] = useState<"require" | "forbid">("require");
  const [ruleLabel, setRuleLabel] = useState("");
  const [error, setError] = useState("");

  function startEdit(ruleSet: MealRuleSet) {
    setEditingId(ruleSet.id);
    setDraft(draftFromSet(ruleSet));
    setError("");
  }

  function addRule() {
    const label = ruleLabel.trim();
    if (!label) {
      return;
    }
    setDraft((current) => ({ ...current, rules: [...current.rules, { kind: ruleKind, label }] }));
    setRuleLabel("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (editingId) {
        await updateRuleSet.mutateAsync({ ruleSetId: editingId, input: draft });
      } else {
        await createRuleSet.mutateAsync(draft);
      }
      setEditingId(null);
      setDraft(emptyDraft());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this rule set");
    }
  }

  if (family.isLoading || members.isLoading || ruleSets.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading meal rules…</p>;
  }

  if (!family.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Meal rules</CardTitle>
          <CardDescription>Create or join a family to manage meal rules.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold">Meal rules</h2>
        <p className="text-sm text-muted-foreground">
          Named rule sets for {family.data.name}. Member suggestions use the default set.
        </p>
      </div>
      {(ruleSets.data ?? []).map((ruleSet) => (
        <Card key={ruleSet.id}>
          <CardHeader>
            <CardTitle>
              {ruleSet.name}
              {ruleSet.isDefault ? " · Default" : ""}
            </CardTitle>
            <CardDescription>
              {ruleSet.rules.length === 0
                ? "No rules"
                : ruleSet.rules.map((rule) => `${rule.kind === "forbid" ? "Cannot include" : "Must have"} ${rule.label}`).join(" · ")}
            </CardDescription>
          </CardHeader>
          {canManage ? (
            <CardContent className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => startEdit(ruleSet)}>
                Edit
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => deleteRuleSet.mutate(ruleSet.id)}
              >
                Delete
              </Button>
            </CardContent>
          ) : null}
        </Card>
      ))}
      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>{editingId ? "Edit rule set" : "New rule set"}</CardTitle>
            <CardDescription>Examples: Weekday, Weekend, Sunday Meal, Birthday Meal.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-4" onSubmit={onSubmit}>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rule-set-name">Name</Label>
                <Input
                  id="rule-set-name"
                  value={draft.name}
                  onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                  required
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.isDefault}
                  onChange={(event) => setDraft((current) => ({ ...current, isDefault: event.target.checked }))}
                />
                Use as the default for meal suggestions
              </label>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Days this set can be used</p>
                <p className="text-sm text-muted-foreground">Leave every day off to allow any day.</p>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((day) => {
                    const selected = draft.daysOfWeek.includes(day.id);
                    return (
                      <Button
                        key={day.id}
                        type="button"
                        size="sm"
                        variant={selected ? "secondary" : "outline"}
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            daysOfWeek: selected
                              ? current.daysOfWeek.filter((value) => value !== day.id)
                              : [...current.daysOfWeek, day.id],
                          }))
                        }
                      >
                        {day.label}
                      </Button>
                    );
                  })}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.requiresPermission}
                  onChange={(event) => setDraft((current) => ({ ...current, requiresPermission: event.target.checked }))}
                />
                A parent must allow this set on the day it is used
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.birthdayOnly}
                  onChange={(event) => setDraft((current) => ({ ...current, birthdayOnly: event.target.checked }))}
                />
                Only on a family birthday
              </label>
              <div className="flex flex-col gap-2">
                <Label htmlFor="rule-label">Add a rule</Label>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    value={ruleKind}
                    onChange={(event) => setRuleKind(event.target.value as "require" | "forbid")}
                  >
                    <option value="require">Must have</option>
                    <option value="forbid">Cannot include</option>
                  </select>
                  <Input
                    id="rule-label"
                    value={ruleLabel}
                    onChange={(event) => setRuleLabel(event.target.value)}
                    placeholder="protein source"
                  />
                  <Button type="button" variant="outline" onClick={addRule}>
                    Add rule
                  </Button>
                </div>
                <ul className="flex flex-col gap-1 text-sm">
                  {draft.rules.map((rule, index) => (
                    <li key={`${rule.kind}-${rule.label}-${index}`} className="flex items-center justify-between gap-2">
                      <span>
                        {rule.kind === "forbid" ? "Cannot include" : "Must have"} {rule.label}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            rules: current.rules.filter((_, ruleIndex) => ruleIndex !== index),
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={createRuleSet.isPending || updateRuleSet.isPending}>
                  {editingId ? "Save rule set" : "Create rule set"}
                </Button>
                {editingId ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingId(null);
                      setDraft(emptyDraft());
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">A parent or guardian can change these rules.</p>
      )}
    </div>
  );
}
