import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "./api";
import type { TurnKind } from "./turn-constants";
import type {
  ReadyAlert,
  Turn,
  TurnCompletionInput,
  TurnTaskCheckInput,
  TurnTaskChecklistCheck,
  TurnTaskChecklistCheckInput,
  TurnTaskReviewInput,
} from "./turn-types";

export function invalidateTurns(queryClient: ReturnType<typeof useQueryClient>, familyId: string) {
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

export function createTurnHooks(api: ApiClient) {
  function useTurns(familyId: string, kind?: TurnKind) {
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

  function useTurn(familyId: string, turnSlug: string | undefined) {
    return useQuery({
      queryKey: ["turns", familyId, turnSlug],
      queryFn: async () => {
        const body = await api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}`);
        return body.turn;
      },
      enabled: Boolean(familyId && turnSlug),
    });
  }

  function useAdvanceTurn(familyId: string, turnSlug: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: () =>
        api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/next`, {
          method: "POST",
        }),
      onSuccess: (body) => {
        queryClient.setQueryData(["turns", familyId, turnSlug], body.turn);
        invalidateTurns(queryClient, familyId);
      },
    });
  }

  function useSkipTurn(familyId: string, turnSlug: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (personId: string) =>
        api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/skip`, {
          method: "POST",
          body: JSON.stringify({ personId }),
        }),
      onSuccess: (body) => {
        queryClient.setQueryData(["turns", familyId, turnSlug], body.turn);
        invalidateTurns(queryClient, familyId);
      },
    });
  }

  function useGotoTurn(familyId: string, turnSlug: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (personId: string) =>
        api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/goto`, {
          method: "POST",
          body: JSON.stringify({ personId }),
        }),
      onSuccess: (body) => {
        queryClient.setQueryData(["turns", familyId, turnSlug], body.turn);
        invalidateTurns(queryClient, familyId);
      },
    });
  }

  function useCompleteTurn(familyId: string, turnSlug: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: TurnCompletionInput) =>
        api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/completions`, {
          method: "POST",
          body: JSON.stringify(input),
        }),
      onSuccess: (body) => {
        queryClient.setQueryData(["turns", familyId, turnSlug], body.turn);
        invalidateTurns(queryClient, familyId);
      },
    });
  }

  function useCheckTurnTask(familyId: string, turnSlug: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: TurnTaskCheckInput) =>
        api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/tasks`, {
          method: "POST",
          body: JSON.stringify(input),
        }),
      onSuccess: (body) => {
        queryClient.setQueryData(["turns", familyId, turnSlug], body.turn);
        invalidateTurns(queryClient, familyId);
      },
    });
  }

  function useCheckTurnChecklistItem(familyId: string, turnSlug: string) {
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

  function useReviewTurnTask(familyId: string, turnSlug: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: TurnTaskReviewInput) =>
        api<{ turn: Turn }>(`/api/v1/families/${familyId}/turns/${turnSlug}/review`, {
          method: "POST",
          body: JSON.stringify(input),
        }),
      onSuccess: (body) => {
        queryClient.setQueryData(["turns", familyId, turnSlug], body.turn);
        invalidateTurns(queryClient, familyId);
      },
    });
  }

  function useResponsibilityReminders() {
    return useQuery({
      queryKey: ["responsibilities", "reminders"],
      queryFn: async () => {
        const body = await api<{ responsibilities: Turn[] }>("/api/v1/responsibilities/reminders");
        return body.responsibilities;
      },
      refetchInterval: 30000,
    });
  }

  function useReadyAlerts() {
    return useQuery({
      queryKey: ["responsibilities", "ready-alerts"],
      queryFn: async () => {
        const body = await api<{ alerts: ReadyAlert[] }>("/api/v1/responsibilities/ready-alerts");
        return body.alerts;
      },
      refetchInterval: 30000,
    });
  }

  function useDismissReadyAlert() {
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

  function useDismissResponsibilityReminder() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: { familyId: string; turnSlug: string }) =>
        api<{ turn: Turn }>(`/api/v1/families/${input.familyId}/turns/${input.turnSlug}/reminder/dismiss`, {
          method: "POST",
        }),
      onSuccess: (body, input) => {
        queryClient.setQueryData(["turns", input.familyId, input.turnSlug], body.turn);
        invalidateTurns(queryClient, input.familyId);
        void queryClient.invalidateQueries({ queryKey: ["responsibilities", "reminders"] });
      },
    });
  }

  return {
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
  };
}
