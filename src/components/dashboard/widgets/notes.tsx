"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { NoteMarkdown } from "@/components/note-markdown";
import { WidgetMessage, WidgetQuery } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import { useNotes } from "@/hooks/use-notes";
import { notePath, noteTitle } from "@/lib/notes";

export default function NotesWidget() {
  const query = useNotes();
  const [index, setIndex] = useState(0);

  return (
    <WidgetQuery query={query} label="Notes">
      {(rows) => {
        if (rows.length === 0) {
          return (
            <WidgetMessage>
              <p>No notes yet.</p>
              <Link href="/notes" className="text-primary underline underline-offset-4">
                Go to Notes
              </Link>
            </WidgetMessage>
          );
        }
        const current = Math.min(index, rows.length - 1);
        const note = rows[current];
        return (
          <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 pb-3">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Older note"
                disabled={current >= rows.length - 1}
                onClick={() => setIndex(Math.min(rows.length - 1, current + 1))}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <p className="min-w-0 flex-1 text-center text-xs text-muted-foreground">
                {current + 1} of {rows.length}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Newer note"
                disabled={current <= 0}
                onClick={() => setIndex(Math.max(0, current - 1))}
              >
                <ChevronRight aria-hidden />
              </Button>
            </div>
            <Link href={notePath(note.id)} className="min-h-0 flex-1 overflow-y-auto rounded-md hover:bg-muted/40">
              <span className="block truncate px-1 font-medium">{noteTitle(note)}</span>
              <span className="block px-1 text-xs text-muted-foreground">
                {Number.isNaN(new Date(note.updatedAt).getTime()) ? "" : new Date(note.updatedAt).toLocaleString()}
              </span>
              <div className="px-1 pt-1">
                {note.body.trim() ? <NoteMarkdown markdown={note.body} /> : <p className="text-sm text-muted-foreground">Empty note</p>}
              </div>
            </Link>
          </div>
        );
      }}
    </WidgetQuery>
  );
}
