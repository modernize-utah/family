"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { InfoDefinition } from "@/lib/member-info/dsl";
import type { InfoEntry, InfoEntryInput, InfoList, InfoShare, InfoShareInput, InfoType, RevealedInfo, SharedInfoGroup } from "@/lib/member-info/types";

const KEY = ["member-info"];
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

function useInfoMutation<I, O>(mutationFn: (input: I) => Promise<O>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => client.invalidateQueries({ queryKey: KEY }) });
}

export function useInfoList(personId?: string) {
  return useQuery({
    queryKey: [...KEY, "list", personId ?? "me"],
    queryFn: () => api<InfoList>(`/api/v1/info/entries${personId ? `?personId=${encodeURIComponent(personId)}` : ""}`),
    retry: 1,
  });
}

export function useInfoTypes(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "types"],
    queryFn: () => api<{ types: InfoType[]; canManage: boolean; familyId: string | null }>("/api/v1/info/types"),
    enabled,
  });
}

export function useInfoHistory(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "history", id],
    queryFn: async () => (await api<{ entries: InfoEntry[] }>(`/api/v1/info/entries/${id}/history`)).entries,
    enabled,
  });
}

export function useSaveInfo() {
  return useInfoMutation(async ({ id, input, image }: { id: string | null; input: InfoEntryInput; image?: File | null }) => {
    const { entry } = await api<{ entry: InfoEntry }>(id ? `/api/v1/info/entries/${id}` : "/api/v1/info/entries", json(id ? "PATCH" : "POST", input));
    if (image === undefined) return { entry, imageError: null as string | null };
    try {
      const path = `/api/v1/info/entries/${entry.id}/image`;
      if (image === null) return { entry: (await api<{ entry: InfoEntry }>(path, { method: "DELETE" })).entry, imageError: null };
      const body = new FormData();
      body.set("file", image);
      return { entry: (await api<{ entry: InfoEntry }>(path, { method: "POST", body })).entry, imageError: null };
    } catch (error) {
      return { entry, imageError: error instanceof Error ? error.message : "The image could not be saved" };
    }
  });
}

export function useDeleteInfo() {
  return useInfoMutation((id: string) => api<void>(`/api/v1/info/entries/${id}`, { method: "DELETE" }));
}

/** Revealed values stay in component state and never enter the query cache. */
export function revealInfo(id: string) {
  return api<RevealedInfo>(`/api/v1/info/entries/${id}/reveal`, { method: "POST", cache: "no-store" });
}

export function useSaveInfoType(familyId: string) {
  return useInfoMutation(({ key, definition }: { key: string | null; definition: unknown }) =>
    api<{ type: InfoType }>(`/api/v1/families/${familyId}/info-types${key ? `/${key}/versions` : ""}`, json("POST", definition)),
  );
}

export function useArchiveInfoType(familyId: string) {
  return useInfoMutation(({ key, archived }: { key: string; archived: boolean }) =>
    api<{ type: InfoType }>(`/api/v1/families/${familyId}/info-types/${key}`, json("PATCH", { archived })),
  );
}

export function draftInfoType(definition: unknown, basedOn?: string) {
  return api<{ definition: InfoDefinition }>("/api/v1/info/types/draft", json("POST", { definition, basedOn }));
}

export function useSharedWithMe() {
  return useQuery({
    queryKey: [...KEY, "shared"],
    queryFn: async () => (await api<{ groups: SharedInfoGroup[] }>("/api/v1/info/shared")).groups,
    retry: 1,
    staleTime: 60_000,
  });
}

export function useInfoShares() {
  return useQuery({
    queryKey: [...KEY, "shares"],
    queryFn: () => api<{ shares: InfoShare[]; shareable: SharedInfoGroup[] }>("/api/v1/info/shares"),
  });
}

export function useCreateInfoShare() {
  return useInfoMutation((input: InfoShareInput) => api<{ share: InfoShare; path: string }>("/api/v1/info/shares", json("POST", input)));
}

export function useRevokeInfoShare() {
  return useInfoMutation((id: string) => api<void>(`/api/v1/info/shares/${id}`, { method: "DELETE" }));
}
