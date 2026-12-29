"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { shrinkFavoriteImage } from "@/lib/favorite-image";
import type { Recipe, RecipeInput, RecipePreview, RecipeVisibility } from "@/lib/recipes";

const BASE = "/api/v1/recipes";
const LIST = ["recipes", "list"];
const detail = (id: string) => ["recipes", "detail", id];
const path = (id: string) => `${BASE}/${encodeURIComponent(id)}`;
const uploadPath = (id: string) => `${BASE}/import/uploads/${encodeURIComponent(id)}`;

export type RecipeList = { recipes: Recipe[]; hasFamily: boolean; canImport: boolean };
/** A new image to upload, "remove" to clear the saved one, or null to leave it. */
export type RecipeImageEdit = Blob | "remove" | null;

const MAX_UPLOAD = 2 * 1024 * 1024;

export async function prepareRecipeImage(file: File, kind: "source" | "dish"): Promise<Blob> {
  if (kind === "dish") {
    return shrinkFavoriteImage(file, 1400);
  }
  const blob = await shrinkFavoriteImage(file, 2000);
  return blob.size <= MAX_UPLOAD ? blob : shrinkFavoriteImage(file, 1400);
}

function fileBody(blob: Blob) {
  const body = new FormData();
  body.set("file", blob, blob.type === "image/webp" ? "image.webp" : "image.jpg");
  return body;
}

export function useRecipes() {
  return useQuery({ queryKey: LIST, queryFn: () => api<RecipeList>(BASE) });
}

export function useRecipe(id: string) {
  return useQuery({
    queryKey: detail(id),
    queryFn: async () => (await api<{ recipe: Recipe }>(path(id))).recipe,
    retry: false,
  });
}

function useStoreRecipe() {
  const queryClient = useQueryClient();
  return (recipe: Recipe) => {
    queryClient.setQueryData(detail(recipe.id), recipe);
    void queryClient.invalidateQueries({ queryKey: LIST });
  };
}

export function useSaveRecipe() {
  const store = useStoreRecipe();
  return useMutation({
    mutationFn: async ({ id, input, image }: { id: string | null; input: RecipeInput; image: RecipeImageEdit }) => {
      let { recipe } = await api<{ recipe: Recipe }>(id ? path(id) : BASE, {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(input),
      });
      let imageError: string | null = null;
      if (image) {
        try {
          ({ recipe } = await api<{ recipe: Recipe }>(
            `${path(recipe.id)}/image`,
            image === "remove" ? { method: "DELETE" } : { method: "POST", body: fileBody(image) },
          ));
        } catch (error) {
          imageError = error instanceof Error ? error.message : "The photo could not be saved";
        }
      }
      return { recipe, imageError };
    },
    onSuccess: ({ recipe }) => store(recipe),
  });
}

export function useShareRecipe(id: string) {
  const store = useStoreRecipe();
  return useMutation({
    mutationFn: async (visibility: RecipeVisibility) =>
      (await api<{ recipe: Recipe }>(path(id), { method: "PATCH", body: JSON.stringify({ visibility }) })).recipe,
    onSuccess: store,
  });
}

export function useDeleteRecipe(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(path(id), { method: "DELETE" }),
    onSuccess: () => {
      queryClient.setQueryData<RecipeList>(LIST, (list) =>
        list ? { ...list, recipes: list.recipes.filter((recipe) => recipe.id !== id) } : list,
      );
      void queryClient.invalidateQueries({ queryKey: LIST });
      void queryClient.invalidateQueries({ queryKey: ["meals"] });
    },
  });
}

export function usePreviewRecipe() {
  return useMutation({
    mutationFn: async (source: { url: string } | { files: File[] }) => {
      let body: { url: string } | { photoTokens: string[] };
      if ("url" in source) {
        body = source;
      } else {
        const photoTokens: string[] = [];
        for (const file of source.files) {
          const staged = await api<{ photoToken: string }>(`${BASE}/import/photos`, {
            method: "POST",
            body: fileBody(await prepareRecipeImage(file, "source")),
          });
          photoTokens.push(staged.photoToken);
        }
        body = { photoTokens };
      }
      return (
        await api<{ preview: RecipePreview }>(`${BASE}/import/preview`, { method: "POST", body: JSON.stringify(body) })
      ).preview;
    },
  });
}

export function useRecipeUpload(uploadId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["recipe-upload", uploadId];
  const photos = useQuery({
    queryKey,
    queryFn: async () => (await api<{ photos: string[] }>(uploadPath(uploadId))).photos,
    retry: false,
  });
  const add = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        const result = await api<{ photos: string[] }>(uploadPath(uploadId), {
          method: "POST",
          body: fileBody(await prepareRecipeImage(file, "source")),
        });
        queryClient.setQueryData(queryKey, result.photos);
      }
    },
  });
  const clear = useMutation({
    mutationFn: () => api<void>(uploadPath(uploadId), { method: "DELETE" }),
    onSuccess: () => queryClient.setQueryData(queryKey, []),
  });
  return { photos, add, clear };
}
