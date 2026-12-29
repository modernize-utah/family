"use client";

import { ChefHat, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RecipePhoto, servingsLabel } from "@/components/recipe-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useRecipes } from "@/hooks/use-recipes";
import { recipeMatches, recipePath } from "@/lib/recipes";

export function RecipesPanel() {
  const list = useRecipes();
  const [tab, setTab] = useState<"family" | "shared">("family");
  const [query, setQuery] = useState("");

  if (list.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading recipes…</p>;
  }
  if (!list.data) {
    return <p className="text-sm text-destructive">Recipes could not be loaded.</p>;
  }
  if (!list.data.hasFamily) {
    return <p className="text-sm text-muted-foreground">Create or join a family to keep recipes.</p>;
  }

  const own = list.data.recipes.filter((recipe) => !recipe.shared);
  const shared = list.data.recipes.filter((recipe) => recipe.shared);
  const current = tab === "family" ? own : shared;
  const shown = current.filter((recipe) => recipeMatches(recipe, query));
  const tabs = [
    ["family", `Our recipes (${own.length})`],
    ["shared", `Shared with us (${shared.length})`],
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        <Button asChild>
          <Link href="/recipes/new">
            <Plus aria-hidden /> New recipe
          </Link>
        </Button>
      </div>
      {current.length > 0 ? (
        <Input
          type="search"
          aria-label="Search recipes"
          placeholder="Search by title or ingredient"
          className="max-w-sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {current.length > 0
            ? "No recipes match that search."
            : tab === "family"
              ? "No recipes yet. Add one by hand, from a photo, or from a link."
              : "Recipes that extended family share will appear here."}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((recipe) => (
            <li key={recipe.id}>
              <Link
                href={recipePath(recipe.id)}
                className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full gap-0 py-0 transition-colors hover:bg-muted/60">
                  {recipe.imageUrl ? (
                    <RecipePhoto src={recipe.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                  ) : (
                    <div className="flex aspect-[4/3] w-full items-center justify-center bg-muted text-muted-foreground">
                      <ChefHat className="size-10" strokeWidth={1.25} aria-hidden />
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5 p-4">
                    <h2 className="font-medium break-words">{recipe.title}</h2>
                    <p className="text-sm text-muted-foreground">
                      {servingsLabel(recipe.baseServings)}
                      {recipe.shared && recipe.familyName ? ` · From ${recipe.familyName}` : ""}
                    </p>
                    {!recipe.shared && recipe.visibility === "extended" ? (
                      <Badge variant="secondary">
                        <Users aria-hidden /> Shared
                      </Badge>
                    ) : null}
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
