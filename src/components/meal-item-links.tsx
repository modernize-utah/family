import { ChefHat } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { recipePath } from "@/lib/recipes";
import type { MealItem } from "@/server/meals/types";

/** Comma-separated meal items, with recipe links where an item has one. */
export function MealItemLinks({ items }: { items: MealItem[] }) {
  return (
    <>
      {items.map((item, index) => (
        <Fragment key={item.id ?? index}>
          {index > 0 ? ", " : null}
          {item.recipeId ? (
            <Link
              href={recipePath(item.recipeId)}
              draggable={false}
              onClick={(event) => event.stopPropagation()}
              className="text-foreground underline underline-offset-4 hover:text-primary"
            >
              <ChefHat className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
              {item.name}
            </Link>
          ) : (
            item.name
          )}
        </Fragment>
      ))}
    </>
  );
}

export function hasRecipeLinks(items: MealItem[] | undefined) {
  return Boolean(items?.some((item) => item.recipeId));
}
