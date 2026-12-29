"use client";

import Link from "next/link";
import { MealAvatar, mealSelectClass } from "@/components/meal-avatar";
import { MealItemLinks } from "@/components/meal-item-links";
import { MealInstructions } from "@/components/meal-instructions";
import { MealPrepItems } from "@/components/meal-prep-items";
import { MealRequestCard } from "@/components/meal-requests";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCalendarEvents } from "@/hooks/use-calendar";
import { calendarPath, eventsOnDay, formatEventTime, parseDateKey } from "@/lib/calendar-view";
import { formatMealDate, formatMealTime, MEAL_PREP_KIND_LABELS, ruleSetAvailableOnDate } from "@/lib/meal-rules";
import type { Meal, MealPlan, MealPrepItem, MealRuleSet, MealSuggestionRequest } from "@/server/meals/types";

function Schedule({ familyId, date, prepItems }: { familyId: string; date: string; prepItems: MealPrepItem[] }) {
  const events = useCalendarEvents(familyId);
  const day = parseDateKey(date) ?? new Date();
  const timed = prepItems.filter((item) => item.time && item.dueDate === date);
  const linked = new Set(timed.map((item) => item.calendarEventId).filter(Boolean));

  const entries = [
    ...eventsOnDay(events.data ?? [], day)
      .filter((event) => !linked.has(event.id))
      .map((event) => ({
        id: event.id,
        sort: event.allDay ? 0 : new Date(event.startsAt).getTime(),
        title: event.title,
        detail: `${formatEventTime(event)} · ${event.sourceLabel}`,
      })),
    ...timed.map((item) => ({
      id: item.id,
      sort: new Date(`${item.dueDate}T${item.time}`).getTime(),
      title: item.title,
      detail: `${formatMealTime(item.time ?? "")} · ${MEAL_PREP_KIND_LABELS[item.kind]}${item.calendarEventId ? " · On calendar" : ""}`,
    })),
  ].sort((left, right) => left.sort - right.sort);

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby="meal-schedule-heading">
      <div className="flex items-center justify-between gap-2">
        <h3 id="meal-schedule-heading" className="text-sm font-semibold">
          Schedule
        </h3>
        <Link href={calendarPath("day", day)} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
          Open calendar
        </Link>
      </div>
      {events.isLoading ? <p className="text-sm text-muted-foreground">Loading schedule…</p> : null}
      {events.isError ? <p className="text-sm text-destructive">Calendar events could not be loaded.</p> : null}
      {!events.isLoading && !events.isError && entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing scheduled on this day.</p>
      ) : null}
      <ul className="flex flex-col gap-2 empty:hidden">
        {entries.map((entry) => (
          <li key={entry.id} className="rounded-lg border p-2.5">
            <p className="text-sm font-medium break-words">{entry.title}</p>
            <p className="text-xs text-muted-foreground">{entry.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MealDayPanel({
  familyId,
  date,
  canManage,
  viewerPersonId,
  plan,
  meal,
  ruleSets,
  availableRuleSets,
  chosenRuleSet,
  birthdayOnDate,
  grantedIds,
  prepItems,
  requests,
  saving,
  error,
  onChooseRuleSet,
  onGrant,
  onEdit,
  onClear,
  onRequest,
  onRespond,
}: {
  familyId: string;
  date: string;
  canManage: boolean;
  viewerPersonId: string;
  plan: MealPlan | undefined;
  meal: Meal | undefined;
  ruleSets: MealRuleSet[];
  availableRuleSets: MealRuleSet[];
  chosenRuleSet: MealRuleSet | null;
  birthdayOnDate: boolean;
  grantedIds: string[];
  prepItems: MealPrepItem[];
  requests: MealSuggestionRequest[];
  saving: boolean;
  error: string;
  onChooseRuleSet: (ruleSetId: string) => void;
  onGrant: (ruleSetId: string) => void;
  onEdit: (meal: Meal) => void;
  onClear: () => void;
  onRequest: () => void;
  onRespond: (request: MealSuggestionRequest) => void;
}) {
  const locked = ruleSets.filter(
    (ruleSet) =>
      ruleSet.requiresPermission &&
      !grantedIds.includes(ruleSet.id) &&
      ruleSetAvailableOnDate(ruleSet, date, { birthdayOnDate, granted: true }),
  );
  const staleRuleSet =
    plan?.ruleSetId && !availableRuleSets.some((ruleSet) => ruleSet.id === plan.ruleSetId)
      ? ruleSets.find((ruleSet) => ruleSet.id === plan.ruleSetId)
      : undefined;
  const options = staleRuleSet ? [staleRuleSet, ...availableRuleSets] : availableRuleSets;
  const openRequests = requests.filter((request) => request.status === "open");

  return (
    <Card size="sm" className="shrink-0">
      <CardHeader>
        <CardTitle>
          <h2 className="text-base font-semibold">{formatMealDate(date, "long")}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          {plan ? (
            <div className="flex items-start gap-3">
              {meal ? <MealAvatar name={meal.createdByName} image={meal.createdByImage} color={meal.createdByColor} /> : null}
              <div className="min-w-0">
                <p className="font-medium break-words">{plan.mealName}</p>
                {meal?.items.length ? (
                  <p className="break-words text-muted-foreground"><MealItemLinks items={meal.items} /></p>
                ) : null}
                {meal?.createdByName ? <p className="text-xs text-muted-foreground">Suggested by {meal.createdByName}</p> : null}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">
              {canManage ? "No meal planned. Select or drag one from the catalog." : "No meal planned."}
            </p>
          )}
          {error ? (
            <p className="text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              {meal ? (
                <Button type="button" size="sm" variant="outline" onClick={() => onEdit(meal)}>
                  Edit meal
                </Button>
              ) : null}
              {plan ? (
                <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onClear}>
                  Clear
                </Button>
              ) : (
                <Button type="button" size="sm" variant="outline" onClick={onRequest}>
                  Request suggestion
                </Button>
              )}
            </div>
          ) : null}
          {openRequests.map((request) => (
            <MealRequestCard
              key={request.id}
              request={request}
              viewerPersonId={viewerPersonId}
              canManage={canManage}
              onRespond={onRespond}
            />
          ))}
          {canManage && ruleSets.length > 0 ? (
            <>
              {options.length > 0 ? (
                <label className="flex flex-col gap-1.5">
                  Rule set
                  <select
                    className={mealSelectClass}
                    value={chosenRuleSet?.id ?? ""}
                    disabled={saving}
                    onChange={(event) => onChooseRuleSet(event.target.value)}
                  >
                    {options.map((ruleSet) => (
                      <option key={ruleSet.id} value={ruleSet.id}>
                        {ruleSet.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : error ? null : (
                <p className="text-muted-foreground">No rule set can be used on this day yet.</p>
              )}
              {locked.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {locked.map((ruleSet) => (
                    <Button key={ruleSet.id} type="button" size="sm" variant="outline" onClick={() => onGrant(ruleSet.id)}>
                      Allow {ruleSet.name} today
                    </Button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
          <MealInstructions ruleSet={chosenRuleSet} />
        </div>
        <Schedule familyId={familyId} date={date} prepItems={prepItems} />
        <MealPrepItems
          familyId={familyId}
          date={date}
          items={prepItems.filter((item) => item.date === date)}
          canManage={canManage}
        />
      </CardContent>
    </Card>
  );
}
