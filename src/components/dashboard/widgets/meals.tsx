"use client";

import { CheckField, RANGE_OPTIONS, SelectField, WidgetBody, WidgetLink, WidgetMessage, WidgetQuery, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { MealItemLinks } from "@/components/meal-item-links";
import { useMealsOverview } from "@/hooks/use-meals";
import { useToday } from "@/hooks/use-now";
import { localDateKey } from "@/lib/calendar-view";
import { DEFAULT_MEAL_SLOT, formatMealDate, MEAL_PREP_KIND_LABELS, mealWeekKeys } from "@/lib/meal-rules";

export default function MealsWidget({ familyId, settings }: WidgetProps<"meals">) {
  const today = useToday();
  const todayKey = localDateKey(today);
  const days = settings.range === "week" ? mealWeekKeys(today) : [todayKey];
  const query = useMealsOverview(familyId, days[0], days[days.length - 1]);
  return (
    <WidgetQuery query={query} label="Meals">
      {({ plans, meals, prepItems }) => {
        const rows = days.map((date) => {
          const plan = plans.find((item) => item.date === date && item.slot === DEFAULT_MEAL_SLOT);
          return {
            date,
            plan,
            items: meals.find((meal) => meal.id === plan?.mealId)?.items ?? [],
            prep: settings.showPrep ? prepItems.filter((item) => item.date === date) : [],
          };
        });
        if (rows.every((row) => !row.plan && row.prep.length === 0)) {
          return (
            <WidgetMessage>
              <p>No meals planned {settings.range === "week" ? "this week" : "today"}.</p>
              <WidgetLink href="/meals">Go to Meals</WidgetLink>
            </WidgetMessage>
          );
        }
        return (
          <WidgetBody>
            <ul className="flex flex-col gap-2">
              {rows.map(({ date, plan, items, prep }) => (
                <li key={date} className={settings.range === "week" ? "grid gap-x-3 @xs:grid-cols-[5.5rem_1fr]" : ""}>
                  <span className={`text-xs ${date === todayKey ? "font-semibold" : "text-muted-foreground"} @xs:pt-0.5`}>
                    {date === todayKey ? "Today" : formatMealDate(date)}
                  </span>
                  <div className="min-w-0">
                    <p className={plan ? `font-medium ${settings.range === "day" ? "text-lg" : ""}` : "text-muted-foreground"}>{plan?.mealName ?? "Nothing planned"}</p>
                    {items.length > 0 ? <p className="text-xs text-muted-foreground"><MealItemLinks items={items} /></p> : null}
                    {prep.map((item) => (
                      <p key={item.id} className="text-xs text-muted-foreground">
                        {MEAL_PREP_KIND_LABELS[item.kind]}: {item.title}
                        {item.dueDate && item.dueDate !== date ? ` (${formatMealDate(item.dueDate)})` : ""}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </WidgetBody>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"meals">) {
  return (
    <>
      <SelectField label="Show" value={settings.range} options={RANGE_OPTIONS} onChange={(range) => onChange({ range })} />
      <CheckField label="Show prep items" checked={settings.showPrep} onChange={(showPrep) => onChange({ showPrep })} />
    </>
  );
}
