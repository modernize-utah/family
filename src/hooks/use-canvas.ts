"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CanvasIntegrationStatus, SchoolItemsResponse, VisibleCanvasHost } from "@/server/canvas/types";

export function useCanvasIntegration() {
  return useQuery({
    queryKey: ["integrations", "canvas"],
    queryFn: () => api<CanvasIntegrationStatus>("/api/v1/integrations/canvas"),
  });
}

export function useConnectCanvas() {
  return useMutation({
    mutationFn: (canvasUrl: string) =>
      api<{ mode: "oauth" | "token"; url?: string; host: string }>("/api/v1/integrations/canvas/connect", {
        method: "POST",
        body: JSON.stringify({ canvasUrl }),
      }),
  });
}

export function useConnectCanvasToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { canvasUrl: string; accessToken: string }) =>
      api<CanvasIntegrationStatus>("/api/v1/integrations/canvas/token", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "canvas"] });
      await queryClient.invalidateQueries({ queryKey: ["school"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useDisconnectCanvas() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/v1/integrations/canvas/disconnect", { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "canvas"] });
      await queryClient.invalidateQueries({ queryKey: ["school"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useConnectCanvasCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (feedUrl: string) =>
      api<CanvasIntegrationStatus>("/api/v1/integrations/canvas/calendar", {
        method: "POST",
        body: JSON.stringify({ feedUrl }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "canvas"] });
      await queryClient.invalidateQueries({ queryKey: ["school"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useDisconnectCanvasCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/v1/integrations/canvas/calendar/disconnect", { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "canvas"] });
      await queryClient.invalidateQueries({ queryKey: ["school"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useSchoolItems(familyId: string) {
  return useQuery({
    queryKey: ["school", familyId, "items"],
    enabled: Boolean(familyId),
    queryFn: () => api<SchoolItemsResponse>(`/api/v1/families/${familyId}/school/items`),
  });
}

export function useSyncSchool(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/api/v1/families/${familyId}/school/sync`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["school", familyId, "items"] });
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

export function useCanvasHosts(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "canvas-hosts"],
    enabled,
    queryFn: async () => {
      const body = await api<{ hosts: VisibleCanvasHost[] }>("/api/v1/admin/canvas-hosts");
      return body.hosts;
    },
  });
}

export function useSaveCanvasHost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id?: string;
      canvasUrl: string;
      displayName?: string;
      clientId: string;
      clientSecret?: string;
      enabled?: boolean;
    }) =>
      api<{ host: VisibleCanvasHost }>(input.id ? `/api/v1/admin/canvas-hosts/${input.id}` : "/api/v1/admin/canvas-hosts", {
        method: input.id ? "PATCH" : "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "canvas-hosts"] });
    },
  });
}

export function useDeleteCanvasHost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/v1/admin/canvas-hosts/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "canvas-hosts"] });
    },
  });
}
