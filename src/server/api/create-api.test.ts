import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import { createNotesService, type NotesRepository, type Note } from "@/server/notes/notes-service";

function appFor(store: Map<string, Note[]>) {
  const repository: NotesRepository = {
    async list(tenantId) {
      return store.get(tenantId) ?? [];
    },
    async create(tenantId, input) {
      const note: Note = {
        id: `note_${(store.get(tenantId) ?? []).length + 1}`,
        tenantId,
        title: input.title,
        body: input.body,
        createdAt: "2026-11-24T00:00:00.000Z",
      };
      store.set(tenantId, [...(store.get(tenantId) ?? []), note]);
      return note;
    },
  };
  const actors = new Map<string, Actor>([
    ["wak_acme", { tenantId: "tenant_acme", userId: null, method: "api-key" }],
    ["aaa.bbb.ccc", { tenantId: "tenant_beta", userId: "user_2", method: "jwt" }],
  ]);
  return createApi({
    notes: createNotesService(repository),
    authenticate: async (request) => {
      const key = request.headers.get("x-api-key");
      const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
      return actors.get(key ?? "") ?? actors.get(bearer ?? "") ?? null;
    },
  });
}

describe("external notes API", () => {
  it("rejects a request without a credential", async () => {
    const response = await appFor(new Map()).request("http://localhost/api/v1/notes");
    expect(response.status).toBe(401);
  });

  it("keeps notes inside the credential tenant", async () => {
    const store = new Map<string, Note[]>();
    const app = appFor(store);
    const created = await app.request("http://localhost/api/v1/notes", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "wak_acme" },
      body: JSON.stringify({ title: "Acme note", body: "private" }),
    });
    expect(created.status).toBe(201);

    const other = await app.request("http://localhost/api/v1/notes", {
      headers: { authorization: "Bearer aaa.bbb.ccc" },
    });
    await expect(other.json()).resolves.toEqual({ notes: [] });

    const own = await app.request("http://localhost/api/v1/notes", {
      headers: { "x-api-key": "wak_acme" },
    });
    const body = (await own.json()) as { notes: Note[] };
    expect(body.notes).toHaveLength(1);
    expect(body.notes[0]?.tenantId).toBe("tenant_acme");
  });
});
