"use client";

import { useMemo, useState } from "react";
import { HiOutlineChevronLeft, HiOutlineChevronRight } from "react-icons/hi2";
import { MealBuilderDialog } from "@/components/meal-builder-dialog";
import { MealInstructions } from "@/components/meal-instructions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDefaultFamily, useFamilyMembers } from "@/hooks/use-families";
import {
  useAcceptMeal,
  useClearMealPlan,
  useCreateMeal,
  useGrantMealRuleSet,
  useMealsOverview,
  useRejectMeal,
  useSetMealPlan,
  useUpdateMeal,
} from "@/hooks/use-meals";
import {
  addDays,
  localDateKey,
  startOfWeek,
  WEEKDAY_LABELS,
} from "@/lib/calendar-view";
import {
  birthdaysOnDate,
  MEAL_SLOTS,
  ruleSetAvailableOnDate,
  type MealSlot,
} from "@/lib/meal-rules";
import type { Meal, MealRuleSet } from "@/server/meals/types";

const selectClass = "h-10 rounded-lg border border-input bg-transparent px-2.5 text-sm";

type Tab = "week" | "catalog" | "suggestions";

function weekKeys(cursor: Date) {
  const start = startOfWeek(cursor);
  return Array.from({ length: 7 }, (_, index) => localDateKey(addDays(start, index)));
}

export function MealsPanel() {
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const members = useFamilyMembers(familyId);
  const [cursor, setCursor] = useState(() => new Date());
  const days = useMemo(() => weekKeys(cursor), [cursor]);
  const overview = useMealsOverview(familyId, days[0] ?? "", days[6] ?? "");
  const createMeal = useCreateMeal(familyId);
  const updateMeal = useUpdateMeal(familyId);
  const acceptMeal = useAcceptMeal(familyId);
  const rejectMeal = useRejectMeal(familyId);
  const setPlan = useSetMealPlan(familyId);
  const clearPlan = useClearMealPlan(familyId);
  const grantRuleSet = useGrantMealRuleSet(familyId);
  const [tab, setTab] = useState<Tab>("week");
  const [slot, setSlot] = useState<MealSlot>("dinner");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<Meal | null>(null);
  const [planningDate, setPlanningDate] = useState<string | null>(null);
  const [planRuleSetId, setPlanRuleSetId] = useState("");
  const [planMealId, setPlanMealId] = useState("");
  const [planError, setPlanError] = useState("");

  const canManage = Boolean(overview.data?.canManage);
  const ruleSets = useMemo(() => overview.data?.ruleSets ?? [], [overview.data?.ruleSets]);
  const meals = overview.data?.meals ?? [];
  const catalog = meals.filter((meal) => meal.status === "accepted");
  const suggestions = meals.filter((meal) => meal.status !== "accepted");
  const pending = meals.filter((meal) => meal.status === "pending");
  const birthdayDates = (members.data ?? []).map((member) => member.person.birthDate);

  const availableRuleSets = useMemo(() => {
    if (!planningDate) {
      return [] as MealRuleSet[];
    }
    const birthdayOnDate = birthdaysOnDate(birthdayDates, planningDate);
    return ruleSets.filter((ruleSet) =>
      ruleSetAvailableOnDate(ruleSet, planningDate, {
        birthdayOnDate,
        granted: (overview.data?.grants ?? []).some(
          (grant) => grant.ruleSetId === ruleSet.id && grant.date === planningDate,
        ),
      }),
    );
  }, [birthdayDates, overview.data?.grants, planningDate, ruleSets]);

  const permissionRuleSets = useMemo(() => {
    if (!planningDate) {
      return [] as MealRuleSet[];
    }
    const birthdayOnDate = birthdaysOnDate(birthdayDates, planningDate);
    return ruleSets.filter(
      (ruleSet) =>
        ruleSet.requiresPermission &&
        ruleSetAvailableOnDate(
          { ...ruleSet, requiresPermission: false },
          planningDate,
          { birthdayOnDate, granted: true },
        ) &&
        !(overview.data?.grants ?? []).some((grant) => grant.ruleSetId === ruleSet.id && grant.date === planningDate),
    );
  }, [birthdayDates, overview.data?.grants, planningDate, ruleSets]);

  const selectedRuleSet = availableRuleSets.find((set) => set.id === planRuleSetId) ?? availableRuleSets[0] ?? null;

  function reviewRuleSet(meal: Meal) {
    return ruleSets.find((set) => set.id === meal.ruleSetId) ?? ruleSets.find((set) => set.isDefault);
  }

  function openBuilder(meal?: Meal) {
    setEditing(meal ?? null);
    setBuilderOpen(true);
  }

  function openPlanner(date: string) {
    setPlanningDate(date);
    setPlanError("");
    const existing = overview.data?.plans.find((plan) => plan.date === date && plan.slot === slot);
    setPlanMealId(existing?.mealId ?? "");
    setPlanRuleSetId(existing?.ruleSetId ?? "");
  }

  async function savePlan() {
    if (!planningDate || !planMealId) {
      return;
    }
    setPlanError("");
    try {
      await setPlan.mutateAsync({
        date: planningDate,
        slot,
        mealId: planMealId,
        ruleSetId: selectedRuleSet?.id ?? null,
      });
      setPlanningDate(null);
    } catch (caught) {
      setPlanError(caught instanceof Error ? caught.message : "Could not save this meal");
    }
  }

  if (family.isLoading || overview.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading meals…</p>;
  }
  if (!family.data) {
    return <p className="text-sm text-muted-foreground">Create or join a family to plan meals.</p>;
  }
  if (overview.isError || !overview.data) {
    return <p className="text-sm text-destructive">Meals could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Meals</h1>
          <p className="text-sm text-muted-foreground">
            Suggest meals for {family.data.name}. A parent accepts them into the catalog and plans the week.
          </p>
        </div>
        <Button type="button" onClick={() => openBuilder()}>
          {canManage ? "Add meal" : "Suggest a meal"}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["week", "This week"],
            ["catalog", "Catalog"],
            ["suggestions", canManage ? `Suggestions${pending.length ? ` (${pending.length})` : ""}` : "My suggestions"],
          ] as Array<[Tab, string]>
        ).map(([id, label]) => (
          <Button key={id} type="button" variant={tab === id ? "secondary" : "outline"} onClick={() => setTab(id)}>
            {label}
          </Button>
        ))}
      </div>

      {tab === "week" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button type="button" size="icon-sm" variant="outline" onClick={() => setCursor(addDays(cursor, -7))} aria-label="Previous week">
                <HiOutlineChevronLeft />
              </Button>
              <p className="text-sm font-medium">
                {days[0]} – {days[6]}
              </p>
              <Button type="button" size="icon-sm" variant="outline" onClick={() => setCursor(addDays(cursor, 7))} aria-label="Next week">
                <HiOutlineChevronRight />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {MEAL_SLOTS.map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={slot === value ? "secondary" : "outline"}
                  onClick={() => setSlot(value)}
                >
                  {value[0]?.toUpperCase()}
                  {value.slice(1)}
                </Button>
              ))}
            </div>
          </div>
          <div className="grid gap-2 md:grid-cols-7">
            {days.map((date, index) => {
              const plan = overview.data.plans.find((entry) => entry.date === date && entry.slot === slot);
              return (
                <Card key={date} size="sm">
                  <CardHeader>
                    <CardTitle>
                      {WEEKDAY_LABELS[index]} {date.slice(8)}
                    </CardTitle>
                    <CardDescription>{plan?.mealName || "No meal planned"}</CardDescription>
                  </CardHeader>
                  {canManage ? (
                    <CardContent>
                      <Button type="button" size="sm" variant="outline" onClick={() => openPlanner(date)}>
                        {plan ? "Change" : "Choose meal"}
                      </Button>
                    </CardContent>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </div>
      ) : null}

      {tab === "catalog" ? (
        <div className="flex flex-col gap-3">
          {catalog.length === 0 ? (
            <p className="text-sm text-muted-foreground">No accepted meals yet.</p>
          ) : (
            catalog.map((meal) => (
              <Card key={meal.id}>
                <CardHeader>
                  <CardTitle>{meal.name}</CardTitle>
                  <CardDescription>
                    {meal.items.map((item) => item.name).join(", ") || "No items"}
                    {meal.createdByName ? ` · ${meal.createdByName}` : ""}
                  </CardDescription>
                </CardHeader>
                {canManage ? (
                  <CardContent>
                    <Button type="button" size="sm" variant="outline" onClick={() => openBuilder(meal)}>
                      Edit
                    </Button>
                  </CardContent>
                ) : null}
              </Card>
            ))
          )}
        </div>
      ) : null}

      {tab === "suggestions" ? (
        <div className="flex flex-col gap-3">
          {suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {canManage ? "No suggestions waiting." : "You have not suggested a meal yet."}
            </p>
          ) : (
            suggestions.map((meal) => (
              <Card key={meal.id}>
                <CardHeader>
                  <CardTitle>{meal.name}</CardTitle>
                  <CardDescription>
                    {meal.status}
                    {meal.createdByName ? ` · ${meal.createdByName}` : ""}
                    {meal.items.length ? ` · ${meal.items.map((item) => item.name).join(", ")}` : ""}
                  </CardDescription>
                </CardHeader>
                {canManage && meal.status === "pending" && reviewRuleSet(meal)?.instructions ? (
                  <CardContent>
                    <MealInstructions ruleSet={reviewRuleSet(meal)} />
                  </CardContent>
                ) : null}
                <CardContent className="flex flex-wrap gap-2">
                  {meal.status !== "pending" || !canManage ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => openBuilder(meal)}>
                      Edit
                    </Button>
                  ) : null}
                  {canManage && meal.status === "pending" ? (
                    <>
                      <Button type="button" size="sm" onClick={() => acceptMeal.mutate(meal.id)}>
                        Accept
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => rejectMeal.mutate(meal.id)}>
                        Send back
                      </Button>
                    </>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : null}

      {builderOpen ? (
        <MealBuilderDialog
          key={editing?.id ?? "new"}
          open={builderOpen}
          onOpenChange={setBuilderOpen}
          ruleSets={ruleSets}
          defaultRuleSetId={overview.data.defaultRuleSetId}
          canChooseRuleSet={canManage}
          meal={editing}
          saving={createMeal.isPending || updateMeal.isPending}
          onSave={async (input) => {
            if (editing) {
              await updateMeal.mutateAsync({ mealId: editing.id, input });
              return;
            }
            await createMeal.mutateAsync(input);
          }}
        />
      ) : null}

      <Dialog open={Boolean(planningDate)} onOpenChange={(open) => !open && setPlanningDate(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Plan {slot} for {planningDate}
            </DialogTitle>
            <DialogDescription>Pick a rule set that can be used today, then any meal from the catalog.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {permissionRuleSets.map((ruleSet) => (
              <Button
                key={ruleSet.id}
                type="button"
                variant="outline"
                onClick={() => planningDate && grantRuleSet.mutate({ ruleSetId: ruleSet.id, date: planningDate })}
              >
                Allow {ruleSet.name} today
              </Button>
            ))}
            {ruleSets.length > 0 ? (
              <label className="flex flex-col gap-1.5 text-sm">
                Rule set
                <select
                  className={selectClass}
                  value={selectedRuleSet?.id ?? ""}
                  onChange={(event) => setPlanRuleSetId(event.target.value)}
                >
                  {availableRuleSets.map((ruleSet) => (
                    <option key={ruleSet.id} value={ruleSet.id}>
                      {ruleSet.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <MealInstructions ruleSet={selectedRuleSet} />
            {availableRuleSets.length === 0 && ruleSets.length > 0 ? (
              <p className="text-sm text-muted-foreground">No rule set can be used on this date yet.</p>
            ) : (
              <label className="flex flex-col gap-1.5 text-sm">
                Meal
                <select className={selectClass} value={planMealId} onChange={(event) => setPlanMealId(event.target.value)}>
                  <option value="">Choose a meal</option>
                  {catalog.map((meal) => (
                    <option key={meal.id} value={meal.id}>
                      {meal.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {planError ? <p className="text-sm text-destructive">{planError}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={!planMealId || setPlan.isPending} onClick={() => void savePlan()}>
                Save
              </Button>
              {planningDate && overview.data.plans.some((plan) => plan.date === planningDate && plan.slot === slot) ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (!planningDate) {
                      return;
                    }
                    void clearPlan.mutateAsync({ date: planningDate, slot }).then(() => setPlanningDate(null));
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
