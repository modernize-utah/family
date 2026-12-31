"use client";

import { invalidateTurns } from "@family/core/turn-hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { hooks } from "@/lib/hooks";
import type { Turn, TurnComment, TurnInput, TurnPatch } from "@/server/turns/types";

export const {
  useTurns,
  useTurn,
  useAdvanceTurn,
  useSkipTurn,
  useGotoTurn,
  useCompleteTurn,
  useCheckTurnTask,
  useCheckTurnChecklistItem,
  useReviewTurnTask,
  useResponsibilityReminders,
  useReadyAlerts,
  useDismissReadyAlert,
  useDismissResponsibilityReminder,
} = hooks;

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
