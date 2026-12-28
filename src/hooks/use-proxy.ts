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
    mutationFn: (input: { personId: string; pincode?: string; password?: string }) =>
      api<{ proxy: { active: boolean; actingPerson: Person } }>("/api/v1/proxy", {
        method: "POST",
        body: JSON.stringify(input),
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
