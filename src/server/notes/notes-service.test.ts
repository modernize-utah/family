import type { Actor } from "@/server/auth/actor";
import { createNotesService, type Note, type NotesRepository } from "@/server/notes/notes-service";
import { ForbiddenError, NotFoundError } from "@/server/tenancy/errors";

const actorA: Actor = { tenantId: "tenant_acme", userId: "user_1", method: "session" };
const actorB: Actor = { tenantId: "tenant_beta", userId: "user_2", method: "api-key" };

function memoryRepository(): NotesRepository & { rows: Note[] } {
  const rows: Note[] = [];
  return {
    rows,
    async list(personId) {
      return rows.filter((note) => note.personId === personId);
    },
    async get(personId, noteId) {
      return rows.find((note) => note.personId === personId && note.id === noteId) ?? null;
    },
    async create(personId, input) {
      const note: Note = {
        id: `note_${rows.length + 1}`,
        personId,
        title: input.title,
        body: input.body,
        createdAt: "2026-11-24T00:00:00.000Z",
        updatedAt: "2026-11-24T00:00:00.000Z",
      };
      rows.push(note);
      return note;
    },
    async update(personId, noteId, input) {
      const note = rows.find((row) => row.personId === personId && row.id === noteId);
      if (!note) {
        return null;
      }
      note.title = input.title;
      note.body = input.body;
      return note;
    },
    async remove(personId, noteId) {
      const index = rows.findIndex((row) => row.personId === personId && row.id === noteId);
      if (index < 0) {
        return false;
      }
      rows.splice(index, 1);
      return true;
    },
    async imageUsage() {
      return { count: 0, bytes: 0 };
    },
    async addImage() {
      throw new Error("unused");
    },
    async getImage() {
      return null;
    },
    async removeImage() {
      return false;
    },
  };
}

const people = {
  findPersonId: async (userId: string) => (userId === "user_1" ? "person_1" : userId === "user_2" ? "person_2" : null),
};

describe("notes service", () => {
  it("returns only the actor person even if the repository leaks rows", async () => {
    const repository = memoryRepository();
    repository.rows.push({
      id: "note_other",
      personId: "person_2",
      title: "Secret",
      body: "nope",
      createdAt: "2026-11-24T00:00:00.000Z",
      updatedAt: "2026-11-24T00:00:00.000Z",
    });
    const notes = createNotesService(repository, people);
    await expect(notes.list(actorA)).resolves.toEqual([]);
    await expect(notes.list(actorB)).resolves.toHaveLength(1);
  });

  it("writes the note onto the actor person", async () => {
    const repository = memoryRepository();
    const notes = createNotesService(repository, people);
    await notes.create(actorA, { title: "  Hello  ", body: "World" });
    expect(repository.rows).toEqual([
      expect.objectContaining({ personId: "person_1", title: "Hello", body: "World" }),
    ]);
  });

  it("requires a signed-in user", async () => {
    const notes = createNotesService(memoryRepository(), people);
    await expect(notes.list({ tenantId: "tenant_acme", userId: null, method: "api-key" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("hides another person's note", async () => {
    const repository = memoryRepository();
    const notes = createNotesService(repository, people);
    const created = await notes.create(actorA, { title: "Mine", body: "Private" });
    await expect(notes.get(actorB, created.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("updates and deletes the owner's note", async () => {
    const repository = memoryRepository();
    const notes = createNotesService(repository, people);
    const created = await notes.create(actorA, { title: "Draft", body: "One" });
    await expect(notes.update(actorA, created.id, { title: "Done", body: "Two" })).resolves.toEqual(
      expect.objectContaining({ title: "Done", body: "Two" }),
    );
    await notes.remove(actorA, created.id);
    await expect(notes.get(actorA, created.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
