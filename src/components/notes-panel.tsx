"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanelLeftIcon, Plus, Trash2 } from "lucide-react";
import { NotesEditor } from "@/components/notes-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreateNote, useDeleteNote, useNote, useNotes, useSaveNote, useUploadNoteImage } from "@/hooks/use-notes";
import { usePanelCollapsed } from "@/hooks/use-panel-collapsed";
import { notePath, notePreviewText, noteTitle, type Note } from "@/lib/notes";
import { cn } from "@/lib/utils";

function formatUpdated(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export function NotesPanel({ noteId }: { noteId?: string }) {
  const router = useRouter();
  const notes = useNotes();
  const current = useNote(noteId ?? null);
  const createNote = useCreateNote();
  const saveNote = useSaveNote();
  const deleteNote = useDeleteNote();
  const uploadImage = useUploadNoteImage();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("");
  const saveNoteRef = useRef(saveNote.mutateAsync);

  useEffect(() => {
    saveNoteRef.current = saveNote.mutateAsync;
  }, [saveNote.mutateAsync]);

  const selected = current.data;
  const list = notes.data ?? [];
  const [collapsed, setCollapsed] = usePanelCollapsed("Notes");
  const selectedId = selected?.id ?? null;
  const [draftId, setDraftId] = useState<string | null>(null);

  if (selectedId !== draftId) {
    setDraftId(selectedId);
    setTitle(selected?.title ?? "");
    setBody(selected?.body ?? "");
    setStatus("");
  }

  useEffect(() => {
    if (!selected) {
      return;
    }
    if (title === selected.title && body === selected.body) {
      return;
    }
    const timer = window.setTimeout(() => {
      setStatus("Saving…");
      void saveNoteRef
        .current({ id: selected.id, title, body })
        .then(() => setStatus("Saved"))
        .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not save"));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [body, selected, title]);

  const empty = !notes.isLoading && list.length === 0;

  async function onCreate() {
    const created = await createNote.mutateAsync({ title: "", body: "" });
    router.push(notePath(created.note.id));
  }

  async function onDelete() {
    if (!selected) {
      return;
    }
    await deleteNote.mutateAsync(selected.id);
    const next = list.find((note) => note.id !== selected.id);
    router.push(next ? notePath(next.id) : "/notes");
  }

  async function onImage(file: File) {
    if (!selected) {
      return null;
    }
    try {
      const image = await uploadImage.mutateAsync({ noteId: selected.id, file });
      return image.src;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not add that image");
      return null;
    }
  }

  const showEditor = Boolean(noteId);

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside
        className={cn(
          "flex min-h-0 w-full flex-col border-border md:border-r",
          collapsed ? "md:w-12" : "md:w-72",
          showEditor ? "hidden md:flex" : "flex",
        )}
      >
        {collapsed ? (
          <div className="flex items-center justify-center border-b px-2 py-3">
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Expand Notes panel" onClick={() => setCollapsed(false)}>
              <PanelLeftIcon aria-hidden />
            </Button>
          </div>
        ) : (
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h1 className="text-lg font-semibold">Notes</h1>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" onClick={() => void onCreate()} disabled={createNote.isPending}>
              <Plus aria-hidden />
              New
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Collapse Notes panel" onClick={() => setCollapsed(true)}>
              <PanelLeftIcon aria-hidden />
            </Button>
          </div>
        </div>
        )}
        {collapsed ? null : (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {notes.isLoading ? <p className="px-2 py-3 text-sm text-muted-foreground">Loading notes…</p> : null}
          {notes.isError ? <p className="px-2 py-3 text-sm text-destructive">Notes could not be loaded.</p> : null}
          {empty ? <p className="px-2 py-3 text-sm text-muted-foreground">No notes yet.</p> : null}
          {list.map((note) => (
            <NoteRow key={note.id} note={note} active={note.id === noteId} />
          ))}
        </div>
        )}
      </aside>
      <section className={cn("flex min-h-0 min-w-0 flex-1 flex-col", showEditor ? "flex" : "hidden md:flex")}>
        {noteId && current.isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Loading note…</p>
        ) : null}
        {noteId && current.isError ? (
          <p className="p-6 text-sm text-destructive">That note could not be loaded.</p>
        ) : null}
        {!noteId ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">Pick a note, or start a new one.</p>
            <Button type="button" onClick={() => void onCreate()} disabled={createNote.isPending}>
              <Plus aria-hidden />
              New note
            </Button>
          </div>
        ) : null}
        {selected && draftId === selected.id ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
            <div className="flex items-center gap-2 md:hidden">
              <Button type="button" variant="ghost" size="sm" asChild>
                <Link href="/notes">All notes</Link>
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Untitled"
                className="min-w-0 flex-1"
              />
              <Button type="button" variant="destructive" size="sm" onClick={() => void onDelete()} disabled={deleteNote.isPending}>
                <Trash2 aria-hidden />
                Delete
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{status || formatUpdated(selected.updatedAt)}</p>
            <NotesEditor key={selected.id} id="note-body" value={body} onChange={setBody} onImage={onImage} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function NoteRow({ note, active }: { note: Note; active: boolean }) {
  const preview = useMemo(() => notePreviewText(note.body), [note.body]);
  return (
    <Link
      href={notePath(note.id)}
      aria-current={active ? "page" : undefined}
      className={cn("mb-1 block rounded-lg px-3 py-2 hover:bg-muted", active ? "bg-muted" : "")}
    >
      <span className="block truncate font-medium">{noteTitle(note)}</span>
      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{preview || "Empty note"}</span>
    </Link>
  );
}
