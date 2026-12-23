import type { Actor } from "@/server/auth/actor";
import { createNotesService, type Note, type NotesRepository } from "@/server/notes/notes-service";
import { TenantScopeError } from "@/server/tenancy/errors";

const actorA: Actor = { tenantId: "tenant_acme", userId: "user_1", method: "session" };
const actorB: Actor = { tenantId: "tenant_beta", userId: "user_2", method: "api-key" };

function memoryRepository(): NotesRepository & { rows: Note[] } {
  const rows: Note[] = [];
  return {
    rows,
    async list(tenantId) {
      return rows.filter((note) => note.tenantId === tenantId);
    },
    async create(tenantId, input) {
      const note: Note = {
        id: `note_${rows.length + 1}`,
        tenantId,
        title: input.title,
        body: input.body,
        createdAt: "2026-11-24T00:00:00.000Z",
      };
      rows.push(note);
      return note;
    },
  };
}

describe("notes service", () => {
  it("returns only the actor tenant even if the repository leaks rows", async () => {
    const repository = memoryRepository();
    repository.rows.push({
      id: "note_other",
      tenantId: "tenant_beta",
      title: "Secret",
      body: "nope",
      createdAt: "2026-11-24T00:00:00.000Z",
    });
    const notes = createNotesService({
      ...repository,
      async list() {
        return repository.rows;
      },
    });

    await expect(notes.list(actorA)).rejects.toBeInstanceOf(TenantScopeError);
    await expect(notes.list(actorB)).resolves.toHaveLength(1);
  });

  it("writes the note into the actor tenant", async () => {
    const repository = memoryRepository();
    const notes = createNotesService(repository);
    await notes.create(actorA, { title: "  Hello  ", body: "World" });
    expect(repository.rows).toEqual([
      expect.objectContaining({ tenantId: "tenant_acme", title: "Hello", body: "World" }),
    ]);
  });
});
