import { getPrisma } from "@/server/db/client";
import { asString, asStringOrNull } from "@/server/db/map";
import { activeMobileSessionOwners } from "@/server/db/mobile-auth-records";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";

export type MobilePushOwner = { sessionId: string; mobileSessionId: null } | { sessionId: null; mobileSessionId: string };

export type MobilePushDevice = {
  id: string;
  personId: string;
  userId: string;
  sessionId: string | null;
  mobileSessionId: string | null;
  token: string;
  platform: string;
};

const MAX_DEVICES_PER_USER = 10;
const scoped = <T>(run: (db: ScopedClient) => Promise<T>) => withScope({ type: "push" }, run);

const mapDevice = (row: Record<string, unknown>): MobilePushDevice => ({
  id: asString(row.id),
  personId: asString(row.personId),
  userId: asString(row.userId),
  sessionId: asStringOrNull(row.sessionId),
  mobileSessionId: asStringOrNull(row.mobileSessionId),
  token: asString(row.token),
  platform: asString(row.platform),
});

const ownerWhere = (owner: MobilePushOwner) =>
  owner.sessionId ? { sessionId: owner.sessionId } : { mobileSessionId: owner.mobileSessionId };

/** One device per sign-in. A token that moves to another account leaves the previous one. */
export async function saveMobilePushDevice(input: Omit<MobilePushDevice, "id"> & MobilePushOwner): Promise<void> {
  await scoped(async (db) => {
    await db.mobilePushDevice.deleteMany({ where: { OR: [{ token: input.token }, ownerWhere(input)] } });
    const others = await db.mobilePushDevice.findMany({
      where: { userId: input.userId },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    });
    const stale = others.slice(MAX_DEVICES_PER_USER - 1).map((row) => asString(row.id));
    if (stale.length > 0) {
      await db.mobilePushDevice.deleteMany({ where: { id: { in: stale } } });
    }
    await db.mobilePushDevice.create({ data: { id: createId("mpush"), ...input } });
  });
}

export async function findMobilePushDevice(owner: MobilePushOwner): Promise<MobilePushDevice | null> {
  const row = await scoped((db) => db.mobilePushDevice.findFirst({ where: ownerWhere(owner) }));
  return row ? mapDevice(row) : null;
}

export async function deleteOwnerMobilePushDevice(owner: MobilePushOwner): Promise<void> {
  await scoped((db) => db.mobilePushDevice.deleteMany({ where: ownerWhere(owner) }));
}

export async function deleteMobilePushDevice(id: string): Promise<void> {
  await scoped((db) => db.mobilePushDevice.deleteMany({ where: { id } }));
}

export async function listActiveMobilePushDevices(personIds: string[]): Promise<MobilePushDevice[]> {
  if (personIds.length === 0) {
    return [];
  }
  const devices = (await scoped((db) => db.mobilePushDevice.findMany({ where: { personId: { in: personIds } } }))).map(mapDevice);
  if (devices.length === 0) {
    return [];
  }
  const ids = (key: "sessionId" | "mobileSessionId") => devices.flatMap((device) => device[key] ?? []);
  const [web, mobile] = await Promise.all([
    getPrisma().session.findMany({
      where: { id: { in: ids("sessionId") }, expires: { gt: new Date() } },
      select: { id: true, userId: true },
    }),
    activeMobileSessionOwners(ids("mobileSessionId")),
  ]);
  const webOwners = new Map(web.map((session) => [session.id, session.userId]));
  return devices.filter((device) =>
    device.sessionId
      ? webOwners.get(device.sessionId) === device.userId
      : mobile.get(device.mobileSessionId ?? "") === device.userId,
  );
}
