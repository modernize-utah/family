import {
  DASHBOARD_VERSION,
  DashboardInputError,
  parseDashboardInput,
  repairDashboard,
  starterDashboard,
  type Dashboard,
} from "@/lib/dashboard/layout";
import type { Actor } from "@/server/auth/actor";
import { findDashboard, saveDashboard } from "@/server/db/dashboard-records";
import { findFamilyForUser, getMembershipForUser } from "@/server/db/family-records";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type DashboardService = ReturnType<typeof createDashboardService>;

const defaultDeps = { findDashboard, saveDashboard, findFamilyForUser, getMembershipForUser };
export type DashboardDeps = {
  findDashboard: typeof findDashboard;
  saveDashboard: typeof saveDashboard;
  findFamilyForUser: (userId: string, idOrSlug: string) => Promise<{ id: string } | null>;
  getMembershipForUser: (userId: string, familyId: string) => Promise<{ personId: string } | null>;
};

export function createDashboardService(deps: DashboardDeps = defaultDeps) {
  async function owner(actor: Actor, familyIdOrSlug: string) {
    if (!actor.userId) {
      throw new ForbiddenError("A signed-in user is required");
    }
    const family = await deps.findFamilyForUser(actor.userId, familyIdOrSlug);
    const membership = family ? await deps.getMembershipForUser(actor.userId, family.id) : null;
    if (!family || !membership) {
      throw new NotFoundError("Family not found");
    }
    return [actor.userId, family.id, membership.personId] as const;
  }

  return {
    async get(actor: Actor, familyIdOrSlug: string): Promise<Dashboard> {
      const stored = await deps.findDashboard(...(await owner(actor, familyIdOrSlug)));
      return stored
        ? { version: DASHBOARD_VERSION, widgets: repairDashboard(stored.widgets), saved: true }
        : { version: DASHBOARD_VERSION, widgets: starterDashboard(), saved: false };
    },

    async save(actor: Actor, familyIdOrSlug: string, input: unknown): Promise<Dashboard> {
      const scope = await owner(actor, familyIdOrSlug);
      try {
        const widgets = parseDashboardInput(input);
        await deps.saveDashboard(...scope, { version: DASHBOARD_VERSION, widgets });
        return { version: DASHBOARD_VERSION, widgets, saved: true };
      } catch (error) {
        if (error instanceof DashboardInputError) {
          throw new ValidationError(error.message);
        }
        throw error;
      }
    },
  };
}
