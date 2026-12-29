import { isUniqueConflict } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";

export type StoredDashboard = { version: number; widgets: unknown };

export async function findDashboard(userId: string, familyId: string, personId: string): Promise<StoredDashboard | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.dashboard.findFirst({ where: { familyId, personId } });
    return row ? { version: Number(row.version), widgets: row.widgets } : null;
  });
}

export async function saveDashboard(userId: string, familyId: string, personId: string, data: StoredDashboard) {
  const write = () =>
    withScope({ type: "family", familyId, userId }, async (db) => {
      const where = { familyId, personId };
      const existing = await db.dashboard.findFirst({ where, select: { id: true } });
      if (existing) {
        await db.dashboard.updateMany({ where, data });
      } else {
        await db.dashboard.create({ data: { id: createId("dash"), ...where, ...data } });
      }
    });
  try {
    await write();
  } catch (error) {
    // Another device created the row first, so this save becomes an update.
    if (!isUniqueConflict(error)) {
      throw error;
    }
    await write();
  }
}
