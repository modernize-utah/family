"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Favorite, FavoriteDraft } from "@/lib/favorites";

const KEY = ["profile", "favorites"];
const BASE = "/api/v1/profile/favorites";

/** A new image to upload, "remove" to clear the saved one, or null to leave it. */
export type FavoriteImageEdit = Blob | "remove" | null;

export type FavoriteSaveResult = {
  favorite: Favorite;
  failedLikes: FavoriteImageEdit[];
  failedDislikes: FavoriteImageEdit[];
  imageError: string | null;
};

export function useOwnFavorites() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await api<{ favorites: Favorite[] }>(BASE)).favorites,
  });
}

function useRefreshFavorites() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["profile"] }),
      queryClient.invalidateQueries({ queryKey: ["people"] }),
    ]);
  };
}

export function useSaveFavorite() {
  const refresh = useRefreshFavorites();
  return useMutation({
    mutationFn: async (input: {
      id: string | null;
      draft: FavoriteDraft;
      likeImages: FavoriteImageEdit[];
      dislikeImages: FavoriteImageEdit[];
    }): Promise<FavoriteSaveResult> => {
      const saved = await api<{ favorite: Favorite }>(input.id ? `${BASE}/${input.id}` : BASE, {
        method: input.id ? "PUT" : "POST",
        body: JSON.stringify(input.draft),
      });
      let favorite = saved.favorite;
      let imageError: string | null = null;

      async function applyImages(list: "likes" | "dislikes", edits: FavoriteImageEdit[]) {
        const failed: FavoriteImageEdit[] = [];
        for (const [index, edit] of edits.entries()) {
          const item = saved.favorite[list][index];
          if (!edit || !item) {
            failed.push(null);
            continue;
          }
          try {
            const path = `${BASE}/${saved.favorite.id}/items/${item.id}/image`;
            if (edit === "remove") {
              favorite = (await api<{ favorite: Favorite }>(path, { method: "DELETE" })).favorite;
            } else {
              const body = new FormData();
              body.set("file", edit, edit.type === "image/webp" ? "image.webp" : "image.jpg");
              favorite = (await api<{ favorite: Favorite }>(path, { method: "POST", body })).favorite;
            }
            failed.push(null);
          } catch (error) {
            failed.push(edit);
            imageError = `${item.name}: ${error instanceof Error ? error.message : "The image could not be saved"}`;
          }
        }
        return failed;
      }

      const failedLikes = await applyImages("likes", input.likeImages);
      const failedDislikes = await applyImages("dislikes", input.dislikeImages);
      return { favorite, failedLikes, failedDislikes, imageError };
    },
    onSuccess: refresh,
  });
}

export function useRetireFavorite() {
  const refresh = useRefreshFavorites();
  return useMutation({
    mutationFn: (input: { id: string; retired: boolean }) =>
      api<{ favorite: Favorite }>(`${BASE}/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify({ retired: input.retired }),
      }),
    onSuccess: refresh,
  });
}

export function useDeleteFavorite() {
  const refresh = useRefreshFavorites();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${BASE}/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}
