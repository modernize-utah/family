"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { DraftView, EntryLink, EntrySubmission, ExportFormat, TransferStatus } from "@/lib/contacts/types";

export const transferPath = (familyId: string, path: string) => `/api/v1/families/${encodeURIComponent(familyId)}/contacts/${path}`;

export function transferPost<T>(familyId: string, path: string, body: object | FormData) {
  return api<T>(transferPath(familyId, path), { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body) });
}

export const transferDelete = (familyId: string, path: string) => api<void>(transferPath(familyId, path), { method: "DELETE" });

export const draftKey = (familyId: string, id: string) => ["contact-transfer", familyId, "draft", id];

export function useTransferStatus(familyId: string) {
  return useQuery({
    queryKey: ["contact-transfer", familyId, "status"],
    queryFn: () => api<TransferStatus>(transferPath(familyId, "status")),
  });
}

export function useImportDraft(familyId: string, id: string) {
  return useQuery({
    queryKey: draftKey(familyId, id),
    queryFn: async () => (await api<{ draft: DraftView }>(transferPath(familyId, `imports/${encodeURIComponent(id)}`))).draft,
    enabled: Boolean(id),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useEntryQueue(familyId: string) {
  return useQuery({
    queryKey: ["contact-transfer", familyId, "entry"],
    queryFn: () => api<{ links: EntryLink[]; submissions: EntrySubmission[] }>(transferPath(familyId, "entry")),
  });
}

export function useRefreshAfterImport() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["families"] }),
      client.invalidateQueries({ queryKey: ["contact-transfer"], predicate: (q) => q.queryKey[2] !== "draft" }),
    ]);
}

export function exportHref(familyId: string, query: { format?: ExportFormat; scope?: string; people?: string[]; notes?: boolean }) {
  const params = new URLSearchParams({ format: query.format ?? "vcard" });
  if (query.people?.length) params.set("people", query.people.join(","));
  else if (query.scope) params.set("scope", query.scope);
  if (query.notes) params.set("notes", "1");
  return `${transferPath(familyId, "export")}?${params}`;
}
