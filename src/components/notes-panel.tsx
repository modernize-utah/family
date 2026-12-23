"use client";

import { FormEvent, useState } from "react";
import { HiOutlinePlus } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCreateNote, useNotes } from "@/hooks/use-notes";

export function NotesPanel() {
  const notes = useNotes();
  const createNote = useCreateNote();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await createNote.mutateAsync({ title, body });
    setTitle("");
    setBody("");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>New note</CardTitle>
          <CardDescription>Saved to the signed-in tenant.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="title">Title</Label>
              <Input id="title" value={title} onChange={(event) => setTitle(event.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="body">Body</Label>
              <Textarea id="body" value={body} onChange={(event) => setBody(event.target.value)} />
            </div>
            <Button type="submit" disabled={createNote.isPending}>
              <HiOutlinePlus aria-hidden />
              Add note
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
          <CardDescription>The API and MCP tools read this same list.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {notes.isLoading ? <p className="text-sm text-muted-foreground">Loading notes…</p> : null}
          {notes.isError ? <p className="text-sm text-destructive">Notes could not be loaded.</p> : null}
          {notes.data?.length === 0 ? (
            <p className="text-sm text-muted-foreground">No notes yet.</p>
          ) : null}
          {notes.data?.map((note) => (
            <article key={note.id} className="rounded-lg border border-border p-3">
              <h2 className="font-medium">{note.title}</h2>
              {note.body ? <p className="mt-1 text-sm text-muted-foreground">{note.body}</p> : null}
            </article>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
