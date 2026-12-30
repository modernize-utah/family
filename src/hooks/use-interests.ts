"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Interest, InterestDraft } from "@/lib/interests";

const KEY = ["profile", "interests"];
const BASE = "/api/v1/profile/interests";

export function useOwnInterests() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await api<{ interests: Interest[] }>(BASE)).interests,
  });
}

function useRefreshInterests() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["profile"] }),
      queryClient.invalidateQueries({ queryKey: ["people"] }),
    ]);
  };
}

export function useSaveInterest() {
  const refresh = useRefreshInterests();
  return useMutation({
    mutationFn: (input: { id: string | null; draft: InterestDraft }) =>
      api<{ interest: Interest }>(input.id ? `${BASE}/${input.id}` : BASE, {
        method: input.id ? "PUT" : "POST",
        body: JSON.stringify(input.draft),
      }),
    onSuccess: refresh,
  });
}

export function useDeleteInterest() {
  const refresh = useRefreshInterests();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${BASE}/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}
