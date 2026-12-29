"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TurnKind } from "@/server/turns/constants";
import type {
  ReadyAlert,
  Turn,
  TurnComment,
  TurnCompletionInput,
  TurnInput,
  TurnPatch,
  TurnTaskCheckInput,
  TurnTaskChecklistCheck,
  TurnTaskChecklistCheckInput,
  TurnTaskReviewInput,
} from "@/server/turns/types";

function invalidateTurns(queryClient: ReturnType<typeof useQueryClient>, familyId: string) {
  void queryClient.invalidateQueries({ queryKey: ["families", familyId, "turns"] });
  void queryClient.invalidateQueries({ queryKey: ["turns"] });
  void queryClient.invalidateQueries({ queryKey: ["responsibilities", "ready-alerts"] });
}

function applyChecklistCheck(turn: Turn, input: TurnTaskChecklistCheckInput): Turn {
  const task = turn.tasks.find((item) => item.checklist.some((checklistItem) => checklistItem.id === input.itemId));
  if (!task) {
    return turn;
  }
  const existing = turn.checklistChecks.find(
    (item) => item.itemId === input.itemId && item.roundNumber === turn.roundNumber && item.personId === input.personId,
  );
  const nextCheck: TurnTaskChecklistCheck = {
    id: existing?.id ?? `optimistic-${input.personId}-${input.itemId}`,
    taskId: task.id,
    itemId: input.itemId,
    roundNumber: turn.roundNumber,
    personId: input.personId,
    done: input.done,
    checkedAt: input.done ? new Date().toISOString() : null,
    checkedByPersonId: existing?.checkedByPersonId ?? null,
    checkedByName: existing?.checkedByName ?? null,
  };
  return {
    ...turn,
    checklistChecks: existing
      ? turn.checklistChecks.map((item) => (item === existing ? nextCheck : item))
      : [...turn.checklistChecks, nextCheck],
  };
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
  const turnKey = ["turns", familyId, turnSlug] as const;
  return useMutation({
    mutationFn: (input: TurnTaskChecklistCheckInput) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/checklist`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: turnKey });
      await queryClient.cancelQueries({ queryKey: ["families", familyId, "turns"] });
      const previousTurn = queryClient.getQueryData<Turn>(turnKey);
      const previousLists = queryClient.getQueriesData<Turn[]>({ queryKey: ["families", familyId, "turns"] });
      if (previousTurn) {
        queryClient.setQueryData(turnKey, applyChecklistCheck(previousTurn, input));
      }
      queryClient.setQueriesData<Turn[]>({ queryKey: ["families", familyId, "turns"] }, (turns) =>
        turns?.map((turn) => (turn.slug === turnSlug ? applyChecklistCheck(turn, input) : turn)),
      );
      return { previousTurn, previousLists };
    },
    onError: (_error, _input, context) => {
      if (context?.previousTurn) {
        queryClient.setQueryData(turnKey, context.previousTurn);
      }
      for (const [queryKey, data] of context?.previousLists ?? []) {
        queryClient.setQueryData(queryKey, data);
      }
    },
    onSuccess: (body) => {
      queryClient.setQueryData(turnKey, body.turn);
    },
    onSettled: () => invalidateTurns(queryClient, familyId),
  });
}

export function useReviewTurnTask(familyId: string, turnSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TurnTaskReviewInput) =>
      api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/review`, {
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

export function useReadyAlerts() {
  return useQuery({
    queryKey: ["responsibilities", "ready-alerts"],
    queryFn: async () => {
      const body = await api<{ alerts: ReadyAlert[] }>("/api/v1/responsibilities/ready-alerts");
      return body.alerts;
    },
    refetchInterval: 30000,
  });
}

export function useDismissReadyAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { familyId: string; turnSlug: string; taskId: string | null; personId: string }) =>
      api<{ alerts: ReadyAlert[] }>(`/api/v1/families/${input.familyId}/turns/${input.turnSlug}/ready-alerts/dismiss`, {
        method: "POST",
        body: JSON.stringify({ taskId: input.taskId, personId: input.personId }),
      }),
    onSuccess: (body) => {
      queryClient.setQueryData(["responsibilities", "ready-alerts"], body.alerts);
    },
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
