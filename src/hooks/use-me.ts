"use client";

import { hooks } from "@/lib/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Profile, ProfileInput } from "@/server/profile/types";

export type { MeResponse } from "@family/core/types";

export const { useMe } = hooks;

export function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const body = await api<{ profile: Profile }>("/api/v1/profile");
      return body.profile;
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) =>
      api<{ profile: Profile }>("/api/v1/profile", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      // Names appear across the app, so refresh every cached view.
      await queryClient.invalidateQueries();
    },
  });
}

export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: Blob) => {
      const body = new FormData();
      body.set("file", file, "avatar.jpg");
      return api<{ profile: Profile }>("/api/v1/profile/avatar", {
        method: "POST",
        body,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function useDeleteAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ profile: Profile }>("/api/v1/profile/avatar", {
        method: "DELETE",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function useCompleteOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) =>
      api<{ profile: Profile }>("/api/v1/profile/complete", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}
