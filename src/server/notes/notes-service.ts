import { metric } from "@vercel/functions";
import {
  NOTE_BODY_MAX,
  NOTE_IMAGES_MAX_TOTAL_BYTES,
  NOTE_IMAGES_PER_NOTE,
  NOTE_TITLE_MAX,
  sanitizeNoteMarkdown,
  type Note,
  type NoteImage,
} from "@/lib/notes";
import type { Actor } from "@/server/auth/actor";
import { attachmentKind } from "@/lib/agent-attachments";
import { messageAttachmentResponse, processMessageAttachment } from "@/server/chat/attachment-processing";
import {
  createNote,
  createNoteImage,
  deleteNote,
  deleteNoteImage,
  findNote,
  findNoteImage,
  listNoteImageUsage,
  listNotes,
  updateNote,
  type StoredNoteImage,
} from "@/server/db/note-records";
import { loadViewerPersonId } from "@/server/privacy/graph";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type { Note, NoteImage };

export type NoteInput = {
  title: string;
  body: string;
};

export type NotesRepository = {
  list(personId: string): Promise<Note[]>;
  get(personId: string, noteId: string): Promise<Note | null>;
  create(personId: string, input: NoteInput): Promise<Note>;
  update(personId: string, noteId: string, input: NoteInput): Promise<Note | null>;
  remove(personId: string, noteId: string): Promise<boolean>;
  imageUsage(personId: string, noteId: string): Promise<{ count: number; bytes: number }>;
  addImage(
    personId: string,
    noteId: string,
    file: { filename: string; mediaType: string; size: number; width: number | null; height: number | null; data: Buffer },
  ): Promise<NoteImage>;
  getImage(personId: string, noteId: string, imageId: string): Promise<StoredNoteImage | null>;
  removeImage(personId: string, noteId: string, imageId: string): Promise<boolean>;
};

export type NotesDeps = {
  findPersonId: (userId: string) => Promise<string | null>;
};

const NOT_FOUND = "Note not found";
const IMAGE_NOT_FOUND = "Image not found";

function record(name: string, outcome: "success" | "error", startedAt: number) {
  metric(name, 1, { outcome });
  metric(`${name}.duration_ms`, Date.now() - startedAt);
}

export function normalizeNoteInput(input: NoteInput, noteId: string | null = null): NoteInput {
  const title = input.title.trim();
  const body = sanitizeNoteMarkdown(noteId, input.body).trim();
  if (title.length > NOTE_TITLE_MAX) {
    throw new ValidationError(`Title must be ${NOTE_TITLE_MAX} characters or fewer`);
  }
  if (body.length > NOTE_BODY_MAX) {
    throw new ValidationError(`Note must be ${NOTE_BODY_MAX} characters or fewer`);
  }
  return { title, body };
}

function recordsRepository(userId: string): NotesRepository {
  return {
    list: (personId) => listNotes(userId, personId),
    get: (personId, noteId) => findNote(userId, personId, noteId),
    create: (personId, input) => createNote(userId, personId, input),
    update: (personId, noteId, input) => updateNote(userId, personId, noteId, input),
    remove: (personId, noteId) => deleteNote(userId, personId, noteId),
    imageUsage: (_personId, noteId) => listNoteImageUsage(userId, noteId),
    addImage: (personId, noteId, file) => createNoteImage(userId, personId, noteId, file),
    getImage: (personId, noteId, imageId) => findNoteImage(userId, personId, noteId, imageId),
    removeImage: (personId, noteId, imageId) => deleteNoteImage(userId, personId, noteId, imageId),
  };
}

export function createNotesService(
  repository?: NotesRepository | ((userId: string) => NotesRepository),
  deps: NotesDeps = { findPersonId: loadViewerPersonId },
) {
  async function requireOwner(actor: Actor) {
    if (!actor.userId) {
      throw new ForbiddenError("A signed-in user is required");
    }
    const personId = await deps.findPersonId(actor.userId);
    if (!personId) {
      throw new NotFoundError("Person not found");
    }
    const store = typeof repository === "function" ? repository(actor.userId) : (repository ?? recordsRepository(actor.userId));
    return { userId: actor.userId, personId, store };
  }

  async function requireNote(actor: Actor, noteId: string) {
    const owner = await requireOwner(actor);
    const note = await owner.store.get(owner.personId, noteId);
    if (!note) {
      throw new NotFoundError(NOT_FOUND);
    }
    return { ...owner, note };
  }

  return {
    async list(actor: Actor): Promise<Note[]> {
      const { personId, store } = await requireOwner(actor);
      return store.list(personId);
    },

    async get(actor: Actor, noteId: string): Promise<Note> {
      const { note } = await requireNote(actor, noteId);
      return note;
    },

    async create(actor: Actor, input: NoteInput): Promise<Note> {
      const startedAt = Date.now();
      try {
        const { personId, store } = await requireOwner(actor);
        const note = await store.create(personId, normalizeNoteInput(input));
        record("notes.created", "success", startedAt);
        return note;
      } catch (error) {
        record("notes.created", "error", startedAt);
        throw error;
      }
    },

    async update(actor: Actor, noteId: string, input: NoteInput): Promise<Note> {
      const startedAt = Date.now();
      try {
        const { personId, store } = await requireNote(actor, noteId);
        const note = await store.update(personId, noteId, normalizeNoteInput(input, noteId));
        if (!note) {
          throw new NotFoundError(NOT_FOUND);
        }
        record("notes.updated", "success", startedAt);
        return note;
      } catch (error) {
        record("notes.updated", "error", startedAt);
        throw error;
      }
    },

    async remove(actor: Actor, noteId: string): Promise<void> {
      const startedAt = Date.now();
      try {
        const { personId, store } = await requireNote(actor, noteId);
        if (!(await store.remove(personId, noteId))) {
          throw new NotFoundError(NOT_FOUND);
        }
        record("notes.deleted", "success", startedAt);
      } catch (error) {
        record("notes.deleted", "error", startedAt);
        throw error;
      }
    },

    async addImage(actor: Actor, noteId: string, file: File): Promise<NoteImage> {
      const startedAt = Date.now();
      try {
        const { personId, store } = await requireNote(actor, noteId);
        const usage = await store.imageUsage(personId, noteId);
        if (usage.count >= NOTE_IMAGES_PER_NOTE) {
          throw new ValidationError(`A note can have at most ${NOTE_IMAGES_PER_NOTE} images`);
        }
        const processed = await processMessageAttachment(file.name, Buffer.from(await file.arrayBuffer()));
        if (attachmentKind(processed.mediaType) !== "image") {
          throw new ValidationError("Notes can include images only.");
        }
        if (usage.bytes + processed.size > NOTE_IMAGES_MAX_TOTAL_BYTES) {
          throw new ValidationError("Images on one note can total up to 20 MB.");
        }
        const saved = await store.addImage(personId, noteId, processed);
        record("notes.image_uploaded", "success", startedAt);
        return saved;
      } catch (error) {
        record("notes.image_uploaded", "error", startedAt);
        throw error;
      }
    },

    async readImage(actor: Actor, noteId: string, imageId: string) {
      const { personId, store } = await requireNote(actor, noteId);
      const file = await store.getImage(personId, noteId, imageId);
      if (!file) {
        throw new NotFoundError(IMAGE_NOT_FOUND);
      }
      return messageAttachmentResponse(file);
    },

    async removeImage(actor: Actor, noteId: string, imageId: string): Promise<void> {
      const { personId, store } = await requireNote(actor, noteId);
      if (!(await store.removeImage(personId, noteId, imageId))) {
        throw new NotFoundError(IMAGE_NOT_FOUND);
      }
    },
  };
}

export type NotesService = ReturnType<typeof createNotesService>;
