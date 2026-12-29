"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  Meal,
  MealInput,
  MealPlan,
  MealPlanInput,
  MealPrepItem,
  MealPrepItemInput,
  MealSuggestionRequest,
  MealSuggestionRequestInput,
  MealRuleSet,
  MealRuleSetGrant,
  MealRuleSetInput,
  MealsOverview,
} from "@/server/meals/types";

export function useMealsOverview(familyId: string, from: string, to: string) {
  return useQuery({
    queryKey: ["meals", familyId, from, to],
    queryFn: () => api<MealsOverview>(`/api/v1/families/${familyId}/meals?from=${from}&to=${to}`),
    enabled: Boolean(familyId && from && to),
  });
}

export function useMealRuleSets(familyId: string) {
  return useQuery({
    queryKey: ["meals", familyId, "rule-sets"],
    queryFn: async () => {
      const body = await api<{ ruleSets: MealRuleSet[] }>(`/api/v1/families/${familyId}/meals/rule-sets`);
      return body.ruleSets;
    },
    enabled: Boolean(familyId),
  });
}

const MY_REQUESTS_KEY = ["meals", "my-requests"];

function invalidateMeals(queryClient: ReturnType<typeof useQueryClient>, familyId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["meals", familyId] }),
    queryClient.invalidateQueries({ queryKey: MY_REQUESTS_KEY }),
  ]);
}

function useMealMutation<TInput, TResult>(
  familyId: string,
  mutationFn: (input: TInput) => Promise<TResult>,
  touchesCalendar = false,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all([
        invalidateMeals(queryClient, familyId),
        touchesCalendar ? queryClient.invalidateQueries({ queryKey: ["calendar", familyId, "events"] }) : null,
      ]);
    },
  });
}

export function useMyMealRequests() {
  return useQuery({
    queryKey: MY_REQUESTS_KEY,
    queryFn: async () => {
      const body = await api<{ requests: MealSuggestionRequest[] }>("/api/v1/meals/requests");
      return body.requests;
    },
    refetchInterval: 30000,
  });
}

export function useCreateMealPrepItem(familyId: string) {
  return useMealMutation(
    familyId,
    (input: MealPrepItemInput) =>
      api<{ item: MealPrepItem }>(`/api/v1/families/${familyId}/meals/prep-items`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    true,
  );
}

export function useUpdateMealPrepItem(familyId: string) {
  return useMealMutation(
    familyId,
    ({ itemId, input }: { itemId: string; input: MealPrepItemInput }) =>
      api<{ item: MealPrepItem }>(`/api/v1/families/${familyId}/meals/prep-items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    true,
  );
}

export function useDeleteMealPrepItem(familyId: string) {
  return useMealMutation(
    familyId,
    (itemId: string) => api(`/api/v1/families/${familyId}/meals/prep-items/${itemId}`, { method: "DELETE" }),
    true,
  );
}

export function useCreateMealRequest(familyId: string) {
  return useMealMutation(familyId, (input: MealSuggestionRequestInput) =>
    api<{ request: MealSuggestionRequest }>(`/api/v1/families/${familyId}/meals/requests`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  );
}

export function useCloseMealRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ familyId, requestId, action }: { familyId: string; requestId: string; action: "decline" | "cancel" }) =>
      api(`/api/v1/families/${familyId}/meals/requests/${requestId}/${action}`, { method: "POST" }),
    onSuccess: async (_result, { familyId }) => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useCreateMealRuleSet(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MealRuleSetInput) =>
      api<{ ruleSet: MealRuleSet }>(`/api/v1/families/${familyId}/meals/rule-sets`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useUpdateMealRuleSet(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ruleSetId, input }: { ruleSetId: string; input: MealRuleSetInput }) =>
      api<{ ruleSet: MealRuleSet }>(`/api/v1/families/${familyId}/meals/rule-sets/${ruleSetId}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useDeleteMealRuleSet(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ruleSetId: string) =>
      api(`/api/v1/families/${familyId}/meals/rule-sets/${ruleSetId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useCreateMeal(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MealInput) =>
      api<{ meal: Meal }>(`/api/v1/families/${familyId}/meals`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useUpdateMeal(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mealId, input }: { mealId: string; input: MealInput }) =>
      api<{ meal: Meal }>(`/api/v1/families/${familyId}/meals/${mealId}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useAcceptMeal(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mealId: string) =>
      api<{ meal: Meal }>(`/api/v1/families/${familyId}/meals/${mealId}/accept`, { method: "POST" }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useRejectMeal(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mealId: string) =>
      api<{ meal: Meal }>(`/api/v1/families/${familyId}/meals/${mealId}/reject`, { method: "POST" }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useSetMealPlan(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MealPlanInput) =>
      api<{ plan: MealPlan }>(`/api/v1/families/${familyId}/meals/plans`, {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useClearMealPlan(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, slot }: { date: string; slot: string }) =>
      api(`/api/v1/families/${familyId}/meals/plans?date=${date}&slot=${slot}`, { method: "DELETE" }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}

export function useGrantMealRuleSet(familyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ruleSetId, date }: { ruleSetId: string; date: string }) =>
      api<{ grant: MealRuleSetGrant }>(`/api/v1/families/${familyId}/meals/rule-sets/${ruleSetId}/grants`, {
        method: "POST",
        body: JSON.stringify({ date }),
      }),
    onSuccess: async () => {
      await invalidateMeals(queryClient, familyId);
    },
  });
}
