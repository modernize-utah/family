import { findPersonRowInScope } from "@/server/db/current-person";
import { withScope } from "@/server/db/scoped";
import { asString, asStringOrNull } from "@/server/db/map";
import { listAcceptedConnectionsForUser } from "@/server/db/connection-records";
import {
  buildRelationshipIndex,
  type GraphConnection,
  type GraphMembership,
  type RelationshipIndex,
} from "@/server/privacy/visibility";

export async function loadGraphMemberships(userId: string): Promise<GraphMembership[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.familyMembership.findMany();
    const memberships: GraphMembership[] = [];
    for (const row of rows) {
      const person = await db.person.findFirst({ where: { id: asString(row.personId) } });
      memberships.push({
        familyId: asString(row.familyId),
        personId: asString(row.personId),
        kinship: asString(row.kinship, "other"),
        accessRole: asString(row.accessRole, "viewer"),
        userId: person ? asStringOrNull(person.userId) : null,
      });
    }
    return memberships;
  });
}

export async function loadViewerPersonId(userId: string): Promise<string | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? asString(person.id) : null;
  });
}

export async function loadRelationshipIndex(userId: string | null): Promise<RelationshipIndex> {
  if (!userId) {
    return buildRelationshipIndex(null, []);
  }
  const [viewerPersonId, memberships, connections] = await Promise.all([
    loadViewerPersonId(userId),
    loadGraphMemberships(userId),
    listAcceptedConnectionsForUser(userId) as Promise<GraphConnection[]>,
  ]);
  return buildRelationshipIndex(viewerPersonId, memberships, connections);
}
