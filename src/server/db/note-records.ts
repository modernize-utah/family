import type { Note, NoteImage } from "@/lib/notes";
import { asIso, asString } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";

type Row = Record<string, unknown>;

export type StoredNoteImage = NoteImage & { personId: string; data: Buffer };

const IMAGE_META = {
  id: true,
  noteId: true,
  filename: true,
  mediaType: true,
  size: true,
  width: true,
  height: true,
} as const;

function asInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asBytes(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) {
    return value;
  }
  if (value instanceof Uint8Array) {
    return Buffer.from(value);
  }
  return Buffer.alloc(0);
}

function mapNote(row: Row): Note {
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    title: asString(row.title),
    body: asString(row.body),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function mapImage(row: Row): NoteImage {
  return {
    id: asString(row.id),
    noteId: asString(row.noteId),
    filename: asString(row.filename),
    mediaType: asString(row.mediaType),
    size: asInt(row.size) ?? 0,
    width: asInt(row.width),
    height: asInt(row.height),
  };
}

export async function listNotes(userId: string, personId: string): Promise<Note[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.note.findMany({
      where: { personId },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map(mapNote);
  });
}

export async function findNote(userId: string, personId: string, noteId: string): Promise<Note | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.note.findFirst({ where: { id: noteId, personId } });
    return row ? mapNote(row) : null;
  });
}

export async function createNote(
  userId: string,
  personId: string,
  input: { title: string; body: string },
): Promise<Note> {
  return withScope({ type: "user", userId }, async (db) => {
    const id = createId("note");
    await db.note.create({
      data: { id, personId, title: input.title, body: input.body },
    });
    const row = await db.note.findFirst({ where: { id } });
    return mapNote(row as Row);
  });
}

export async function updateNote(
  userId: string,
  personId: string,
  noteId: string,
  input: { title: string; body: string },
): Promise<Note | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.note.findFirst({ where: { id: noteId, personId } });
    if (!current) {
      return null;
    }
    await db.note.updateMany({
      where: { id: noteId, personId },
      data: { title: input.title, body: input.body },
    });
    const row = await db.note.findFirst({ where: { id: noteId, personId } });
    return row ? mapNote(row) : null;
  });
}

export async function deleteNote(userId: string, personId: string, noteId: string): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.note.findFirst({ where: { id: noteId, personId }, select: { id: true } });
    if (!current) {
      return false;
    }
    await db.note.deleteMany({ where: { id: noteId, personId } });
    return true;
  });
}

export async function listNoteImageUsage(
  userId: string,
  noteId: string,
): Promise<{ count: number; bytes: number }> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.noteImage.findMany({
      where: { noteId },
      select: { size: true },
    });
    return {
      count: rows.length,
      bytes: rows.reduce((sum, row) => sum + (asInt(row.size) ?? 0), 0),
    };
  });
}

export async function createNoteImage(
  userId: string,
  personId: string,
  noteId: string,
  file: { filename: string; mediaType: string; size: number; width: number | null; height: number | null; data: Buffer },
): Promise<NoteImage> {
  return withScope({ type: "user", userId }, async (db) => {
    const id = createId("noteimg");
    await db.noteImage.create({
      data: { id, noteId, personId, ...file },
    });
    const row = await db.noteImage.findFirst({ where: { id }, select: IMAGE_META });
    return mapImage(row as Row);
  });
}

export async function findNoteImage(
  userId: string,
  personId: string,
  noteId: string,
  imageId: string,
): Promise<StoredNoteImage | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.noteImage.findFirst({ where: { id: imageId, noteId, personId } });
    if (!row) {
      return null;
    }
    return {
      ...mapImage(row),
      personId: asString(row.personId),
      data: asBytes(row.data),
    };
  });
}

export async function deleteNoteImage(
  userId: string,
  personId: string,
  noteId: string,
  imageId: string,
): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await db.noteImage.findFirst({
      where: { id: imageId, noteId, personId },
      select: { id: true },
    });
    if (!current) {
      return false;
    }
    await db.noteImage.deleteMany({ where: { id: imageId, noteId, personId } });
    return true;
  });
}
