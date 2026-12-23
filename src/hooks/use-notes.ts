"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Note } from "@/server/notes/notes-service";

async function readNotes(): Promise<Note[]> {
  const response = await fetch("/api/bff/notes");
  if (!response.ok) {
    throw new Error("Could not load notes");
  }
  const body = (await response.json()) as { notes: Note[] };
  return body.notes;
}

export function useNotes() {
  return useQuery({ queryKey: ["notes"], queryFn: readNotes });
}

export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title: string; body: string }) => {
      const response = await fetch("/api/bff/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) {
        throw new Error("Could not create note");
      }
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}
