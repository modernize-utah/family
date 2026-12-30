"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { mealEmptyClass, mealErrorMessage } from "@/components/meal-avatar";
import { MealBuilderDialog } from "@/components/meal-builder-dialog";
import { MealCatalogPanel } from "@/components/meal-catalog-panel";
import { MealDayPanel } from "@/components/meal-day-panel";
import { MealItemLinks } from "@/components/meal-item-links";
import { MealInstructions } from "@/components/meal-instructions";
import { MealRequestCard, MealRequestDialog, mealRequestSummary } from "@/components/meal-requests";
import { MealWeekPanel } from "@/components/meal-week-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useRecipes } from "@/hooks/use-recipes";
import { addDays } from "@/lib/calendar-view";
import {
  availableRuleSetsOnDate,
  birthdaysOnDate,
  chooseRuleSet,
  DEFAULT_MEAL_SLOT,
  formatMealDate,
  mealWeekKeys,
} from "@/lib/meal-rules";
import type { Meal, MealSuggestionRequest } from "@/server/meals/types";

type Tab = "week" | "suggestions";
type Builder = { meal: Meal | null; request: MealSuggestionRequest | null };

const pageClass = "flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4 md:p-6 min-[56rem]:gap-3 min-[56rem]:p-4 xl:gap-4 xl:p-6";
/** Matches the `min-[56rem]` classes that put the catalog, dinners, and day panels in one row. */
const THREE_COLUMN_QUERY = "(min-width: 56rem)";

export function MealsPanel() {
  const router = useRouter();
  const linkedRequestId = useSearchParams().get("request");
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const members = useFamilyMembers(familyId);
  const [cursor, setCursor] = useState(() => new Date());
  const days = useMemo(() => mealWeekKeys(cursor), [cursor]);
  const overview = useMealsOverview(familyId, days[0] ?? "", days[6] ?? "");
  const recipes = useRecipes();
  const createMeal = useCreateMeal(familyId);
  const updateMeal = useUpdateMeal(familyId);
  const acceptMeal = useAcceptMeal(familyId);
  const rejectMeal = useRejectMeal(familyId);
  const setPlan = useSetMealPlan(familyId);
  const clearPlan = useClearMealPlan(familyId);
  const grantRuleSet = useGrantMealRuleSet(familyId);
  const [tab, setTab] = useState<Tab>("week");
  const [openedBuilder, setBuilder] = useState<Builder | null>(null);
  const [requestDate, setRequestDate] = useState<string | null>(null);
  const [pickedMealId, setPickedMealId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [ruleChoices, setRuleChoices] = useState<Record<string, string>>({});
  const [planError, setPlanError] = useState("");
  const [reviewError, setReviewError] = useState("");

  useEffect(() => {
    if (!pickedMealId) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPickedMealId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickedMealId]);

  if (family.isLoading || overview.isLoading) {
    return <p className="p-4 text-sm text-muted-foreground md:p-6">Loading meals…</p>;
  }
  if (!family.data) {
    return <p className="p-4 text-sm text-muted-foreground md:p-6">Create or join a family to plan meals.</p>;
  }
  if (overview.isError || !overview.data) {
    return <p className="p-4 text-sm text-destructive md:p-6">Meals could not be loaded.</p>;
  }

  const { canManage, viewerPersonId, ruleSets, meals, grants, prepItems, requests, defaultRuleSetId } = overview.data;
  const plans = overview.data.plans.filter((plan) => plan.slot === DEFAULT_MEAL_SLOT);
  const plannedIds = new Set(plans.map((plan) => plan.mealId));
  const accepted = meals.filter((meal) => meal.status === "accepted");
  const catalog = accepted.filter((meal) => !plannedIds.has(meal.id));
  const suggestions = meals.filter((meal) => meal.status !== "accepted");
  const pending = meals.filter((meal) => meal.status === "pending");
  const openRequests = requests.filter((request) => request.status === "open");
  const myRequests = openRequests.filter((request) => request.requestedOfPersonId === viewerPersonId);
  const birthdayDates = (members.data ?? []).map((member) => member.person.birthDate);
  const assigning = canManage ? (catalog.find((meal) => meal.id === pickedMealId) ?? null) : null;
  const saving = setPlan.isPending || clearPlan.isPending;

  function builderFor(request: MealSuggestionRequest): Builder {
    return { request, meal: meals.find((meal) => meal.id === request.mealId) ?? null };
  }
  const linkedRequest = linkedRequestId ? myRequests.find((request) => request.id === linkedRequestId) : undefined;
  const builder = openedBuilder ?? (linkedRequest ? builderFor(linkedRequest) : null);

  function closeBuilder() {
    setBuilder(null);
    if (linkedRequestId) {
      router.replace("/meals");
    }
  }

  function availableOn(date: string) {
    return availableRuleSetsOnDate(ruleSets, date, {
      birthdayOnDate: birthdaysOnDate(birthdayDates, date),
      grants,
    });
  }

  function selectDate(date: string) {
    setSelectedDate(date);
    setPlanError("");
    requestAnimationFrame(() => {
      if (!window.matchMedia?.(THREE_COLUMN_QUERY).matches) {
        document.getElementById("meal-day-panel")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      }
    });
  }

  async function savePlan(date: string, mealId: string, ruleSetId: string | null) {
    setPlanError("");
    try {
      await setPlan.mutateAsync({ date, slot: DEFAULT_MEAL_SLOT, mealId, ruleSetId });
      setPickedMealId(null);
      setSelectedDate(date);
    } catch (caught) {
      selectDate(date);
      setPlanError(mealErrorMessage(caught, "Could not save this meal"));
    }
  }

  function assign(mealId: string, date: string) {
    setDraggingId(null);
    const meal = catalog.find((entry) => entry.id === mealId);
    if (!meal || saving) {
      return;
    }
    const available = availableOn(date);
    const existing = plans.find((plan) => plan.date === date);
    const ruleSet = chooseRuleSet(available, ruleChoices[date] ?? meal.ruleSetId ?? existing?.ruleSetId ?? null);
    if (ruleSets.length > 0 && !ruleSet) {
      selectDate(date);
      setPickedMealId(meal.id);
      setPlanError(`No rule set can be used on this day, so ${meal.name} was not assigned.`);
      return;
    }
    void savePlan(date, meal.id, ruleSet?.id ?? null);
  }

  function reviewRuleSet(meal: Meal) {
    return ruleSets.find((set) => set.id === meal.ruleSetId) ?? ruleSets.find((set) => set.isDefault);
  }

  async function review(action: () => Promise<unknown>) {
    setReviewError("");
    try {
      await action();
    } catch (caught) {
      setReviewError(mealErrorMessage(caught, "Could not update this suggestion"));
    }
  }

  const requestCard = (request: MealSuggestionRequest) => (
    <MealRequestCard
      key={request.id}
      request={request}
      viewerPersonId={viewerPersonId}
      canManage={canManage}
      onRespond={(entry) => setBuilder(builderFor(entry))}
    />
  );

  function renderDay(date: string) {
    const plan = plans.find((entry) => entry.date === date);
    const available = availableOn(date);
    const chosen = plan?.ruleSetId
      ? (ruleSets.find((set) => set.id === plan.ruleSetId) ?? null)
      : chooseRuleSet(available, ruleChoices[date] ?? assigning?.ruleSetId ?? null);
    return (
      <MealDayPanel
        key={date}
        familyId={familyId}
        date={date}
        canManage={canManage}
        viewerPersonId={viewerPersonId}
        plan={plan}
        meal={plan ? meals.find((meal) => meal.id === plan.mealId) : undefined}
        ruleSets={ruleSets}
        availableRuleSets={available}
        chosenRuleSet={chosen}
        birthdayOnDate={birthdaysOnDate(birthdayDates, date)}
        grantedIds={grants.filter((grant) => grant.date === date).map((grant) => grant.ruleSetId)}
        prepItems={prepItems}
        requests={requests.filter((request) => request.date === date)}
        saving={saving}
        error={planError}
        onChooseRuleSet={(ruleSetId) => {
          if (plan) {
            void savePlan(date, plan.mealId, ruleSetId);
          } else {
            setRuleChoices((current) => ({ ...current, [date]: ruleSetId }));
          }
        }}
        onGrant={async (ruleSetId) => {
          setPlanError("");
          try {
            await grantRuleSet.mutateAsync({ ruleSetId, date });
            if (!plan) {
              setRuleChoices((current) => ({ ...current, [date]: ruleSetId }));
            }
          } catch (caught) {
            setPlanError(mealErrorMessage(caught, "Could not allow this rule set"));
          }
        }}
        onEdit={(meal) => setBuilder({ meal, request: null })}
        onClear={async () => {
          setPlanError("");
          try {
            await clearPlan.mutateAsync({ date, slot: DEFAULT_MEAL_SLOT });
          } catch (caught) {
            setPlanError(mealErrorMessage(caught, "Could not clear this meal"));
          }
        }}
        onRequest={() => setRequestDate(date)}
        onRespond={(request) => setBuilder(builderFor(request))}
      />
    );
  }

  const tabs: Array<[Tab, string]> = [
    ["week", "This week"],
    ["suggestions", canManage ? `Suggestions${pending.length ? ` (${pending.length})` : ""}` : "My suggestions"],
  ];

  return (
    <div className={pageClass}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map(([id, label]) => (
            <Button
              key={id}
              type="button"
              variant={tab === id ? "secondary" : "outline"}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage ? (
            <Button type="button" variant="outline" onClick={() => setRequestDate("")}>
              Request suggestion
            </Button>
          ) : null}
          <Button type="button" onClick={() => setBuilder({ meal: null, request: null })}>
            {canManage ? "Add meal" : "Suggest a meal"}
          </Button>
        </div>
      </div>

      {tab === "week" ? (
        <>
          {myRequests.length > 0 ? <div className="flex shrink-0 flex-col gap-2">{myRequests.map(requestCard)}</div> : null}
          <div className="grid shrink-0 grid-cols-1 items-start gap-6 md:grid-cols-2 min-[56rem]:min-h-80 min-[56rem]:w-full min-[56rem]:max-w-[1500px] min-[56rem]:flex-1 min-[56rem]:shrink min-[56rem]:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.1fr)] min-[56rem]:grid-rows-[minmax(0,1fr)] min-[56rem]:items-stretch min-[56rem]:gap-3 xl:gap-6">
            <MealCatalogPanel
              meals={catalog}
              hasAcceptedMeals={accepted.length > 0}
              canManage={canManage}
              selectedId={assigning?.id ?? null}
              onSelect={setPickedMealId}
              onEdit={(meal) => setBuilder({ meal, request: null })}
              onDragChange={setDraggingId}
            />
            <MealWeekPanel
              days={days}
              plans={plans}
              meals={meals}
              prepItems={prepItems}
              requests={requests}
              selectedDate={selectedDate}
              assigning={assigning}
              draggingId={draggingId}
              saving={saving}
              onShiftWeek={(weeks) => {
                setCursor(addDays(cursor, weeks * 7));
                setSelectedDate(null);
                setPlanError("");
              }}
              onSelectDate={selectDate}
              onAssign={assign}
            />
            <section
              id="meal-day-panel"
              aria-label="Day details"
              className={`flex w-full max-w-[500px] min-w-0 scroll-mt-4 flex-col gap-2 md:col-span-2 min-[56rem]:col-span-1 min-[56rem]:-m-1 min-[56rem]:w-auto min-[56rem]:max-w-none min-[56rem]:min-h-0 min-[56rem]:overflow-y-auto min-[56rem]:p-1 ${selectedDate ? "" : "max-[56rem]:hidden"}`}
            >
              {selectedDate ? (
                renderDay(selectedDate)
              ) : (
                <>
                  <div className="flex min-h-7 shrink-0 flex-col justify-center">
                    <h2 className="font-semibold">Day</h2>
                  </div>
                  <p className={mealEmptyClass}>Select a day to see its schedule and prep.</p>
                </>
              )}
            </section>
          </div>
        </>
      ) : (
        <div className="flex w-full max-w-3xl shrink-0 flex-col gap-3">
          {reviewError ? (
            <p className="text-sm text-destructive" role="alert">
              {reviewError}
            </p>
          ) : null}
          {openRequests.map(requestCard)}
          {suggestions.length === 0 && openRequests.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {canManage ? "No suggestions waiting." : "You have not suggested a meal yet."}
            </p>
          ) : null}
          {suggestions.map((meal) => {
            const requestedFor = requests.find((request) => request.mealId === meal.id)?.date;
            return (
              <Card key={meal.id}>
                <CardHeader>
                  <CardTitle>{meal.name}</CardTitle>
                  <CardDescription>
                    {meal.status}
                    {meal.createdByName ? ` · ${meal.createdByName}` : ""}
                    {meal.items.length ? (
                      <>
                        {" · "}
                        <MealItemLinks items={meal.items} />
                      </>
                    ) : null}
                    {requestedFor ? ` · Requested for ${formatMealDate(requestedFor)}` : ""}
                  </CardDescription>
                </CardHeader>
                {canManage && meal.status === "pending" && reviewRuleSet(meal)?.instructions ? (
                  <CardContent>
                    <MealInstructions ruleSet={reviewRuleSet(meal)} />
                  </CardContent>
                ) : null}
                <CardContent className="flex flex-wrap gap-2">
                  {meal.status !== "pending" || !canManage ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => setBuilder({ meal, request: null })}>
                      Edit
                    </Button>
                  ) : (
                    <>
                      <Button type="button" size="sm" onClick={() => void review(() => acceptMeal.mutateAsync(meal.id))}>
                        Accept
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void review(() => rejectMeal.mutateAsync(meal.id))}
                      >
                        Send back
                      </Button>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {builder ? (
        <MealBuilderDialog
          key={builder.meal?.id ?? builder.request?.id ?? "new"}
          open
          onOpenChange={(open) => !open && closeBuilder()}
          ruleSets={ruleSets}
          defaultRuleSetId={defaultRuleSetId}
          canChooseRuleSet={canManage}
          meal={builder.meal}
          recipes={recipes.data?.recipes}
          requestNote={
            builder.request
              ? `${mealRequestSummary(builder.request)}.${builder.request.note ? ` ${builder.request.note}` : ""}`
              : undefined
          }
          saving={createMeal.isPending || updateMeal.isPending}
          onSave={async (input) => {
            setBuilder(builder);
            if (builder.meal) {
              await updateMeal.mutateAsync({ mealId: builder.meal.id, input });
              return;
            }
            await createMeal.mutateAsync(builder.request ? { ...input, requestId: builder.request.id } : input);
          }}
        />
      ) : null}

      {requestDate !== null ? (
        <MealRequestDialog
          familyId={familyId}
          members={members.data ?? []}
          viewerPersonId={viewerPersonId}
          initialDate={requestDate}
          onClose={() => setRequestDate(null)}
        />
      ) : null}
    </div>
  );
}
