"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { VisiblePersonPayload } from "@/server/privacy/fields-service";
import type { BuiltinFieldKey, Visibility } from "@/server/privacy/constants";

export function useOwnFields() {
  return useQuery({
    queryKey: ["profile", "fields"],
    queryFn: () => api<VisiblePersonPayload>("/api/v1/profile/fields"),
  });
}

export function useSaveVisibility() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (visibilities: Partial<Record<BuiltinFieldKey, Visibility>>) =>
      api<{ visibilities: Record<string, Visibility> }>("/api/v1/profile/visibility", {
        method: "PATCH",
        body: JSON.stringify(visibilities),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile", "fields"] });
    },
  });
}

export function useCreateField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      label: string;
      value: string;
      valueKind: string;
      visibility: string;
      secret: boolean;
      copyToFamilyMembers?: boolean;
    }) => api("/api/v1/profile/fields", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile", "fields"] });
    },
  });
}

export function useUpdateField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; label?: string; value?: string; visibility?: string; secret?: boolean }) =>
      api(`/api/v1/profile/fields/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile", "fields"] });
      await queryClient.invalidateQueries({ queryKey: ["people"] });
    },
  });
}

export function useDeleteField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/v1/profile/fields/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile", "fields"] });
    },
  });
}

export function useUnlockSecrets() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { pin: string }) =>
      api("/api/v1/secrets/unlock", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["people"] });
      await queryClient.invalidateQueries({ queryKey: ["profile", "fields"] });
    },
  });
}

export function usePinStatus() {
  return useQuery({
    queryKey: ["settings", "pin"],
    queryFn: () => api<{ hasPin: boolean }>("/api/v1/settings/pin"),
  });
}

export function useSetPin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { pin: string; currentPin?: string }) =>
      api("/api/v1/settings/pin", { method: "PUT", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "pin"] });
    },
  });
}

export function usePincodeStatus() {
  return useQuery({
    queryKey: ["settings", "pincode"],
    queryFn: () => api<{ hasPincode: boolean }>("/api/v1/settings/pincode"),
  });
}

export function useSetPincode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { pincode: string; currentPincode?: string }) =>
      api("/api/v1/settings/pincode", { method: "PUT", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "pincode"] });
    },
  });
}

export function useChildSignIn() {
  return useQuery({
    queryKey: ["settings", "child-sign-in"],
    queryFn: () => api<{ username: string | null }>("/api/v1/settings/child-sign-in"),
  });
}

export function useUpdateChildSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { username?: string; currentPassword: string; newPassword?: string }) =>
      api<{ username: string }>("/api/v1/settings/child-sign-in", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "child-sign-in"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["families"] });
    },
  });
}

export function useFieldTemplates(familyId: string, enabled = true) {
  return useQuery({
    queryKey: ["families", familyId, "field-templates"],
    queryFn: async () => {
      const body = await api<{
        templates: Array<{ id: string; label: string; visibility: string; secret: boolean; valueKind?: string }>;
      }>(
        `/api/v1/families/${familyId}/field-templates`,
      );
      return body.templates;
    },
    enabled: Boolean(familyId) && enabled,
  });
}

export function useCreateFieldTemplate(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { label: string; visibility: string; secret: boolean; valueKind: string }) =>
      api(`/api/v1/families/${familyId}/field-templates`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "field-templates"] });
    },
  });
}

export function useUpdateFieldTemplate(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; visibility?: string; secret?: boolean; label?: string; valueKind?: string }) =>
      api(`/api/v1/families/${familyId}/field-templates/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "field-templates"] });
    },
  });
}

export function useDeleteFieldTemplate(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/v1/families/${familyId}/field-templates/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["families", familyId, "field-templates"] });
    },
  });
}
