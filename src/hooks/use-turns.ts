"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TurnKind } from "@/server/turns/constants";
import type {
  Turn,
  TurnComment,
  TurnCompletionInput,
  TurnInput,
  TurnPatch,
  TurnTaskCheckInput,
  TurnTaskChecklistCheckInput,
} from "@/server/turns/types";

function invalidateTurns(queryClient: ReturnType<typeof useQueryClient>, familyId: string) {
  void queryClient.invalidateQueries({ queryKey: ["families", familyId, "turns"] });
  void queryClient.invalidateQueries({ queryKey: ["turns"] });
}

export function useTurns(familyId: string, kind?: TurnKind) {
  return useQuery({
    queryKey: ["families", familyId, "turns", kind ?? "all"],
    queryFn: async () => {
      const query = kind ? `?kind=${kind}` : "";
      const body = await api<{ turns: Turn[] }>(`/api/v1/families/${familyId}/turns${query}`);
      return body.turns;
    },
    enabled: Boolean(familyId),
  });
}

export function useTurn(familyId: string, turnSlug: string | undefined) {
  return useQuery({
    queryKey: ["turns", familyId, turnSlug],
    queryFn: async () => {
      const body = await api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}`);
      return body.turn;
    },
    enabled: Boolean(familyId && turnSlug),
  });
}

export function useCreateTurn(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TurnInput) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useUpdateTurn(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TurnPatch) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useDeleteTurn(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<void>(`/api/v1/families/${familyId}/turns/${turnSlug}`, {
        method: "DELETE",
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useAdvanceTurn(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/next`, {
        method: "POST",
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useSkipTurn(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (personId: string) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/skip`, {
        method: "POST",
        body: JSON.stringify({ personId }),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useGotoTurn(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (personId: string) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/goto`, {
        method: "POST",
        body: JSON.stringify({ personId }),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useCompleteTurn(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TurnCompletionInput) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/completions`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useCheckTurnTask(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TurnTaskCheckInput) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/tasks`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useCheckTurnChecklistItem(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TurnTaskChecklistCheckInput) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/checklist`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useAddTurnComment(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; notifyEmail?: boolean }) =>
      api<{ comment: TurnComment }>(`/api/v1/families/${familyId}/turns/${turnSlug}/comments`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () => invalidateTurns(queryClient, familyId),
  });
}

export function useResponsibilityReminders() {
  return useQuery({
    queryKey: ["responsibilities", "reminders"],
    queryFn: async () => {
      const body = await api<{ responsibilities: Turn[] }>("/api/v1/responsibilities/reminders");
      return body.responsibilities;
    },
    refetchInterval: 30000,
  });
}

export function useDismissResponsibilityReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { familyId: string; turnSlug: string }) =>
      api<{ turn: Turn }>(`/api/v1/families/${input.familyId}/turns/${input.turnSlug}/reminder/dismiss`, {
        method: "POST",
      }),
    onSuccess: (_data, input) => {
      invalidateTurns(queryClient, input.familyId);
      void queryClient.invalidateQueries({ queryKey: ["responsibilities", "reminders"] });
    },
  });
}
