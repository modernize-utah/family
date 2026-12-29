"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Palette, PaletteSuggestions } from "@/lib/palette";

const KEY = ["profile", "palette"];
const BASE = "/api/v1/profile/palette";

export type OwnPalette = { personId: string; palette: Palette };

export function usePalette() {
  return useQuery({ queryKey: KEY, queryFn: () => api<OwnPalette>(BASE) });
}

export function useSavePalette() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ personId, palette }: OwnPalette) =>
      api<OwnPalette>(BASE, { method: "PATCH", body: JSON.stringify({ personId, ...palette }) }),
    onSuccess: (saved) => queryClient.setQueryData(KEY, saved),
  });
}

export function useSuggestColors() {
  return useMutation({
    mutationFn: ({ personId, palette, previous }: OwnPalette & { previous: string[] }) =>
      api<PaletteSuggestions>(`${BASE}/suggestions`, {
        method: "POST",
        body: JSON.stringify({ personId, ...palette, previous }),
      }),
  });
}
