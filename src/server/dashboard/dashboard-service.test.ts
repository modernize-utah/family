import { createWidget, MAX_DASHBOARD_BYTES, starterDashboard } from "@/lib/dashboard/layout";
import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import { createDashboardService } from "@/server/dashboard/dashboard-service";
import { createWeatherService } from "@/server/dashboard/weather-service";
import type { StoredDashboard } from "@/server/db/dashboard-records";
import type { NotesService } from "@/server/notes/notes-service";
import { applyScope } from "@/server/tenancy/apply-scope";

function setup(fetcher: typeof fetch = jest.fn()) {
  const rows = new Map<string, StoredDashboard>();
  const dashboard = createDashboardService({
    findFamilyForUser: async (_, id) => (id === "fam" ? { id: "fam" } : null),
    getMembershipForUser: async (userId) => (userId === "guest" ? null : { personId: `p_${userId}` }),
    findDashboard: async (_, family, person) => rows.get(`${family}:${person}`) ?? null,
    saveDashboard: async (_, family, person, data) => void rows.set(`${family}:${person}`, data),
  });
  return (userId: string | null, path: string, body?: unknown) => {
    const actor: Actor = { tenantId: "t", userId, method: "jwt" };
    const app = createApi({ authenticate: async () => actor, notes: {} as NotesService, dashboard, weather: createWeatherService(fetcher, new Map()) });
    return app.request(`/api/v1${path}`, body === undefined ? {} : { method: "PUT", body: JSON.stringify(body) });
  };
}

const PATH = "/families/fam/dashboard";

describe("dashboard API", () => {
  it("serves the starter layout and keeps each member's dashboard separate", async () => {
    const call = setup();
    expect((await (await call("ada", PATH)).json()).dashboard).toMatchObject({ saved: false, widgets: starterDashboard() });
    expect((await call("ada", PATH, { widgets: [] })).status).toBe(200);
    expect((await (await call("ada", PATH)).json()).dashboard).toMatchObject({ saved: true, widgets: [] });
    expect((await (await call("bob", PATH)).json()).dashboard.saved).toBe(false);
  });

  it("rejects outsiders and bad payloads", async () => {
    const call = setup();
    expect((await call(null, PATH)).status).toBe(403);
    expect((await call("guest", PATH)).status).toBe(404);
    expect((await call("guest", PATH, { widgets: [] })).status).toBe(404);
    expect((await call("ada", "/families/other/dashboard")).status).toBe(404);
    expect((await call("ada", PATH, { widgets: [{ ...createWidget("clock", "a"), w: 12 }] })).status).toBe(400);
    expect((await call("ada", PATH, { widgets: [], pad: "x".repeat(MAX_DASHBOARD_BYTES) })).status).toBe(413);
  });

  it("scopes the table to one family", () => {
    expect(applyScope({ type: "family", familyId: "fam", userId: "user_ada" }, "Dashboard", "findFirst", {}).where).toEqual({ AND: [{}, { familyId: "fam" }] });
    expect(() => applyScope({ type: "user", userId: "user_ada" }, "Dashboard", "findMany", {})).toThrow();
  });
});

describe("weather API", () => {
  it("maps and caches forecasts", async () => {
    const fetcher = jest.fn(async () =>
      Response.json({
        current: { temperature_2m: 50, weather_code: 1, is_day: 1 },
        daily: { time: ["2026-12-29", "2026-12-30"], weather_code: [3, null], temperature_2m_max: [52, 1], temperature_2m_min: [36, 0] },
      }),
    );
    const service = createWeatherService(fetcher as unknown as typeof fetch, new Map());
    const report = await service.forecast({ latitude: "40.231", longitude: "-111.66", unit: "celsius" });
    await service.forecast({ latitude: "40.229", longitude: "-111.66", unit: "celsius" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(report.days).toEqual([{ date: "2026-12-29", code: 3, high: 52, low: 36 }]);
  });

  it("validates input and reports outages", async () => {
    const call = setup(jest.fn(async () => new Response("", { status: 500 })) as unknown as typeof fetch);
    expect((await call("ada", "/weather?latitude=&longitude=0")).status).toBe(400);
    expect((await call("ada", "/weather?latitude=95&longitude=0")).status).toBe(400);
    expect((await call("ada", "/weather/locations?q=a")).status).toBe(400);
    expect((await call(null, "/weather/locations?q=provo")).status).toBe(403);
    expect((await call("ada", "/weather/locations?q=provo")).status).toBe(503);
  });
});
