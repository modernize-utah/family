export const NOTE_TITLE_MAX = 160;
export const NOTE_BODY_MAX = 50_000;
export const NOTE_IMAGES_PER_NOTE = 20;
export const NOTE_IMAGES_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

export type Note = {
  id: string;
  personId: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};

export type NoteImage = {
  id: string;
  noteId: string;
  filename: string;
  mediaType: string;
  size: number;
  width: number | null;
  height: number | null;
};

export function noteTitle(note: Pick<Note, "title">) {
  return note.title.trim() || "Untitled";
}

export function notePath(noteId: string) {
  return `/notes/${noteId}`;
}

export function noteImagePath(noteId: string, imageId: string) {
  return `/api/v1/notes/${noteId}/images/${imageId}`;
}

const NOTE_IMAGE_SRC = /^\/api\/v1\/notes\/([^/?#]+)\/images\/([^/?#]+)$/;

export function parseNoteImageSrc(src: string): { noteId: string; imageId: string } | null {
  const match = NOTE_IMAGE_SRC.exec(src);
  return match ? { noteId: match[1], imageId: match[2] } : null;
}

/** Drops image markdown that does not belong to this note. */
export function sanitizeNoteMarkdown(noteId: string | null, body: string) {
  return body.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_whole, alt: string, src: string) => {
    const parsed = parseNoteImageSrc(src);
    if (!noteId || !parsed || parsed.noteId !== noteId) {
      return alt;
    }
    return `![${alt}](${noteImagePath(parsed.noteId, parsed.imageId)})`;
  });
}

export function notePreviewText(body: string) {
  return body
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_`~-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
