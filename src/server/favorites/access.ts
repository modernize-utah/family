import type { Favorite } from "@/lib/favorites";
import { listFavorites } from "@/server/db/favorite-records";
import { canViewCustomField, type RelationshipIndex } from "@/server/privacy/visibility";

export function canViewFavorite(favorite: Pick<Favorite, "visibility" | "personId">, index: RelationshipIndex) {
  return canViewCustomField(favorite.visibility, false, favorite.personId, index);
}

export async function listVisibleFavorites(userId: string, personId: string, index: RelationshipIndex) {
  return (await listFavorites(userId, personId)).filter((favorite) => canViewFavorite(favorite, index));
}
