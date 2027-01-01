"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ExtendedFamilyContact, ExtendedFamilyContactInput } from "@/server/extended-family/types";

export function useExtendedFamilyContacts(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "extended-family"],
    queryFn: async () =>
      (await api<{ contacts: ExtendedFamilyContact[] }>(`/api/v1/families/${familyId}/extended-family`)).contacts,
    enabled: Boolean(familyId),
  });
}

function useRefreshExtendedFamily(familyId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "extended-family"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "connections"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "addresses"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "pedigree"] }),
      queryClient.invalidateQueries({ queryKey: ["people"] }),
    ]);
  };
}

export function useSaveExtendedFamilyContact(familyId: string) {
  const refresh = useRefreshExtendedFamily(familyId);
  return useMutation({
    mutationFn: (input: { id: string | null; draft: ExtendedFamilyContactInput }) =>
      api<{ contact: ExtendedFamilyContact }>(
        input.id
          ? `/api/v1/families/${familyId}/extended-family/${input.id}`
          : `/api/v1/families/${familyId}/extended-family`,
        {
          method: input.id ? "PATCH" : "POST",
          body: JSON.stringify(input.draft),
        },
      ),
    onSuccess: refresh,
  });
}

export function useDeleteExtendedFamilyContact(familyId: string) {
  const refresh = useRefreshExtendedFamily(familyId);
  return useMutation({
    mutationFn: (contactId: string) =>
      api<void>(`/api/v1/families/${familyId}/extended-family/${contactId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}

export function useInviteExtendedFamilyContact(familyId: string) {
  const refresh = useRefreshExtendedFamily(familyId);
  return useMutation({
    mutationFn: (contactId: string) =>
      api<{ contact: ExtendedFamilyContact }>(`/api/v1/families/${familyId}/extended-family/${contactId}/invite`, {
        method: "POST",
      }),
    onSettled: refresh,
  });
}
