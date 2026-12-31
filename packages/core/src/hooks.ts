import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "./api";
import { createTurnHooks } from "./turn-hooks";
import type { Family, FamilyMember, MeResponse, VisibleGoogleTask, VisibleGoogleTaskList } from "./types";

export type CreateTaskInput = { listId: string; title: string; notes?: string; due?: string | null };
export type UpdateTaskInput = { id: string; title?: string; notes?: string; due?: string | null; completed?: boolean };

/** Binds the shared hooks to one app's API client. Call once per app. */
export function createHooks(api: ApiClient) {
  function useMe() {
    return useQuery({
      queryKey: ["me"],
      queryFn: () => api<MeResponse>("/api/v1/me"),
    });
  }

  function useDefaultFamily() {
    return useQuery({
      queryKey: ["families", "default"],
      queryFn: async () => {
        const body = await api<{ family: Family | null }>("/api/v1/families/default");
        return body.family;
      },
    });
  }

  function useFamilies() {
    return useQuery({
      queryKey: ["families"],
      queryFn: async () => {
        const body = await api<{ families: Family[] }>("/api/v1/families");
        return body.families;
      },
    });
  }

  function useFamilyMembers(familyId: string) {
    return useQuery({
      queryKey: ["families", familyId, "members"],
      queryFn: async () => {
        const body = await api<{ members: FamilyMember[] }>(`/api/v1/families/${familyId}/members`);
        return body.members;
      },
      enabled: Boolean(familyId),
    });
  }

  function useTaskLists(familyId: string) {
    return useQuery({
      queryKey: ["tasks", familyId, "lists"],
      enabled: Boolean(familyId),
      queryFn: async () => {
        const body = await api<{ lists: VisibleGoogleTaskList[] }>(`/api/v1/families/${familyId}/tasks/lists`);
        return body.lists;
      },
    });
  }

  function useCreateTask(familyId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: CreateTaskInput) =>
        api<{ task: VisibleGoogleTask }>(`/api/v1/families/${familyId}/tasks/lists/${input.listId}/tasks`, {
          method: "POST",
          body: JSON.stringify({ title: input.title, notes: input.notes, due: input.due }),
        }),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
      },
    });
  }

  function useUpdateTask(familyId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: UpdateTaskInput) =>
        api<{ task: VisibleGoogleTask }>(`/api/v1/families/${familyId}/tasks/${input.id}`, {
          method: "PATCH",
          body: JSON.stringify({ title: input.title, notes: input.notes, due: input.due, completed: input.completed }),
        }),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["tasks", familyId, "lists"] });
      },
    });
  }

  return { useMe, useDefaultFamily, useFamilies, useFamilyMembers, useTaskLists, useCreateTask, useUpdateTask, ...createTurnHooks(api) };
}
