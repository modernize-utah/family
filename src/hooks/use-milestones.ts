"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Milestone, MilestoneAttachment, MilestoneDraft } from "@/lib/milestones";

const BASE = "/api/v1/profile/milestones";

export type MilestoneList = { milestones: Milestone[]; canEdit: boolean };

function key(personId?: string) {
  return ["profile", "milestones", personId ?? "me"] as const;
}

export function useMilestones(personId?: string) {
  return useQuery({
    queryKey: key(personId),
    queryFn: async () => {
      const query = personId ? `?personId=${encodeURIComponent(personId)}` : "";
      return api<MilestoneList>(`${BASE}${query}`);
    },
  });
}

function useRefreshMilestones() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["profile"] }),
      queryClient.invalidateQueries({ queryKey: ["people"] }),
    ]);
  };
}

export function useSaveMilestone(personId?: string) {
  const refresh = useRefreshMilestones();
  return useMutation({
    mutationFn: (input: { id: string | null; draft: MilestoneDraft }) =>
      api<{ milestone: Milestone }>(input.id ? `${BASE}/${input.id}` : BASE, {
        method: input.id ? "PUT" : "POST",
        body: JSON.stringify(input.id ? input.draft : { ...input.draft, personId }),
      }),
    onSuccess: refresh,
  });
}

export function useDeleteMilestone() {
  const refresh = useRefreshMilestones();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${BASE}/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}

export function useUploadMilestoneAttachment() {
  const refresh = useRefreshMilestones();
  return useMutation({
    mutationFn: async (input: { milestoneId: string; file: File }) => {
      const body = new FormData();
      body.set("file", input.file);
      return api<{ attachment: MilestoneAttachment }>(`${BASE}/${input.milestoneId}/attachments`, { method: "POST", body });
    },
    onSuccess: refresh,
  });
}

export function useDeleteMilestoneAttachment() {
  const refresh = useRefreshMilestones();
  return useMutation({
    mutationFn: (input: { milestoneId: string; attachmentId: string }) =>
      api<void>(`${BASE}/${input.milestoneId}/attachments/${input.attachmentId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}
