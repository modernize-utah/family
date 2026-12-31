"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { noteImagePath, type Note, type NoteImage } from "@/lib/notes";

const KEY = ["notes"] as const;
const BASE = "/api/v1/notes";

export function useNotes() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await api<{ notes: Note[] }>(BASE)).notes,
  });
}

export function useNote(noteId: string | null) {
  return useQuery({
    queryKey: [...KEY, noteId],
    enabled: Boolean(noteId),
    queryFn: async () => (await api<{ note: Note }>(`${BASE}/${noteId}`)).note,
  });
}

function useRefreshNotes() {
  const queryClient = useQueryClient();
  return async (noteId?: string) => {
    await queryClient.invalidateQueries({ queryKey: KEY });
    if (noteId) {
      await queryClient.invalidateQueries({ queryKey: [...KEY, noteId] });
    }
  };
}

export function useCreateNote() {
  const refresh = useRefreshNotes();
  return useMutation({
    mutationFn: (input: { title: string; body: string }) =>
      api<{ note: Note }>(BASE, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: async () => {
      await refresh();
    },
  });
}

export function useSaveNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; title: string; body: string }) =>
      api<{ note: Note }>(`${BASE}/${input.id}`, {
        method: "PUT",
        body: JSON.stringify({ title: input.title, body: input.body }),
      }),
    onSuccess: async (result) => {
      queryClient.setQueryData([...KEY, result.note.id], result.note);
      await queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

export function useDeleteNote() {
  const refresh = useRefreshNotes();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${BASE}/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await refresh();
    },
  });
}

export function useUploadNoteImage() {
  return useMutation({
    mutationFn: async (input: { noteId: string; file: File }) => {
      const body = new FormData();
      body.set("file", input.file);
      const image = (await api<{ image: NoteImage }>(`${BASE}/${input.noteId}/images`, { method: "POST", body })).image;
      return { ...image, src: noteImagePath(input.noteId, image.id) };
    },
  });
}
