"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Person } from "@/server/profile/types";

async function invalidateAfterProxy(queryClient: ReturnType<typeof useQueryClient>) {
  await queryClient.invalidateQueries();
}

export function useStartProxy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (personId: string) =>
      api<{ proxy: { active: boolean; actingPerson: Person } }>("/api/v1/proxy", {
        method: "POST",
        body: JSON.stringify({ personId }),
      }),
    onSuccess: async () => {
      await invalidateAfterProxy(queryClient);
    },
  });
}

export function useStopProxy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ proxy: { active: boolean; actingPerson: null } }>("/api/v1/proxy", {
        method: "DELETE",
      }),
    onSuccess: async () => {
      await invalidateAfterProxy(queryClient);
    },
  });
}
