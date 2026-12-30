"use client";

import { useState } from "react";
import { HiOutlineChevronLeft, HiOutlineChevronRight } from "react-icons/hi2";
import { MEAL_DRAG_TYPE, MealAvatar } from "@/components/meal-avatar";
import { MealItemLinks, hasRecipeLinks } from "@/components/meal-item-links";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localDateKey, parseDateKey } from "@/lib/calendar-view";
import { formatMealDate } from "@/lib/meal-rules";
import type { Meal, MealPlan, MealPrepItem, MealSuggestionRequest } from "@/server/meals/types";

function rangeLabel(days: string[]) {
  const format = (key: string | undefined) =>
    parseDateKey(key ?? "")?.toLocaleDateString(undefined, { month: "short", day: "numeric" }) ?? "";
  return `${format(days[0])} – ${format(days[6])}`;
}

export function MealWeekPanel({
  days,
  plans,
  meals,
  prepItems,
  requests,
  selectedDate,
  assigning,
  draggingId,
  saving,
  onShiftWeek,
  onSelectDate,
  onAssign,
}: {
  days: string[];
  plans: MealPlan[];
  meals: Meal[];
  prepItems: MealPrepItem[];
  requests: MealSuggestionRequest[];
  selectedDate: string | null;
  assigning: Meal | null;
  draggingId: string | null;
  saving: boolean;
  onShiftWeek: (weeks: -1 | 1) => void;
  onSelectDate: (date: string) => void;
  onAssign: (mealId: string, date: string) => void;
}) {
  const [overDate, setOverDate] = useState<string | null>(null);
  const today = localDateKey(new Date());

  return (
    <section aria-labelledby="meal-week-heading" className="flex min-h-0 min-w-0 flex-col gap-3">
      <div className="flex min-h-8 w-full max-w-[500px] flex-wrap items-center justify-between gap-2">
        <h2 id="meal-week-heading" className="font-semibold">
          Dinners
        </h2>
        <div className="flex items-center gap-2">
          <Button type="button" size="icon-sm" variant="outline" onClick={() => onShiftWeek(-1)} aria-label="Previous week">
            <HiOutlineChevronLeft />
          </Button>
          <p className="text-sm font-medium" aria-live="polite">
            {rangeLabel(days)}
          </p>
          <Button type="button" size="icon-sm" variant="outline" onClick={() => onShiftWeek(1)} aria-label="Next week">
            <HiOutlineChevronRight />
          </Button>
        </div>
      </div>
      {assigning ? (
        <p className="text-sm text-muted-foreground" role="status">
          Choose a day for {assigning.name}.
        </p>
      ) : null}
      <ol className="-m-1 flex min-h-0 flex-col gap-2 p-1 lg:overflow-y-auto">
        {days.map((date) => {
          const plan = plans.find((entry) => entry.date === date);
          const meal = plan ? meals.find((entry) => entry.id === plan.mealId) : undefined;
          const prepCount = prepItems.filter((item) => item.date === date).length;
          const dayRequests = requests.filter((request) => request.date === date);
          const selected = selectedDate === date;
          const over = Boolean(draggingId) && overDate === date;
          const label = formatMealDate(date);
          return (
            <li key={date} className="w-full max-w-[500px] shrink-0">
              <Card
                size="sm"
                data-testid={`day-${date}`}
                onClick={() => onSelectDate(date)}
                onDragOver={(event) => {
                  if (!draggingId) {
                    return;
                  }
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                  setOverDate(date);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setOverDate(null);
                  }
                }}
                onDrop={(event) => {
                  if (!draggingId) {
                    return;
                  }
                  event.preventDefault();
                  setOverDate(null);
                  onAssign(event.dataTransfer.getData(MEAL_DRAG_TYPE) || draggingId, date);
                }}
                className={`cursor-pointer flex-row flex-wrap items-center gap-3 px-3 transition-colors hover:bg-muted/60 ${
                  over
                    ? "bg-muted ring-2 ring-primary"
                    : selected
                      ? "bg-muted ring-2 ring-foreground"
                      : draggingId
                        ? "ring-foreground/40"
                        : ""
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-current={date === today ? "date" : undefined}
                  className="flex min-w-40 flex-1 cursor-pointer flex-col gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {label}
                    {date === today ? <Badge variant="secondary">Today</Badge> : null}
                  </span>
                  <span className={`break-words ${plan ? "" : "text-muted-foreground"}`}>
                    {plan?.mealName || "No meal planned"}
                  </span>
                  {prepCount > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {prepCount} prep {prepCount === 1 ? "item" : "items"}
                    </span>
                  ) : null}
                  {dayRequests.map((request) => (
                    <span key={request.id} className="text-xs text-muted-foreground">
                      {request.status === "open"
                        ? `Waiting for a suggestion from ${request.requestedOfName || "a family member"}`
                        : `${request.requestedOfName || "A family member"} suggested a meal`}
                    </span>
                  ))}
                </button>
                {meal ? <MealAvatar name={meal.createdByName} image={meal.createdByImage} color={meal.createdByColor} /> : null}
                {assigning ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={plan ? "outline" : "default"}
                    disabled={saving}
                    aria-label={`Assign ${assigning.name} to ${label}`}
                    title={plan ? `Replace ${plan.mealName}` : undefined}
                    onClick={(event) => {
                      event.stopPropagation();
                      onAssign(assigning.id, date);
                    }}
                  >
                    Assign
                  </Button>
                ) : null}
                {meal && !assigning && hasRecipeLinks(meal.items) ? (
                  <p className="basis-full text-sm break-words">
                    <MealItemLinks items={meal.items.filter((item) => item.recipeId)} />
                  </p>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
