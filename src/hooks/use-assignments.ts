"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Assignment, AssignmentComment, AssignmentInput, AssignmentPatch } from "@/server/assignments/types";

export type AssignmentListParams = {
  box?: "mine" | "sent";
  status?: string;
  priority?: string;
  sort?: string;
};

function listPath(familyId: string, params: AssignmentListParams) {
  const search = new URLSearchParams();
  if (params.box) search.set("box", params.box);
  if (params.status) search.set("status", params.status);
  if (params.priority) search.set("priority", params.priority);
  if (params.sort) search.set("sort", params.sort);
  const query = search.toString();
  return `/api/v1/families/${familyId}/assignments${query ? `?${query}` : ""}`;
}

export function useAssignments(familyId: string, params: AssignmentListParams) {
  return useQuery({
    queryKey: ["families", familyId, "assignments", params],
    queryFn: async () => {
      const body = await api<{ assignments: Assignment[] }>(listPath(familyId, params));
      return body.assignments;
    },
    enabled: Boolean(familyId),
  });
}

export function useAssignment(familyId: string, assignmentId: string | undefined) {
  return useQuery({
    queryKey: ["families", familyId, "assignments", assignmentId],
    queryFn: async () => {
      const body = await api<{ assignment: Assignment }>(`/api/v1/families/${familyId}/assignments/${assignmentId}`);
      return body.assignment;
    },
    enabled: Boolean(familyId && assignmentId),
  });
}

export function useAssignmentReminders() {
  return useQuery({
    queryKey: ["assignments", "reminders"],
    queryFn: async () => {
      const body = await api<{ assignments: Assignment[] }>("/api/v1/assignments/reminders");
      return body.assignments;
    },
    refetchInterval: 30000,
  });
}

function invalidateAssignments(queryClient: ReturnType<typeof useQueryClient>, familyId: string) {
  void queryClient.invalidateQueries({ queryKey: ["families", familyId, "assignments"] });
  void queryClient.invalidateQueries({ queryKey: ["assignments", "reminders"] });
}

export function useCreateAssignment(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AssignmentInput) =>
      api<{ assignment: Assignment }>(`/api/v1/families/${familyId}/assignments`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateAssignments(queryClient, familyId),
  });
}

export function useUpdateAssignment(familyId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AssignmentPatch) =>
      api<{ assignment: Assignment }>(`/api/v1/families/${familyId}/assignments/${assignmentId}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateAssignments(queryClient, familyId),
  });
}

export function useSetAssignmentStatus(familyId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: string) =>
      api<{ assignment: Assignment }>(`/api/v1/families/${familyId}/assignments/${assignmentId}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => invalidateAssignments(queryClient, familyId),
  });
}

export function useAddAssignmentComment(familyId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; notifyEmail?: boolean }) =>
      api<{ comment: AssignmentComment }>(`/api/v1/families/${familyId}/assignments/${assignmentId}/comments`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateAssignments(queryClient, familyId),
  });
}

export function useDismissAssignmentReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { familyId: string; assignmentId: string }) =>
      api<{ assignment: Assignment }>(
        `/api/v1/families/${input.familyId}/assignments/${input.assignmentId}/reminder/dismiss`,
        { method: "POST" },
      ),
    onSuccess: (_data, input) => invalidateAssignments(queryClient, input.familyId),
  });
}
