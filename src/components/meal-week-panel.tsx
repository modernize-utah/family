"use client";

import { useState } from "react";
import { ChefHat } from "lucide-react";
import Link from "next/link";
import { HiOutlineChevronLeft, HiOutlineChevronRight } from "react-icons/hi2";
import { MEAL_DRAG_TYPE, MealAvatar, mealRowClass, mealRowSelectedClass } from "@/components/meal-avatar";
import { MealItemLinks } from "@/components/meal-item-links";
import { Button } from "@/components/ui/button";
import { localDateKey, parseDateKey } from "@/lib/calendar-view";
import { formatMealDate } from "@/lib/meal-rules";
import { recipePath } from "@/lib/recipes";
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
    <section aria-labelledby="meal-week-heading" className="flex min-h-0 min-w-0 flex-col gap-2">
      <div className="flex min-h-7 w-full max-w-[500px] shrink-0 flex-wrap items-center justify-between gap-1 min-[56rem]:max-w-none">
        <h2 id="meal-week-heading" className="font-semibold">
          Dinners
        </h2>
        <div className="-mr-1 flex items-center">
          <Button type="button" size="icon-sm" variant="ghost" onClick={() => onShiftWeek(-1)} aria-label="Previous week">
            <HiOutlineChevronLeft />
          </Button>
          <p className="text-xs font-medium whitespace-nowrap text-muted-foreground" aria-live="polite">
            {rangeLabel(days)}
          </p>
          <Button type="button" size="icon-sm" variant="ghost" onClick={() => onShiftWeek(1)} aria-label="Next week">
            <HiOutlineChevronRight />
          </Button>
        </div>
      </div>
      {assigning ? (
        <p className="shrink-0 text-xs text-muted-foreground" role="status">
          Choose a day for {assigning.name}.
        </p>
      ) : null}
      <ol className="-m-1 flex min-h-0 flex-col gap-1.5 p-1 min-[56rem]:overflow-y-auto">
        {days.map((date) => {
          const plan = plans.find((entry) => entry.date === date);
          const meal = plan ? meals.find((entry) => entry.id === plan.mealId) : undefined;
          const prepCount = prepItems.filter((item) => item.date === date).length;
          const dayRequests = requests.filter((request) => request.date === date);
          const selected = selectedDate === date;
          const over = Boolean(draggingId) && overDate === date;
          const label = formatMealDate(date);
          const day = parseDateKey(date);
          const isToday = date === today;
          const recipeItems = meal && !assigning ? meal.items.filter((item) => item.recipeId) : [];
          return (
            <li key={date} className="w-full max-w-[500px] shrink-0 min-[56rem]:max-w-none">
              <div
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
                className={`${mealRowClass} cursor-pointer ${
                  over
                    ? "border-primary bg-primary/20 ring-1 ring-primary"
                    : selected
                      ? mealRowSelectedClass
                      : draggingId
                        ? "border-dashed border-foreground/40 bg-card"
                        : plan
                          ? "bg-card hover:border-foreground/30"
                          : "border-dashed hover:border-foreground/30 hover:bg-card/60"
                }`}
              >
                <div className="grid min-w-0 flex-1 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-2.5">
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-current={isToday ? "date" : undefined}
                    className="col-span-2 grid cursor-pointer grid-cols-subgrid items-center text-left outline-none"
                  >
                    <span className="sr-only">{label}</span>
                    <span
                      aria-hidden
                      className={`flex flex-col items-center rounded-md py-0.5 leading-tight ${isToday ? "bg-primary text-primary-foreground" : ""}`}
                    >
                      <span className={`text-[0.625rem] font-medium uppercase ${isToday ? "" : "text-muted-foreground"}`}>
                        {day?.toLocaleDateString(undefined, { weekday: "short" })}
                      </span>
                      <span className="font-semibold tabular-nums">{day?.getDate()}</span>
                    </span>
                    <span className="flex min-w-0 flex-col leading-snug">
                      {isToday ? <span className="text-[0.6875rem] font-semibold text-primary">Today</span> : null}
                      <span className={`break-words ${plan ? "font-medium" : "text-muted-foreground"}`}>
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
                    </span>
                  </button>
                  {recipeItems.length > 1 ? (
                    <p className="col-start-2 text-xs break-words">
                      <MealItemLinks items={recipeItems} />
                    </p>
                  ) : null}
                </div>
                {recipeItems.length === 1 && recipeItems[0]?.recipeId ? (
                  <Button asChild size="icon-sm" variant="ghost" className="-mr-1 text-muted-foreground">
                    <Link
                      href={recipePath(recipeItems[0].recipeId)}
                      draggable={false}
                      aria-label={`Recipe: ${recipeItems[0].name}`}
                      title={`Recipe: ${recipeItems[0].name}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <ChefHat className="size-4" aria-hidden />
                    </Link>
                  </Button>
                ) : null}
                {meal && !assigning ? (
                  <MealAvatar name={meal.createdByName} image={meal.createdByImage} color={meal.createdByColor} />
                ) : null}
                {assigning ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={plan ? "outline" : "default"}
                    className="px-2"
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
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
