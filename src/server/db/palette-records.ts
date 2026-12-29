import { EMPTY_PALETTE, parsePalette, type Palette } from "@/lib/palette";
import { asString, isUniqueConflict } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";

export async function findPalette(userId: string, personId: string): Promise<Palette> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.colorPalette.findFirst({ where: { personId } });
    return row ? parsePalette({ likes: row.likes, dislikes: row.dislikes, notes: asString(row.notes) }) : EMPTY_PALETTE;
  });
}

export async function savePalette(userId: string, personId: string, data: Palette) {
  const write = () =>
    withScope({ type: "user", userId }, async (db) => {
      const where = { personId };
      const existing = await db.colorPalette.findFirst({ where, select: { id: true } });
      if (existing) {
        await db.colorPalette.updateMany({ where, data });
      } else {
        await db.colorPalette.create({ data: { id: createId("pal"), ...where, ...data } });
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
