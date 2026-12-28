import { findPersonRowInScope } from "@/server/db/current-person";
import { createId, withScope } from "@/server/db/scoped";
import { asString, asStringOrNull } from "@/server/db/map";
import { inverseConnectionRelationship } from "@/server/family/constants";
import type { FamilyConnection, FamilyConnectionInvite } from "@/server/family/types";

function mapInvite(row: Record<string, unknown>): FamilyConnectionInvite {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    email: asString(row.email),
    relationship: asString(row.relationship),
    status: asString(row.status, "pending"),
  };
}

async function mapConnection(
  db: { family: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> } },
  row: Record<string, unknown>,
  familyId: string,
): Promise<FamilyConnection | null> {
  const fromFamilyId = asString(row.fromFamilyId);
  const toFamilyId = asString(row.toFamilyId);
  const incoming = toFamilyId === familyId;
  const otherFamilyId = incoming ? fromFamilyId : toFamilyId;
  const other = await db.family.findFirst({ where: { id: otherFamilyId } });
  if (!other) {
    return null;
  }
  const relationship = asString(row.relationship, "other");
  return {
    id: asString(row.id),
    familyId,
    otherFamilyId,
    otherFamilyName: asString(other.name),
    otherFamilySlug: asString(other.slug),
    relationship: incoming ? inverseConnectionRelationship(relationship) : relationship,
    status: asString(row.status, "pending"),
    incoming,
  };
}

export async function listConnectionsForFamily(userId: string, familyId: string): Promise<FamilyConnection[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.familyConnection.findMany({
      where: { OR: [{ fromFamilyId: familyId }, { toFamilyId: familyId }] },
    });
    const connections: FamilyConnection[] = [];
    for (const row of rows) {
      const mapped = await mapConnection(db, row, familyId);
      if (mapped) {
        connections.push(mapped);
      }
    }
    return connections.sort((left, right) => left.otherFamilyName.localeCompare(right.otherFamilyName));
  });
}

export async function listAcceptedConnectionsForUser(userId: string): Promise<Array<{ fromFamilyId: string; toFamilyId: string }>> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.familyConnection.findMany({ where: { status: "accepted" } });
    return rows.map((row) => ({
      fromFamilyId: asString(row.fromFamilyId),
      toFamilyId: asString(row.toFamilyId),
    }));
  });
}

export async function findConnectionBetween(
  userId: string,
  familyId: string,
  otherFamilyId: string,
): Promise<Record<string, unknown> | null> {
  return withScope({ type: "user", userId }, async (db) => {
    return db.familyConnection.findFirst({
      where: {
        OR: [
          { fromFamilyId: familyId, toFamilyId: otherFamilyId },
          { fromFamilyId: otherFamilyId, toFamilyId: familyId },
        ],
      },
    });
  });
}

export async function createConnectionRecord(
  userId: string,
  input: {
    fromFamilyId: string;
    toFamilyId: string;
    relationship: string;
    status: string;
    invitedByPersonId?: string | null;
  },
): Promise<FamilyConnection> {
  return withScope({ type: "user", userId }, async (db) => {
    const created = await db.familyConnection.create({
      data: {
        id: createId("fcon"),
        fromFamilyId: input.fromFamilyId,
        toFamilyId: input.toFamilyId,
        relationship: input.relationship,
        status: input.status,
        invitedByUserId: userId,
        invitedByPersonId: input.invitedByPersonId ?? null,
        updatedAt: new Date(),
      },
    });
    const mapped = await mapConnection(db, created, input.fromFamilyId);
    if (!mapped) {
      throw new Error("Connection family could not be loaded");
    }
    return mapped;
  });
}

export async function updateConnectionStatus(
  userId: string,
  connectionId: string,
  status: string,
): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    await db.familyConnection.updateMany({
      where: { id: connectionId },
      data: { status },
    });
  });
}

export async function getConnectionForUser(
  userId: string,
  connectionId: string,
): Promise<(FamilyConnection & { fromFamilyId: string; toFamilyId: string }) | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return null;
    }
    const membership = await db.familyMembership.findFirst({ where: { personId: asString(person.id) } });
    if (!membership) {
      return null;
    }
    const familyId = asString(membership.familyId);
    const row = await db.familyConnection.findFirst({ where: { id: connectionId } });
    if (!row) {
      return null;
    }
    const mapped = await mapConnection(db, row, familyId);
    if (!mapped) {
      return null;
    }
    return {
      ...mapped,
      fromFamilyId: asString(row.fromFamilyId),
      toFamilyId: asString(row.toFamilyId),
    };
  });
}

export async function listConnectionInvites(userId: string, familyId: string): Promise<FamilyConnectionInvite[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.familyConnectionInvite.findMany({
      where: { familyId, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapInvite);
  });
}

export async function createConnectionInviteRecord(
  userId: string,
  familyId: string,
  input: { email: string; relationship: string },
): Promise<FamilyConnectionInvite> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const created = await db.familyConnectionInvite.create({
      data: {
        id: createId("fcinv"),
        familyId,
        email: input.email,
        relationship: input.relationship,
        status: "pending",
        invitedByUserId: userId,
        updatedAt: new Date(),
      },
    });
    return mapInvite(created);
  });
}

export async function listPendingConnectionInvitesByEmail(
  email: string,
  userId?: string,
): Promise<FamilyConnectionInvite[]> {
  return withScope({ type: "lookup", email, userId }, async (db) => {
    const rows = await db.familyConnectionInvite.findMany({
      where: { email, status: "pending" },
    });
    return rows.map(mapInvite);
  });
}

export async function markConnectionInviteClaimed(email: string, inviteId: string, userId: string): Promise<void> {
  await withScope({ type: "lookup", email, userId }, async (db) => {
    await db.familyConnectionInvite.updateMany({
      where: { id: inviteId, email },
      data: { status: "claimed" },
    });
  });
}

export async function attachPendingConnectionInvites(userId: string, email: string, familyId: string): Promise<void> {
  const invites = await listPendingConnectionInvitesByEmail(email, userId);
  for (const invite of invites) {
    if (invite.familyId === familyId) {
      await markConnectionInviteClaimed(email, invite.id, userId);
      continue;
    }
    const existing = await findConnectionBetween(userId, invite.familyId, familyId);
    if (!existing) {
      await createConnectionRecord(userId, {
        fromFamilyId: invite.familyId,
        toFamilyId: familyId,
        relationship: invite.relationship,
        status: "accepted",
      });
    } else if (asString(existing.status) === "pending") {
      await updateConnectionStatus(userId, asString(existing.id), "accepted");
    }
    await markConnectionInviteClaimed(email, invite.id, userId);
  }
}

export async function findFamilyPreviewBySlug(
  userId: string,
  slug: string,
): Promise<{ id: string; name: string; slug: string } | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.$queryRaw<Array<{ id: string; name: string; slug: string }>>`
      SELECT id, name, slug FROM app_family_preview_by_slug(${slug})
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return { id: asString(row.id), name: asString(row.name), slug: asString(row.slug) };
  });
}

export async function getPersonMembership(
  userId: string,
  personId: string,
): Promise<{ familyId: string; kinship: string; accessRole: string } | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.$queryRaw<Array<{ family_id: string; kinship: string; access_role: string }>>`
      SELECT family_id, kinship, access_role FROM app_membership_for_person(${personId})
    `;
    const membership = rows[0];
    if (!membership) {
      return null;
    }
    return {
      familyId: asString(membership.family_id),
      kinship: asString(membership.kinship, "other"),
      accessRole: asString(membership.access_role, "viewer"),
    };
  });
}

export async function countFamilyMembers(userId: string, familyId: string): Promise<number> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.$queryRaw<Array<{ count: number }>>`
      SELECT app_family_member_count(${familyId}) AS count
    `;
    return Number(rows[0]?.count ?? 0);
  });
}

export async function leaveHouseholdRecord(userId: string, personId: string, familyId: string): Promise<boolean> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.$queryRaw<Array<{ left: boolean }>>`
      SELECT app_leave_household(${personId}, ${familyId}) AS left
    `;
    return Boolean(rows[0]?.left);
  });
}

export async function listAcceptedExtendedPersonIds(userId: string, familyId: string): Promise<Set<string>> {
  return withScope({ type: "user", userId }, async (db) => {
    const connections = await db.familyConnection.findMany({ where: { status: "accepted" } });
    const neighbors = new Map<string, string[]>();
    for (const connection of connections) {
      const fromFamilyId = asString(connection.fromFamilyId);
      const toFamilyId = asString(connection.toFamilyId);
      neighbors.set(fromFamilyId, [...(neighbors.get(fromFamilyId) ?? []), toFamilyId]);
      neighbors.set(toFamilyId, [...(neighbors.get(toFamilyId) ?? []), fromFamilyId]);
    }
    const seen = new Set<string>([familyId]);
    const queue = [familyId];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) {
        continue;
      }
      for (const next of neighbors.get(current) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    const personIds = new Set<string>();
    for (const connectedFamilyId of seen) {
      const members = await db.familyMembership.findMany({ where: { familyId: connectedFamilyId } });
      for (const member of members) {
        personIds.add(asString(member.personId));
      }
    }
    return personIds;
  });
}

export { asStringOrNull };
