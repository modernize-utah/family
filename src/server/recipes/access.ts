import type { RecipeRecord } from "@/lib/recipes";
import { listAcceptedConnectionsForUser } from "@/server/db/connection-records";
import { visibleRecipeTitles, type RecipeAudience } from "@/server/db/recipe-records";
import { canManageMeals } from "@/server/family/constants";

type Connection = { fromFamilyId: string; toFamilyId: string };

/** Every family reachable through accepted connections, matching app_family_connected_to_viewer. */
export function connectedFamilyIds(start: string, connections: Connection[]): string[] {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const { fromFamilyId, toFamilyId } of connections) {
      const next = fromFamilyId === current ? toFamilyId : toFamilyId === current ? fromFamilyId : null;
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  seen.delete(start);
  return [...seen];
}

export async function loadRecipeAudience(userId: string, familyId: string): Promise<RecipeAudience> {
  return { familyId, connectedFamilyIds: connectedFamilyIds(familyId, await listAcceptedConnectionsForUser(userId)) };
}

export async function loadVisibleRecipeTitles(userId: string, familyId: string, ids: string[]) {
  if (ids.length === 0) {
    return new Map<string, string>();
  }
  return visibleRecipeTitles(userId, await loadRecipeAudience(userId, familyId), [...new Set(ids)]);
}

export function canEditRecipe(
  recipe: Pick<RecipeRecord, "familyId" | "createdByPersonId">,
  member: { familyId: string; personId: string; kinship: string; person?: { username?: string | null } | null },
): boolean {
  return (
    recipe.familyId === member.familyId && (recipe.createdByPersonId === member.personId || canManageMeals(member))
  );
}
