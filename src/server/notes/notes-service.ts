import type { Actor } from "@/server/auth/actor";
import { TenantScopeError, ValidationError } from "@/server/tenancy/errors";
import { assertTenantId } from "@/server/tenancy/tenant-id";

export type Note = {
  id: string;
  tenantId: string;
  title: string;
  body: string;
  createdAt: string;
};

export type NoteInput = {
  title: string;
  body: string;
};

export type NotesRepository = {
  list(tenantId: string): Promise<Note[]>;
  create(tenantId: string, input: NoteInput): Promise<Note>;
};

function assertOwned(note: Note, tenantId: string): Note {
  if (note.tenantId !== tenantId) {
    throw new TenantScopeError("Note tenant does not match the active tenant");
  }
  return note;
}

export function normalizeNoteInput(input: NoteInput): NoteInput {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title || title.length > 160) {
    throw new ValidationError("Title is required and must be 160 characters or fewer");
  }
  if (body.length > 8000) {
    throw new ValidationError("Body must be 8000 characters or fewer");
  }
  return { title, body };
}

export function createNotesService(repository: NotesRepository) {
  return {
    async list(actor: Actor): Promise<Note[]> {
      assertTenantId(actor.tenantId);
      const notes = await repository.list(actor.tenantId);
      return notes.map((note) => assertOwned(note, actor.tenantId));
    },
    async create(actor: Actor, input: NoteInput): Promise<Note> {
      assertTenantId(actor.tenantId);
      const note = await repository.create(actor.tenantId, normalizeNoteInput(input));
      return assertOwned(note, actor.tenantId);
    },
  };
}

export type NotesService = ReturnType<typeof createNotesService>;
