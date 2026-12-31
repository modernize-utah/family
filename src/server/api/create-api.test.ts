import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import { createNotesService, type NotesRepository, type Note } from "@/server/notes/notes-service";

const notesPeople = {
  findPersonId: async (userId: string) => (userId === "user_1" ? "person_1" : userId === "user_2" ? "person_2" : null),
};

function unusedNotesRepository(): NotesRepository {
  return {
    async list() {
      return [];
    },
    async get() {
      return null;
    },
    async create() {
      throw new Error("unused");
    },
    async update() {
      return null;
    },
    async remove() {
      return false;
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

function unusedNotes() {
  return createNotesService(unusedNotesRepository(), notesPeople);
}

function memoryNotesRepository(): NotesRepository & { rows: Note[] } {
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

function appFor(repository: NotesRepository) {
  const actors = new Map<string, Actor>([
    ["wak_acme", { tenantId: "tenant_acme", userId: "user_1", method: "api-key" }],
    ["wak_unbound", { tenantId: "tenant_acme", userId: null, method: "api-key" }],
    ["aaa.bbb.ccc", { tenantId: "tenant_beta", userId: "user_2", method: "jwt" }],
  ]);
  return createApi({
    notes: createNotesService(repository, notesPeople),
    authenticate: async (request) => {
      const key = request.headers.get("x-api-key");
      const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
      return actors.get(key ?? "") ?? actors.get(bearer ?? "") ?? null;
    },
  });
}

describe("external notes API", () => {
  it("rejects a request without a credential", async () => {
    const response = await appFor(memoryNotesRepository()).request("http://localhost/api/v1/notes");
    expect(response.status).toBe(401);
  });

  it("requires a signed-in user", async () => {
    const response = await appFor(memoryNotesRepository()).request("http://localhost/api/v1/notes", {
      headers: { "x-api-key": "wak_unbound" },
    });
    expect(response.status).toBe(403);
  });

  it("keeps notes with the credential person", async () => {
    const app = appFor(memoryNotesRepository());
    const created = await app.request("http://localhost/api/v1/notes", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "wak_acme" },
      body: JSON.stringify({ title: "Acme note", body: "private" }),
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { note: Note };

    const other = await app.request("http://localhost/api/v1/notes", {
      headers: { authorization: "Bearer aaa.bbb.ccc" },
    });
    await expect(other.json()).resolves.toEqual({ notes: [] });

    const hidden = await app.request(`http://localhost/api/v1/notes/${createdBody.note.id}`, {
      headers: { authorization: "Bearer aaa.bbb.ccc" },
    });
    expect(hidden.status).toBe(404);

    const own = await app.request("http://localhost/api/v1/notes", {
      headers: { "x-api-key": "wak_acme" },
    });
    const body = (await own.json()) as { notes: Note[] };
    expect(body.notes).toHaveLength(1);
    expect(body.notes[0]?.personId).toBe("person_1");

    const updated = await app.request(`http://localhost/api/v1/notes/${createdBody.note.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json", "x-api-key": "wak_acme" },
      body: JSON.stringify({ title: "Updated", body: "still private" }),
    });
    expect(updated.status).toBe(200);

    const removed = await app.request(`http://localhost/api/v1/notes/${createdBody.note.id}`, {
      method: "DELETE",
      headers: { "x-api-key": "wak_acme" },
    });
    expect(removed.status).toBe(204);
  });

  it("lets a session actor read the same notes route", async () => {
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_acme", userId: "user_1", method: "session" }),
    });
    const response = await app.request("http://localhost/api/v1/notes");
    expect(response.status).toBe(200);
  });
});

describe("family API", () => {
  const family = {
    id: "family_1",
    name: "Lovelace",
    slug: "lovelace",
    description: "",
    createdByUserId: "user_1",
    default: true,
    createdAt: "2026-12-23T00:00:00.000Z",
    updatedAt: "2026-12-23T00:00:00.000Z",
  };

  function familyApp(method: Actor["method"]) {
    return createApi({
      notes: unusedNotes(),
      authenticate: async (request) => {
        if (method === "session" && request.headers.get("cookie")?.includes("authjs.session-token")) {
          return { tenantId: "tenant_1", userId: "user_1", method: "session" };
        }
        if (method === "jwt" && request.headers.get("authorization") === "Bearer jwt-token") {
          return { tenantId: "tenant_1", userId: "user_1", method: "jwt" };
        }
        if (method === "api-key" && request.headers.get("x-api-key") === "wak_user") {
          return { tenantId: "tenant_1", userId: "user_1", method: "api-key" };
        }
        return null;
      },
      families: {
        async list() {
          return [family];
        },
        async update() {
          const { ForbiddenError } = await import("@/server/tenancy/errors");
          throw new ForbiddenError("You cannot change this family");
        },
        async addMember() {
          const { ConflictError } = await import("@/server/tenancy/errors");
          throw new ConflictError("That person is already in this family");
        },
      } as never,
    });
  }

  it("rejects family reads without a credential", async () => {
    const response = await familyApp("session").request("http://localhost/api/v1/families");
    expect(response.status).toBe(401);
  });

  it.each([
    ["session", { cookie: "authjs.session-token=abc", origin: "http://localhost" }],
    ["jwt", { authorization: "Bearer jwt-token" }],
    ["api-key", { "x-api-key": "wak_user" }],
  ] as const)("lets a %s caller list families", async (method, headers) => {
    const response = await familyApp(method).request("http://localhost/api/v1/families", { headers });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ families: [family] });
  });

  it("returns 403 when a viewer writes", async () => {
    const response = await familyApp("jwt").request("http://localhost/api/v1/families/family_1", {
      method: "PATCH",
      headers: { authorization: "Bearer jwt-token", "content-type": "application/json" },
      body: JSON.stringify({ name: "New" }),
    });
    expect(response.status).toBe(403);
  });

  it("returns 409 when the person is already a member", async () => {
    const response = await familyApp("api-key").request("http://localhost/api/v1/families/family_1/members", {
      method: "POST",
      headers: { "x-api-key": "wak_user", "content-type": "application/json" },
      body: JSON.stringify({ givenName: "Ada", kinship: "mother" }),
    });
    expect(response.status).toBe(409);
  });

  it("starts an adult child's own family", async () => {
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      families: {
        async startOwnFamily(_actor: Actor, input: { name: string }) {
          return { ...family, id: "family_own", name: input.name, slug: "own" };
        },
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/families/start-own", {
      method: "POST",
      headers: { origin: "http://localhost", "content-type": "application/json" },
      body: JSON.stringify({ name: "Own" }),
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ family: { id: "family_own", name: "Own" } });
  });

  it("invites a family connection", async () => {
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      families: {
        async inviteConnection() {
          return {
            id: "fcon_1",
            familyId: "family_1",
            otherFamilyId: "family_2",
            otherFamilyName: "Byron",
            otherFamilySlug: "byron",
            relationship: "parents",
            status: "pending",
            incoming: false,
          };
        },
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/families/family_1/connections", {
      method: "POST",
      headers: { origin: "http://localhost", "content-type": "application/json" },
      body: JSON.stringify({ familySlug: "byron", relationship: "parents" }),
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ connection: { id: "fcon_1", status: "pending" } });
  });
});

describe("responsibility reminder API", () => {
  it("lists due responsibility reminders for a signed-in member", async () => {
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      turns: {
        async listReminders() {
          return [];
        },
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/responsibilities/reminders", {
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ responsibilities: [] });
  });

  it("lists ready-for-check alerts for parents", async () => {
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      turns: {
        async listReadyAlerts() {
          return [];
        },
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/responsibilities/ready-alerts", {
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ alerts: [] });
  });
});

describe("turn API", () => {
  function turnApp() {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      turns: {
        async list(_actor: unknown, _familyId: string, kind?: string) {
          return kind === "responsibility" ? [{ id: "turn_chores", kind: "responsibility" }] : [];
        },
        async create() {
          const { ForbiddenError } = await import("@/server/tenancy/errors");
          throw new ForbiddenError("Only a family editor can change turns");
        },
      } as never,
    });
  }

  it("lists turns for a signed-in member", async () => {
    const response = await turnApp().request("http://localhost/api/v1/families/family_1/turns", {
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ turns: [] });
  });

  it("lists responsibilities when kind is responsibility", async () => {
    const response = await turnApp().request("http://localhost/api/v1/families/family_1/turns?kind=responsibility", {
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      turns: [{ id: "turn_chores", kind: "responsibility" }],
    });
  });

  it("goes to a selected person on a simple turn", async () => {
    const goto = jest.fn(async () => ({ id: "turn_1", slug: "family-prayer" }));
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      turns: {
        goto,
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/families/family_1/turns/family-prayer/goto", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ personId: "person_ben" }),
    });
    expect(response.status).toBe(200);
    expect(goto).toHaveBeenCalledWith(
      { tenantId: "tenant_1", userId: "user_1", method: "session" },
      "family_1",
      "family-prayer",
      "person_ben",
    );
  });

  it("returns 403 when a viewer creates a turn", async () => {
    const response = await turnApp().request("http://localhost/api/v1/families/family_1/turns", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ title: "Family prayer", participantPersonIds: ["person_ada"] }),
    });
    expect(response.status).toBe(403);
  });
});

describe("custom field API", () => {
  function fieldsApp() {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      fields: {
        async createOwnField() {
          const { ValidationError } = await import("@/server/tenancy/errors");
          throw new ValidationError("Secret fields cannot be public");
        },
        async unlock() {
          return "grant";
        },
      } as never,
    });
  }

  it("rejects a public secret field", async () => {
    const response = await fieldsApp().request("http://localhost/api/v1/profile/fields", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ label: "SSN", value: "000", visibility: "public", secret: true }),
    });
    expect(response.status).toBe(400);
  });

  it("sets an unlock cookie after a successful unlock", async () => {
    const response = await fieldsApp().request("http://localhost/api/v1/secrets/unlock", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ pin: "123456" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("family.secrets_unlock=");
  });
});

describe("proxy API", () => {
  const child = {
    id: "person_child",
    userId: "user_child",
    email: null,
    username: "byron",
    slug: "byron",
    altEmail: "",
    givenName: "Byron",
    middleName: "",
    familyName: "Lovelace",
    displayName: "Byron",
    birthDate: null,
    sex: null,
    phone: "",
    living: true,
  };

  function proxyApp(method: "session" | "jwt") {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({
        tenantId: "tenant_1",
        userId: "user_1",
        method,
        signedInUserId: "user_1",
      }),
      proxy: {
        async state() {
          return { active: false, actingPerson: null, targets: [] };
        },
        async resolve(_actor, personId) {
          if (personId !== child.id) {
            const { ForbiddenError } = await import("@/server/tenancy/errors");
            throw new ForbiddenError("You can only switch to a member of a family you belong to");
          }
          return child;
        },
        async start(_actor, personId, credentials) {
          if (personId !== child.id) {
            const { ForbiddenError } = await import("@/server/tenancy/errors");
            throw new ForbiddenError("You can only switch to a member of a family you belong to");
          }
          if (!credentials.pincode) {
            const { ValidationError } = await import("@/server/tenancy/errors");
            throw new ValidationError("Enter that member's pincode");
          }
          return child;
        },
      },
    });
  }

  it("lets a session parent start acting as a child", async () => {
    const response = await proxyApp("session").request("http://localhost/api/v1/proxy", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ personId: child.id, pincode: "482917" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("family.acting_person=person_child");
  });

  it("requires the target member pincode", async () => {
    const response = await proxyApp("session").request("http://localhost/api/v1/proxy", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ personId: child.id }),
    });
    expect(response.status).toBe(400);
  });

  it("rejects proxy changes from a JWT caller", async () => {
    const response = await proxyApp("jwt").request("http://localhost/api/v1/proxy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ personId: child.id, pincode: "482917" }),
    });
    expect(response.status).toBe(403);
  });
});

describe("calendar API", () => {
  function calendarApp(method: Actor["method"]) {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_acme", userId: "user_1", method }),
      calendar: {
        configured: () => true,
        startConnect: async (actor: Actor) => {
          if (actor.method !== "session") {
            throw new Error("A browser session is required");
          }
          return { url: "https://accounts.google.com/o/oauth2/v2/auth", cookie: "family.gcal_oauth=abc" };
        },
        finishConnect: async () => {
          throw new Error("unused");
        },
        status: async () => ({
          configured: true,
          connected: false,
          status: null,
          googleEmail: null,
          calendars: [],
          familyCalendar: null,
          isOwner: true,
          canConnect: method === "session",
        }),
        disconnect: async () => ({ disconnected: true }),
        selectPersonalCalendars: async () => {
          throw new Error("unused");
        },
        setFamilyCalendar: async () => {
          throw new Error("unused");
        },
        listEvents: async () => [
          {
            id: "evt_1",
            familyId: "family_1",
            sourceId: "src_1",
            title: "Dinner",
            description: "",
            location: "",
            startsAt: "2026-12-28T18:00:00.000Z",
            endsAt: "2026-12-28T19:00:00.000Z",
            allDay: false,
            timeZone: "UTC",
            visibility: "default",
            status: "confirmed",
            destination: "family",
            sourceLabel: "Family calendar",
            ownerPersonId: "person_1",
            busyOnly: false,
            canEdit: true,
          },
        ],
        createEvent: async () => ({
          id: "evt_2",
          familyId: "family_1",
          sourceId: "src_1",
          title: "Picnic",
          description: "",
          location: "",
          startsAt: "2026-12-29T18:00:00.000Z",
          endsAt: "2026-12-29T19:00:00.000Z",
          allDay: false,
          timeZone: "UTC",
          visibility: "default",
          status: "confirmed",
          destination: "family",
          sourceLabel: "Family calendar",
          ownerPersonId: "person_1",
          busyOnly: false,
          canEdit: true,
        }),
        updateEvent: async () => null,
        deleteEvent: async () => ({ deleted: true }),
        syncNow: async () => ({ synced: true }),
        syncFamilyForUser: async () => undefined,
        syncAll: async () => ({ synced: 0, connections: 0 }),
        handleWatch: async () => ({ synced: false }),
      } as never,
    });
  }

  it("lets a session actor read calendar integration status", async () => {
    const response = await calendarApp("session").request("http://localhost/api/v1/integrations/google-calendar");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ configured: true, connected: false });
  });

  it("lists family calendar events", async () => {
    const response = await calendarApp("session").request("http://localhost/api/v1/families/family_1/calendar/events");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { events: Array<{ title: string }> };
    expect(body.events[0]?.title).toBe("Dinner");
  });

  it("downloads calendar events as an .ics file", async () => {
    const app = calendarApp("session");
    const response = await app.request("http://localhost/api/v1/families/family_1/calendar/export?from=2026-12-28");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/calendar");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="calendar-2026-12-28.ics"');
    expect(await response.text()).toContain("SUMMARY:Dinner");
    expect((await app.request("http://localhost/api/v1/families/family_1/calendar/export")).status).toBe(400);
    expect((await app.request("http://localhost/api/v1/families/family_1/calendar/export?eventId=nope")).status).toBe(404);
  });

  it("creates a family calendar event", async () => {
    const response = await calendarApp("session").request("http://localhost/api/v1/families/family_1/calendar/events", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({
        title: "Picnic",
        startsAt: "2026-12-29T18:00:00.000Z",
        endsAt: "2026-12-29T19:00:00.000Z",
        destination: "family",
      }),
    });
    expect(response.status).toBe(201);
  });
});

describe("tasks API", () => {
  function tasksApp(method: Actor["method"]) {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_acme", userId: "user_1", method }),
      tasks: {
        configured: () => true,
        startConnect: async (actor: Actor) => {
          if (actor.method !== "session") {
            throw new Error("A browser session is required");
          }
          return { url: "https://accounts.google.com/o/oauth2/v2/auth", cookie: "family.gtasks_oauth=abc" };
        },
        finishConnect: async () => {
          throw new Error("unused");
        },
        status: async () => ({
          configured: true,
          connected: false,
          status: null,
          googleEmail: null,
          canConnect: method === "session",
        }),
        disconnect: async () => ({ disconnected: true }),
        listFamilyLists: async () => [
          {
            id: "gtl_1",
            title: "Groceries",
            ownerPersonId: "person_1",
            ownerName: "Jason",
            canEdit: true,
            tasks: [
              {
                id: "gtk_1",
                listId: "gtl_1",
                title: "Milk",
                notes: "",
                status: "needsAction",
                due: null,
                completed: false,
                parentGoogleTaskId: null,
                canEdit: true,
              },
            ],
          },
        ],
        createList: async () => ({
          id: "gtl_2",
          title: "Weekend",
          ownerPersonId: "person_1",
          ownerName: "Jason",
          canEdit: true,
          tasks: [],
        }),
        updateList: async () => null,
        deleteList: async () => ({ deleted: true }),
        createTask: async () => ({
          id: "gtk_2",
          listId: "gtl_1",
          title: "Eggs",
          notes: "",
          status: "needsAction",
          due: null,
          completed: false,
          parentGoogleTaskId: null,
          canEdit: true,
        }),
        updateTask: async () => null,
        deleteTask: async () => ({ deleted: true }),
        syncNow: async () => ({ synced: true }),
        syncFamilyForUser: async () => undefined,
        syncAll: async () => ({ synced: 0, connections: 0 }),
      } as never,
    });
  }

  it("lets a session actor read tasks integration status", async () => {
    const response = await tasksApp("session").request("http://localhost/api/v1/integrations/google-tasks");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ configured: true, connected: false });
  });

  it("lists family task lists", async () => {
    const response = await tasksApp("session").request("http://localhost/api/v1/families/family_1/tasks/lists");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { lists: Array<{ title: string }> };
    expect(body.lists[0]?.title).toBe("Groceries");
  });

  it("creates a family task list", async () => {
    const response = await tasksApp("session").request("http://localhost/api/v1/families/family_1/tasks/lists", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ title: "Weekend" }),
    });
    expect(response.status).toBe(201);
  });
});

describe("canvas API", () => {
  function canvasApp(method: Actor["method"]) {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_acme", userId: "user_1", method }),
      canvas: {
        status: async () => ({
          connected: false,
          status: null,
          host: null,
          canvasUserName: null,
          authMethod: null,
          expiresAt: null,
          calendarConnected: false,
          calendarHost: null,
          calendarStatus: null,
          canConnect: method === "session",
        }),
        startConnect: async () => ({ mode: "token", host: "school.instructure.com" }),
        connectToken: async () => ({
          connected: true,
          status: "connected",
          host: "school.instructure.com",
          canvasUserName: "Ada",
          authMethod: "token",
          expiresAt: "2027-01-27T00:00:00.000Z",
          calendarConnected: false,
          calendarHost: null,
          calendarStatus: null,
          canConnect: true,
        }),
        disconnect: async () => ({ connected: false }),
        connectCalendar: async () => ({ calendarConnected: true }),
        disconnectCalendar: async () => ({ calendarConnected: false }),
        listSchoolItems: async () => ({
          people: [{ personId: "person_1", name: "Ada", connected: true }],
          items: [
            {
              id: "cpi_1",
              personId: "person_1",
              ownerName: "Ada",
              title: "Lab",
              courseName: "Biology",
              plannableType: "assignment",
              dueAt: "2026-12-29T18:00:00.000Z",
              htmlUrl: "",
              submitted: false,
              missing: false,
              late: false,
              complete: false,
              source: "planner",
            },
          ],
        }),
        syncNow: async () => ({ synced: true }),
        listHosts: async () => [],
        saveHost: async () => ({
          id: "chost_1",
          host: "school.instructure.com",
          displayName: "School",
          clientId: "123",
          enabled: true,
          hasSecret: true,
        }),
        removeHost: async () => ({ deleted: true }),
        isAppAdmin: async () => false,
        listVisibleCalendarEvents: async () => [],
      } as never,
    });
  }

  it("returns token mode when a school has no developer key", async () => {
    const response = await canvasApp("session").request("http://localhost/api/v1/integrations/canvas/connect", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ canvasUrl: "https://school.instructure.com" }),
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ mode: "token", host: "school.instructure.com" });
  });

  it("lists school items for a family member", async () => {
    const response = await canvasApp("session").request("http://localhost/api/v1/families/family_1/school/items");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { items: Array<{ title: string }> };
    expect(body.items[0]?.title).toBe("Lab");
  });
});

describe("profile avatar API", () => {
  const profile = {
    id: "profile_ada",
    userId: "user_ada",
    givenName: "Ada",
    middleName: "",
    familyName: "Lovelace",
    preferredName: "Ada",
    displayName: "Ada Lovelace",
    bio: "",
    birthDate: null,
    sex: null,
    phone: "",
    altEmail: "",
    image: "https://example.public.blob.vercel-storage.com/avatars/user_ada/photo.jpg",
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  };

  function avatarApp() {
    return createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_ada", userId: "user_ada", method: "session" }),
      profiles: {
        uploadAvatar: async (_actor: unknown, file: File) => {
          if (file.type !== "image/jpeg") {
            throw new Error("unexpected type");
          }
          return profile;
        },
        deleteAvatar: async () => ({ ...profile, image: null }),
      } as never,
    });
  }

  it("rejects an avatar upload without a file", async () => {
    const response = await avatarApp().request("http://localhost/api/v1/profile/avatar", {
      method: "POST",
      headers: { origin: "http://localhost" },
      body: new FormData(),
    });
    expect(response.status).toBe(400);
  });

  it("saves a cropped JPEG avatar", async () => {
    const body = new FormData();
    body.set("file", new File(["jpeg-bytes"], "avatar.jpg", { type: "image/jpeg" }));
    const response = await avatarApp().request("http://localhost/api/v1/profile/avatar", {
      method: "POST",
      headers: { origin: "http://localhost" },
      body,
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ profile: { image: profile.image } });
  });
});

describe("meals API", () => {
  it("returns the meals overview for a family member", async () => {
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      meals: {
        async overview() {
          return {
            canManage: true,
            defaultRuleSetId: "mrset_weekday",
            ruleSets: [],
            meals: [],
            plans: [],
            grants: [],
          };
        },
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/families/family_1/meals?from=2026-12-27&to=2027-01-02", {
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ canManage: true, defaultRuleSetId: "mrset_weekday" });
  });

  it("forbids a child from accepting a meal", async () => {
    const { ForbiddenError } = await import("@/server/tenancy/errors");
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      meals: {
        async acceptMeal() {
          throw new ForbiddenError("Only a parent or guardian can do that");
        },
      } as never,
    });
    const response = await app.request("http://localhost/api/v1/families/family_1/meals/meal_tacos/accept", {
      method: "POST",
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(403);
  });

  it("routes prep items and suggestion requests", async () => {
    const meals = {
      createPrepItem: jest.fn(async () => ({ id: "mprep_1" })),
      updatePrepItem: jest.fn(async () => ({ id: "mprep_1" })),
      deletePrepItem: jest.fn(async () => undefined),
      listMyRequests: jest.fn(async () => []),
      createRequest: jest.fn(async () => ({ id: "mreq_1" })),
      declineRequest: jest.fn(async () => undefined),
      cancelRequest: jest.fn(async () => undefined),
    };
    const app = createApi({
      notes: unusedNotes(),
      authenticate: async () => ({ tenantId: "tenant_1", userId: "user_1", method: "session" }),
      meals: meals as never,
    });
    const call = async (method: string, path: string, body?: object) =>
      (
        await app.request(`http://localhost/api/v1${path}`, {
          method,
          headers: { origin: "http://localhost", "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        })
      ).status;
    const base = "/families/family_1/meals";
    const item = { date: "2026-12-29", kind: "prep", title: "Thaw beef", time: "08:00", addToCalendar: true };
    expect(await call("POST", `${base}/prep-items`, item)).toBe(201);
    expect(meals.createPrepItem).toHaveBeenCalledWith(expect.anything(), "family_1", item);
    expect(await call("POST", `${base}/prep-items`, { ...item, destination: "elsewhere" })).toBe(400);
    expect(await call("PATCH", `${base}/prep-items/mprep_1`, item)).toBe(200);
    expect(await call("DELETE", `${base}/prep-items/mprep_1`)).toBe(204);
    expect(await call("GET", "/meals/requests")).toBe(200);
    expect(await call("POST", `${base}/requests`, { personId: "person_2" })).toBe(201);
    expect(await call("POST", `${base}/requests/mreq_1/decline`)).toBe(204);
    expect(await call("POST", `${base}/requests/mreq_1/cancel`)).toBe(204);
    expect(meals.declineRequest).toHaveBeenCalled();
    expect(meals.cancelRequest).toHaveBeenCalled();
  });
});
