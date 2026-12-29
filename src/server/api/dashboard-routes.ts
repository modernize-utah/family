import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { MAX_DASHBOARD_BYTES } from "@/lib/dashboard/layout";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { DashboardService } from "@/server/dashboard/dashboard-service";
import { WeatherUnavailableError, type WeatherService } from "@/server/dashboard/weather-service";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

type Env = { Variables: { actor: Actor } };
type Ctx = Context<Env>;

function handle<S>(service: S | undefined, run: (service: S, actor: Actor, c: Ctx) => Promise<Response>) {
  return async (c: Ctx) => {
    if (!service) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return await run(service, c.get("actor"), c);
    } catch (error) {
      if (error instanceof WeatherUnavailableError) {
        return c.json({ error: error.message }, 503);
      }
      const mapped = apiError(error);
      if (!mapped) {
        throw error;
      }
      return c.json(mapped.body, mapped.status);
    }
  };
}

function requireUser(actor: Actor) {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
}

export function registerDashboardRoutes(
  app: Hono<Env>,
  dashboard: DashboardService | undefined,
  weather: WeatherService | undefined,
) {
  const path = "/families/:familyId/dashboard";
  app.get(
    path,
    handle(dashboard, async (service, actor, c) =>
      c.json({ dashboard: await service.get(actor, c.req.param("familyId") ?? "") }),
    ),
  );
  app.put(
    path,
    bodyLimit({
      maxSize: MAX_DASHBOARD_BYTES,
      onError: (c) => c.json({ error: "This dashboard is too large to save" }, 413),
    }),
    handle(dashboard, async (service, actor, c) => {
      const body: unknown = await c.req.json().catch(() => {
        throw new ValidationError("invalid request");
      });
      return c.json({ dashboard: await service.save(actor, c.req.param("familyId") ?? "", body) });
    }),
  );
  app.get(
    "/weather/locations",
    handle(weather, async (service, actor, c) => {
      requireUser(actor);
      return c.json({ locations: await service.search(c.req.query("q")) });
    }),
  );
  app.get(
    "/weather",
    handle(weather, async (service, actor, c) => {
      requireUser(actor);
      return c.json({ weather: await service.forecast(c.req.query()) });
    }),
  );
}
