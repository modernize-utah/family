import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import { createCalendarService } from "@/server/calendar/calendar-service";
import { insertGoogleEvent } from "@/server/calendar/google-client";
import type { CalendarEventInput, CalendarEventRecord } from "@/server/calendar/types";
import * as records from "@/server/db/calendar-records";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import { ForbiddenError } from "@/server/tenancy/errors";
import { apiCaller, createToolRegistry } from "@/server/tools/registry";

jest.mock("../db/family-records", () => ({
  findFamilyForUser: async () => ({ id: "fam" }),
  getDefaultFamilyForUser: async () => ({ id: "fam" }),
  getMembershipForUser: async () => ({ accessRole: "member" }),
}));
jest.mock("../privacy/crypto", () => ({ decryptSecret: () => "token", encryptSecret: () => "cipher" }));
jest.mock("./google-client", () => ({
  ...jest.requireActual("./google-client"),
  insertGoogleEvent: jest.fn(),
  listGoogleEvents: async () => ({ items: [] }),
}));

let stored: CalendarEventRecord[] = [];
const toRecord = (fields: Record<string, unknown>) => ({
  ...fields,
  startsAt: (fields.startsAt as Date).toISOString(),
  endsAt: (fields.endsAt as Date).toISOString(),
});
const blank = { googleRecurringEventId: null, etag: "", visibility: "default", status: "confirmed" };

jest.mock("../db/calendar-records", () => ({
  currentCalendarPerson: async (userId: string) => ({ id: `p_${userId}` }),
  personDisplayName: async (_u: string, _f: string, id: string) => `Name ${id}`,
  listCalendarProfileColors: jest.fn(),
  getConnectionForPerson: jest.fn(),
  getFamilyCalendarSetting: jest.fn(),
  getSourceById: jest.fn(),
  getConnectionByIdForJob: jest.fn(),
  listSourcesForConnection: jest.fn(),
  listSourcesForFamily: jest.fn(),
  listSelectedSourcesForFamily: jest.fn(),
  listEventsForFamily: async () => stored,
  getEventForFamily: async (_u: string, _f: string, id: string) => stored.find((event) => event.id === id) ?? null,
  createLocalCalendarEvent: async (_u: string, familyId: string, input: Record<string, unknown>) => {
    const event = { ...blank, id: `cev_${stored.length + 1}`, familyId, sourceId: null, googleEventId: null, ...toRecord(input) } as CalendarEventRecord;
    stored.push(event);
    return event;
  },
  updateLocalCalendarEvent: async (_u: string, _f: string, id: string, input: Record<string, unknown>) => {
    stored = stored.map((event) => (event.id === id ? { ...event, ...toRecord(input) } : event));
    return stored.find((event) => event.id === id) ?? null;
  },
  upsertCalendarEvent: async (_scope: unknown, input: Record<string, unknown>) => {
    const event = { id: "cev_google", ...toRecord(input) } as CalendarEventRecord;
    stored.push(event);
    return event;
  },
  deleteCalendarEvent: async (_u: string, _f: string, id: string) => {
    stored = stored.filter((event) => event.id !== id);
  },
}));

const ada: Actor = { tenantId: "t", userId: "ada", method: "jwt" };
const ben: Actor = { tenantId: "t", userId: "ben", method: "jwt" };
const input: CalendarEventInput = {
  title: "Dentist",
  startsAt: "2026-12-29T09:00:00-07:00",
  endsAt: "2026-12-29T10:00:00-07:00",
  timeZone: "America/Denver",
  destination: "personal",
};
const service = createCalendarService();
const mock = (fn: unknown) => fn as jest.Mock;

beforeEach(() => {
  stored = [];
  jest.resetAllMocks();
  mock(records.getConnectionForPerson).mockResolvedValue(null);
  mock(records.listCalendarProfileColors).mockResolvedValue(new Map());
  mock(records.getFamilyCalendarSetting).mockResolvedValue(null);
  mock(records.listSourcesForConnection).mockResolvedValue([]);
  mock(records.listSourcesForFamily).mockResolvedValue([]);
  mock(records.listSelectedSourcesForFamily).mockResolvedValue([]);
});

describe("events without Google Calendar", () => {
  it("creates, edits, and deletes a personal event", async () => {
    const created = await service.createEvent(ada, "fam", input);
    expect(created).toMatchObject({
      title: "Dentist",
      startsAt: "2026-12-29T16:00:00.000Z",
      sourceId: "local_p_ada",
      sourceLabel: "Name p_ada",
      ownerPersonId: "p_ada",
      canEdit: true,
    });
    const updated = await service.updateEvent(ada, "fam", created!.id, { ...input, title: "Orthodontist", timeZone: undefined });
    expect(updated).toMatchObject({ title: "Orthodontist", timeZone: "America/Denver" });
    await service.deleteEvent(ada, "fam", created!.id);
    expect(stored).toEqual([]);
    expect(insertGoogleEvent).not.toHaveBeenCalled();
  });

  it("lets only the owner change a personal event and anyone change a family event", async () => {
    const mine = await service.createEvent(ada, "fam", input);
    const shared = await service.createEvent(ada, "fam", { ...input, destination: "family" });
    const seen = await service.listEvents(ben, "fam");
    expect(seen.map((event) => [event.sourceLabel, event.canEdit])).toEqual([
      ["Name p_ada", false],
      ["Family calendar", true],
    ]);
    await expect(service.updateEvent(ben, "fam", mine!.id, input)).rejects.toThrow(ForbiddenError);
    await expect(service.deleteEvent(ben, "fam", mine!.id)).rejects.toThrow(ForbiddenError);
    await expect(service.updateEvent(ben, "fam", shared!.id, input)).resolves.toMatchObject({ destination: "family" });
  });

  it("attaches each person's profile color to their events", async () => {
    mock(records.listCalendarProfileColors).mockResolvedValue(new Map([["p_ada", "#15803D"]]));
    await expect(service.createEvent(ada, "fam", input)).resolves.toMatchObject({ profileColor: "#15803d" });
    const shared = await service.createEvent(ada, "fam", { ...input, destination: "family" });
    await service.createEvent(ben, "fam", input);
    await expect(service.updateEvent(ben, "fam", shared!.id, input)).resolves.toMatchObject({ profileColor: "#15803d" });
    const seen = await service.listEvents(ben, "fam");
    expect(seen.map((event) => event.profileColor)).toEqual(["#15803d", "#15803d", null]);
  });

  it("colors Google events by calendar owner, or by creator on the family calendar", async () => {
    mock(records.listCalendarProfileColors).mockResolvedValue(new Map([["p_ada", "#15803d"], ["p_ben", "#9333ea"]]));
    const connection = { id: "c1", familyId: "fam", personId: "p_ada", expiresAt: null, status: "connected" };
    const source = { id: "s1", familyId: "fam", connectionId: "c1", googleCalendarId: "g", role: "personal", selected: true, writable: true };
    mock(records.listSourcesForFamily).mockResolvedValue([source, { ...source, id: "s2", role: "family" }]);
    mock(records.getConnectionByIdForJob).mockResolvedValue(connection);
    const event = { ...blank, familyId: "fam", googleEventId: "g1", title: "Swim", description: "", location: "", startsAt: input.startsAt, endsAt: input.endsAt, allDay: false, timeZone: "UTC" };
    stored = [
      { ...event, id: "e1", sourceId: "s1", destination: "personal", createdByPersonId: null },
      { ...event, id: "e2", sourceId: "s2", destination: "family", createdByPersonId: "p_ben" },
      { ...event, id: "e3", sourceId: "s2", destination: "family", createdByPersonId: null },
    ];
    const seen = await service.listEvents(ben, "fam");
    expect(seen.map((item) => item.profileColor)).toEqual(["#15803d", "#9333ea", null]);
  });

  it("reads wall-clock times and all-day dates", async () => {
    await expect(
      service.createEvent(ada, "fam", { ...input, startsAt: "2026-07-01T09:00", endsAt: "2026-07-01T10:30" }),
    ).resolves.toMatchObject({ startsAt: "2026-07-01T15:00:00.000Z", endsAt: "2026-07-01T16:30:00.000Z" });
    await expect(
      service.createEvent(ada, "fam", { ...input, allDay: true, startsAt: "2026-12-31T00:00:00+02:00", endsAt: "2026-12-31" }),
    ).resolves.toMatchObject({ startsAt: "2026-12-31T00:00:00.000Z", endsAt: "2027-01-01T00:00:00.000Z" });
    await expect(service.createEvent(ada, "fam", { ...input, timeZone: "Mars/Base" })).rejects.toThrow("time zone");
  });

  it("still writes to Google when a matching calendar exists", async () => {
    const connection = { id: "c1", familyId: "fam", personId: "p_ada", expiresAt: null, status: "connected" };
    const source = { id: "s1", familyId: "fam", connectionId: "c1", googleCalendarId: "g", role: "personal", selected: true, writable: true };
    mock(records.getConnectionForPerson).mockResolvedValue(connection);
    mock(records.listSourcesForConnection).mockResolvedValue([source]);
    mock(records.listSourcesForFamily).mockResolvedValue([source]);
    mock(records.getConnectionByIdForJob).mockResolvedValue(connection);
    mock(insertGoogleEvent).mockResolvedValue({ id: "g1", summary: "Dentist", start: { dateTime: input.startsAt }, end: { dateTime: input.endsAt } });

    await expect(service.createEvent(ada, "fam", input)).resolves.toMatchObject({ sourceId: "s1" });
    await expect(service.createEvent(ada, "fam", { ...input, destination: "family" })).resolves.toMatchObject({ sourceId: "local_family" });
    expect(insertGoogleEvent).toHaveBeenCalledTimes(1);
  });

  it("creates and exports through the agent tools", async () => {
    const app = createApi({ authenticate: async () => ada, notes: {} as NotesService, calendar: service });
    const tools = createToolRegistry({ actor: ada, child: false, api: apiCaller((request) => app.fetch(request)), fields: {} as FieldsService });
    const created = await tools.call("calendar_event_create", { familyId: "fam", ...input });
    expect(created).toMatchObject({ ok: true, data: { event: { id: "cev_1" } } });
    const one = await tools.call("calendar_export", { familyId: "fam", eventId: "cev_1" });
    expect(one).toMatchObject({ ok: true, data: { filename: "dentist.ics", ics: expect.stringContaining("SUMMARY:Dentist") } });
    const range = await tools.call("calendar_export", { familyId: "fam", from: "2026-12-28", to: "2026-12-30", timeZone: "America/Denver" });
    expect(range).toMatchObject({ ok: true, data: { filename: "calendar-2026-12-28-to-2026-12-30.ics" } });
    expect(await tools.call("calendar_export", { familyId: "fam", eventId: "missing" })).toEqual({ ok: false, error: "Event not found" });
  });
});
