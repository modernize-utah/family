"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Address, AddressInput } from "@/lib/addresses";
import type { EmergencyContact, EmergencyContactInput } from "@/server/contacts/types";

export function useEmergencyContacts(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "emergency-contacts"],
    queryFn: async () =>
      (await api<{ contacts: EmergencyContact[] }>(`/api/v1/families/${familyId}/emergency-contacts`)).contacts,
    enabled: Boolean(familyId),
  });
}

function useRefreshContacts(familyId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "emergency-contacts"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] }),
      queryClient.invalidateQueries({ queryKey: ["families", familyId, "invites"] }),
    ]);
  };
}

export function useSaveEmergencyContact(familyId: string) {
  const refresh = useRefreshContacts(familyId);
  return useMutation({
    mutationFn: (input: { id: string | null; draft: EmergencyContactInput }) =>
      api<{ contact: EmergencyContact }>(
        input.id
          ? `/api/v1/families/${familyId}/emergency-contacts/${input.id}`
          : `/api/v1/families/${familyId}/emergency-contacts`,
        {
          method: input.id ? "PATCH" : "POST",
          body: JSON.stringify(input.draft),
        },
      ),
    onSuccess: refresh,
  });
}

export function useDeleteEmergencyContact(familyId: string) {
  const refresh = useRefreshContacts(familyId);
  return useMutation({
    mutationFn: (contactId: string) =>
      api<void>(`/api/v1/families/${familyId}/emergency-contacts/${contactId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}

export function useInviteEmergencyContact(familyId: string) {
  const refresh = useRefreshContacts(familyId);
  return useMutation({
    mutationFn: (contactId: string) =>
      api<{ contact: EmergencyContact }>(`/api/v1/families/${familyId}/emergency-contacts/${contactId}/invite`, {
        method: "POST",
      }),
    onSettled: refresh,
  });
}

export function useOwnAddresses() {
  return useQuery({
    queryKey: ["profile", "addresses"],
    queryFn: async () => (await api<{ addresses: Address[] }>("/api/v1/profile/addresses")).addresses,
  });
}

export function usePersonAddresses(familyId: string, personId: string) {
  return useQuery({
    queryKey: ["families", familyId, "members", personId, "addresses"],
    queryFn: async () =>
      (await api<{ addresses: Address[] }>(`/api/v1/families/${familyId}/members/${personId}/addresses`)).addresses,
    enabled: Boolean(familyId && personId),
  });
}

export function useFamilyAddresses(familyId: string) {
  return useQuery({
    queryKey: ["families", familyId, "addresses"],
    queryFn: async () => (await api<{ addresses: Address[] }>(`/api/v1/families/${familyId}/addresses`)).addresses,
    enabled: Boolean(familyId),
  });
}

function useRefreshAddresses(familyId?: string, personId?: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ["profile", "addresses"] });
    if (familyId) {
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "emergency-contacts"] });
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "addresses"] });
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] });
      if (personId) {
        await queryClient.invalidateQueries({ queryKey: ["families", familyId, "members", personId, "addresses"] });
      } else {
        await queryClient.invalidateQueries({ queryKey: ["families", familyId, "members"] });
      }
    }
  };
}

export function useSaveAddress(options: { familyId?: string; personId?: string } = {}) {
  const refresh = useRefreshAddresses(options.familyId, options.personId);
  const own = !options.familyId || !options.personId;
  return useMutation({
    mutationFn: (input: { id: string | null; draft: AddressInput }) => {
      const base = own
        ? "/api/v1/profile/addresses"
        : `/api/v1/families/${options.familyId}/members/${options.personId}/addresses`;
      return api<{ address: Address }>(input.id ? `${base}/${input.id}` : base, {
        method: input.id ? "PATCH" : "POST",
        body: JSON.stringify(input.draft),
      });
    },
    onSuccess: refresh,
  });
}

export function useDeleteAddress(options: { familyId?: string; personId?: string } = {}) {
  const refresh = useRefreshAddresses(options.familyId, options.personId);
  const own = !options.familyId || !options.personId;
  return useMutation({
    mutationFn: (addressId: string) => {
      const base = own
        ? "/api/v1/profile/addresses"
        : `/api/v1/families/${options.familyId}/members/${options.personId}/addresses`;
      return api<void>(`${base}/${addressId}`, { method: "DELETE" });
    },
    onSuccess: refresh,
  });
}
