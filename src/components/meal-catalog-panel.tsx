"use client";

import { Pencil } from "lucide-react";
import { MEAL_DRAG_TYPE, MealAvatar, mealEmptyClass, mealRowClass, mealRowSelectedClass } from "@/components/meal-avatar";
import { MealItemLinks, hasRecipeLinks } from "@/components/meal-item-links";
import { Button } from "@/components/ui/button";
import type { Meal } from "@/server/meals/types";

export function MealCatalogPanel({
  meals,
  hasAcceptedMeals,
  canManage,
  selectedId,
  onSelect,
  onEdit,
  onDragChange,
}: {
  meals: Meal[];
  hasAcceptedMeals: boolean;
  canManage: boolean;
  selectedId: string | null;
  onSelect: (mealId: string | null) => void;
  onEdit: (meal: Meal) => void;
  onDragChange: (mealId: string | null) => void;
}) {
  return (
    <section aria-labelledby="meal-catalog-heading" className="flex min-h-0 min-w-0 flex-col gap-2">
      <div className="flex min-h-7 shrink-0 flex-col justify-center">
        <h2 id="meal-catalog-heading" className="font-semibold">
          Catalog
        </h2>
      </div>
      {canManage && meals.length > 0 ? (
        <p className="shrink-0 text-xs text-muted-foreground">Select a meal or drag it onto a day.</p>
      ) : null}
      {meals.length === 0 ? (
        <p className={mealEmptyClass}>
          {hasAcceptedMeals ? "Every meal in the catalog is planned this week." : "No accepted meals yet."}
        </p>
      ) : (
        <ul className="-m-1 flex min-h-0 flex-col gap-1.5 p-1 min-[56rem]:overflow-y-auto">
          {meals.map((meal) => {
            const selected = selectedId === meal.id;
            const linked = canManage && hasRecipeLinks(meal.items);
            const title = <span className="block leading-snug font-medium break-words">{meal.name}</span>;
            const itemList = (
              <span className={`text-xs break-words text-muted-foreground ${linked ? "block" : "line-clamp-2"}`}>
                {meal.items.length ? <MealItemLinks items={meal.items} /> : "No items"}
              </span>
            );
            const details = (
              <>
                {title}
                {linked ? null : itemList}
              </>
            );
            const selectButton = (
              <button
                type="button"
                aria-pressed={selected}
                className="block w-full min-w-0 flex-1 cursor-pointer text-left outline-none"
              >
                {details}
              </button>
            );
            return (
              <li key={meal.id} className="w-full max-w-[500px] shrink-0 min-[56rem]:max-w-none">
                <div
                  data-testid={`catalog-${meal.id}`}
                  draggable={canManage}
                  onClick={canManage ? () => onSelect(selected ? null : meal.id) : undefined}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(MEAL_DRAG_TYPE, meal.id);
                    event.dataTransfer.effectAllowed = "copy";
                    onDragChange(meal.id);
                  }}
                  onDragEnd={() => onDragChange(null)}
                  className={`${mealRowClass} ${canManage ? "cursor-grab active:cursor-grabbing" : ""} ${selected ? mealRowSelectedClass : canManage ? "bg-card hover:border-foreground/30" : "bg-card"}`}
                >
                  <MealAvatar name={meal.createdByName} image={meal.createdByImage} color={meal.createdByColor} />
                  {canManage ? (
                    <>
                      {linked ? (
                        <div className="min-w-0 flex-1">
                          {selectButton}
                          {itemList}
                        </div>
                      ) : (
                        selectButton
                      )}
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Edit ${meal.name}`}
                        title="Edit"
                        className="-mr-1 text-muted-foreground"
                        onClick={(event) => {
                          event.stopPropagation();
                          onEdit(meal);
                        }}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </Button>
                    </>
                  ) : (
                    <div className="min-w-0 flex-1">{details}</div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
