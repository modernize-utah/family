"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TasksIntegrationStatus, VisibleGoogleTask, VisibleGoogleTaskList } from "@/server/tasks/types";

export function useTasksIntegration() {
  return useQuery({
    queryKey: ["integrations", "google-tasks"],
    queryFn: () => api<TasksIntegrationStatus>("/api/v1/integrations/google-tasks"),
  });
}

export function useDisconnectGoogleTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/v1/integrations/google-tasks/disconnect", { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["integrations", "google-tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useTaskLists(familyId: string) {
  return useQuery({
    queryKey: ["tasks", familyId, "lists"],
    enabled: Boolean(familyId),
    queryFn: async () => {
      const body = await api<{ lists: VisibleGoogleTaskList[] }>(`/api/v1/families/${familyId}/tasks/lists`);
      return body.lists;
    },
  });
}

export function useCreateTaskList(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (title: string) =>
      api<{ list: VisibleGoogleTaskList }>(`/api/v1/families/${familyId}/tasks/lists`, {
        method: "POST",
        body: JSON.stringify({ title }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}

export function useUpdateTaskList(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; title: string }) =>
      api<{ list: VisibleGoogleTaskList }>(`/api/v1/families/${familyId}/tasks/lists/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: input.title }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}

export function useDeleteTaskList(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listId: string) => api(`/api/v1/families/${familyId}/tasks/lists/${listId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}

export function useCreateTask(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { listId: string; title: string; notes?: string; due?: string | null }) =>
      api<{ task: VisibleGoogleTask }>(`/api/v1/families/${familyId}/tasks/lists/${input.listId}/tasks`, {
        method: "POST",
        body: JSON.stringify({ title: input.title, notes: input.notes, due: input.due }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}

export function useUpdateTask(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      title: string;
      notes?: string;
      due?: string | null;
      completed?: boolean;
    }) =>
      api<{ task: VisibleGoogleTask }>(`/api/v1/families/${familyId}/tasks/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}

export function useDeleteTask(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => api(`/api/v1/families/${familyId}/tasks/${taskId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}

export function useSyncTasks(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/api/v1/families/${familyId}/tasks/sync`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
    },
  });
}
