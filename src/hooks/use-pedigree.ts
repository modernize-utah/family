"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AddRelativeInput, LinkExistingInput, PedigreeRelation, PedigreeView } from "@/lib/pedigree/types";

export function usePedigree(familyId: string, rootPersonId?: string) {
  return useQuery({
    queryKey: ["families", familyId, "pedigree", rootPersonId ?? ""],
    queryFn: async () => {
      const query = rootPersonId ? `?rootPersonId=${encodeURIComponent(rootPersonId)}` : "";
      return (await api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree${query}`)).pedigree;
    },
    enabled: Boolean(familyId),
  });
}

function useRefreshPedigree(familyId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "pedigree"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "extended-family"] }),
    ]);
  };
}

export function useAddRelative(familyId: string) {
  const refresh = useRefreshPedigree(familyId);
  return useMutation({
    mutationFn: (input: AddRelativeInput) =>
      api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree/relatives`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: refresh,
  });
}

export function useLinkPedigreePerson(familyId: string) {
  const refresh = useRefreshPedigree(familyId);
  return useMutation({
    mutationFn: (input: LinkExistingInput) =>
      api<{ pedigree: PedigreeView }>(`/api/v1/families/${familyId}/pedigree/links`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: refresh,
  });
}

export function usePedigreeRelation(familyId: string, fromPersonId: string, toPersonId: string) {
  return useQuery({
    queryKey: ["families", familyId, "pedigree", "relation", fromPersonId, toPersonId],
    queryFn: async () =>
      (
        await api<{ relation: PedigreeRelation }>(
          `/api/v1/families/${familyId}/pedigree/relation?fromPersonId=${encodeURIComponent(fromPersonId)}&toPersonId=${encodeURIComponent(toPersonId)}`,
        )
      ).relation,
    enabled: Boolean(familyId && fromPersonId && toPersonId && fromPersonId !== toPersonId),
  });
}
