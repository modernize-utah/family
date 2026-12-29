"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  Meal,
  MealInput,
  MealPlan,
  MealPlanInput,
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

function invalidateMeals(queryClient: ReturnType<typeof useQueryClient>, familyId: string) {
  return queryClient.invalidateQueries({ queryKey: ["meals", familyId] });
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
