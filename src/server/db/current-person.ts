import { actingPersonId } from "@/server/auth/acting-context";

export async function findPersonRowInScope(
  db: { person: { findFirst: (args?: object) => Promise<Record<string, unknown> | null> } },
  userId: string,
): Promise<Record<string, unknown> | null> {
  const personId = actingPersonId();
  if (personId) {
    return db.person.findFirst({ where: { id: personId } });
  }
  return db.person.findFirst({ where: { userId } });
}
