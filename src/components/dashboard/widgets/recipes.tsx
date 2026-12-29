"use client";

import Link from "next/link";
import { ChefHat } from "lucide-react";
import { CheckField, CheckGroup, SelectField, toggle, WidgetBody, WidgetLink, WidgetMessage, WidgetQuery, WidgetSetup, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { RecipePhoto, servingsLabel } from "@/components/recipe-shared";
import { useToday } from "@/hooks/use-now";
import { useRecipes } from "@/hooks/use-recipes";
import { recipePath, type Recipe } from "@/lib/recipes";

const MAX_PICKED = 20;

function recipeOfTheDay(recipes: Recipe[], today: Date) {
  const ordered = [...recipes].sort((a, b) => a.id.localeCompare(b.id));
  const dayNumber = Math.round(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000);
  return ordered[dayNumber % ordered.length];
}

function Thumb({ recipe, className }: { recipe: Recipe; className: string }) {
  return recipe.imageUrl ? (
    <RecipePhoto src={recipe.imageUrl} alt="" className={`object-cover ${className}`} />
  ) : (
    <span className={`flex items-center justify-center bg-muted text-muted-foreground ${className}`}>
      <ChefHat className="size-5" strokeWidth={1.5} aria-hidden />
    </span>
  );
}

export default function RecipesWidget({ settings, openSettings }: WidgetProps<"recipes">) {
  const query = useRecipes();
  const today = useToday();
  if (settings.mode === "picked" && settings.recipeIds.length === 0) {
    return <WidgetSetup message="Pick recipes to show here." action="Choose recipes" onSetup={openSettings} />;
  }
  return (
    <WidgetQuery query={query} label="Recipes">
      {({ recipes }) => {
        if (recipes.length === 0) {
          return (
            <WidgetMessage>
              <p>No recipes yet.</p>
              <WidgetLink href="/recipes">Go to Recipes</WidgetLink>
            </WidgetMessage>
          );
        }
        if (settings.mode === "daily") {
          const recipe = recipeOfTheDay(recipes, today);
          return (
            <Link href={recipePath(recipe.id)} className="group mx-3 mb-3 flex min-h-0 flex-1 flex-col gap-2">
              <Thumb recipe={recipe} className="min-h-0 w-full flex-1 rounded-lg" />
              <span className="shrink-0">
                <span className="block text-xs text-muted-foreground">Recipe of the day</span>
                <span className="block truncate font-medium group-hover:underline">{recipe.title}</span>
              </span>
            </Link>
          );
        }
        const shown =
          settings.mode === "recent"
            ? [...recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
            : settings.recipeIds.flatMap((id) => recipes.find((recipe) => recipe.id === id) ?? []);
        if (shown.length === 0) {
          return <WidgetSetup message="Those recipes are no longer available." action="Choose recipes" onSetup={openSettings} />;
        }
        return (
          <WidgetBody>
            <div className="grid gap-1 @lg:grid-cols-2">
              {shown.map((recipe) => (
                <Link key={recipe.id} href={recipePath(recipe.id)} className="-mx-1 flex items-center gap-2 rounded-md p-1 hover:bg-muted">
                  <Thumb recipe={recipe} className="size-10 shrink-0 rounded-md" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{recipe.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{servingsLabel(recipe.baseServings)}</span>
                  </span>
                </Link>
              ))}
            </div>
          </WidgetBody>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"recipes">) {
  const recipes = useRecipes().data?.recipes ?? [];
  const picked = settings.recipeIds.filter((id) => recipes.some((recipe) => recipe.id === id));
  return (
    <>
      <SelectField
        label="Show"
        value={settings.mode}
        options={[["daily", "Recipe of the day"], ["recent", "Recently added"], ["picked", "Recipes I pick"]]}
        onChange={(mode) => onChange({ mode })}
      />
      {settings.mode === "picked" ? (
        <CheckGroup label="Recipes" hint={`Pick up to ${MAX_PICKED}.`}>
          {recipes.map((recipe) => (
            <CheckField
              key={recipe.id}
              label={recipe.title}
              checked={picked.includes(recipe.id)}
              onChange={(on) => onChange({ recipeIds: toggle(picked, recipe.id, on).slice(0, MAX_PICKED) })}
            />
          ))}
        </CheckGroup>
      ) : null}
    </>
  );
}
