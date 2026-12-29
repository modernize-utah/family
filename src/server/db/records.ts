import type { Note } from "@/server/notes/notes-service";
import { createId, withScope } from "@/server/db/scoped";
import { generateApiKey } from "@/server/auth/credentials";
import { personalTenantSlug } from "@/server/tenancy/tenant-id";

export async function findTenantIdBySlug(slug: string): Promise<string | null> {
  return withScope({ type: "slug", slug }, async (db) => {
    const tenant = await db.tenant.findFirst({ where: { slug } });
    return typeof tenant?.id === "string" ? tenant.id : null;
  });
}

export async function provisionTenant(input: { slug: string; name: string }) {
  const id = createId("tenant");
  await withScope({ type: "provision", tenantId: id }, async (db) => {
    await db.tenant.create({
      data: {
        id,
        slug: input.slug,
        name: input.name,
      },
    });
  });
  return id;
}

export async function ensureTenant(input: { slug: string; name: string }) {
  const existing = await findTenantIdBySlug(input.slug);
  if (existing) {
    return existing;
  }
  try {
    return await provisionTenant(input);
  } catch (error) {
    const winner = await findTenantIdBySlug(input.slug);
    if (winner) {
      return winner;
    }
    throw error;
  }
}

export async function findTenantIdForUser(userId: string): Promise<string | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const memberships = await db.membership.findMany({ where: { userId } });
    const tenantId = memberships[0]?.tenantId;
    return typeof tenantId === "string" ? tenantId : null;
  });
}

export async function confirmMembership(userId: string, tenantId: string): Promise<boolean> {
  return withScope({ type: "tenant", tenantId }, async (db) => {
    const membership = await db.membership.findFirst({ where: { userId } });
    return Boolean(membership);
  });
}

export async function addMembership(tenantId: string, userId: string, role = "member") {
  await withScope({ type: "tenant", tenantId }, async (db) => {
    const existing = await db.membership.findFirst({ where: { userId } });
    if (existing) {
      return;
    }
    await db.membership.create({
      data: { id: createId("member"), tenantId, userId, role },
    });
  });
}

export async function ensurePersonalTenant(user: { id: string; name?: string | null; email?: string | null }) {
  const existing = await findTenantIdForUser(user.id);
  if (existing) {
    return existing;
  }
  const slug = personalTenantSlug(user.id);
  const tenantId = await ensureTenant({
    slug,
    name: user.name || user.email || "Personal",
  });
  await addMembership(tenantId, user.id, "owner");
  return tenantId;
}

export async function listTenantNotes(tenantId: string): Promise<Note[]> {
  return withScope({ type: "tenant", tenantId }, async (db) => {
    const notes = await db.note.findMany({ orderBy: { createdAt: "desc" } });
    return notes.map((note) => ({
      id: String(note.id),
      tenantId: String(note.tenantId),
      title: String(note.title),
      body: String(note.body ?? ""),
      createdAt: note.createdAt instanceof Date ? note.createdAt.toISOString() : String(note.createdAt),
    }));
  });
}

export async function createTenantNote(
  tenantId: string,
  input: { title: string; body: string },
): Promise<Note> {
  return withScope({ type: "tenant", tenantId }, async (db) => {
    const note = await db.note.create({
      data: {
        id: createId("note"),
        tenantId,
        title: input.title,
        body: input.body,
      },
    });
    return {
      id: String(note.id),
      tenantId: String(note.tenantId),
      title: String(note.title),
      body: String(note.body ?? ""),
      createdAt: note.createdAt instanceof Date ? note.createdAt.toISOString() : String(note.createdAt),
    };
  });
}

export async function findActiveApiKey(
  hash: string,
): Promise<{ tenantId: string; userId: string | null } | null> {
  return withScope({ type: "api-key", hash }, async (db) => {
    const key = await db.apiKey.findFirst({ where: { hash, revokedAt: null } });
    if (!key || typeof key.tenantId !== "string") {
      return null;
    }
    return {
      tenantId: key.tenantId,
      userId: typeof key.userId === "string" ? key.userId : null,
    };
  });
}

export async function issueApiKey(tenantId: string, name: string, userId?: string | null) {
  const key = generateApiKey();
  await withScope({ type: "tenant", tenantId }, async (db) => {
    await db.apiKey.create({
      data: {
        id: createId("key"),
        tenantId,
        userId: userId ?? null,
        name,
        prefix: key.prefix,
        hash: key.hash,
      },
    });
  });
  return key;
}

export async function listApiKeys(tenantId: string) {
  return withScope({ type: "tenant", tenantId }, async (db) => {
    const keys = await db.apiKey.findMany({ where: { revokedAt: null }, orderBy: { createdAt: "desc" } });
    return keys.map((key) => ({
      id: key.id,
      name: typeof key.name === "string" ? key.name : "",
      prefix: typeof key.prefix === "string" ? key.prefix : "",
      createdAt: key.createdAt instanceof Date ? key.createdAt.toISOString() : String(key.createdAt),
    }));
  });
}

export async function revokeApiKey(tenantId: string, id: string): Promise<boolean> {
  return withScope({ type: "tenant", tenantId }, async (db) => {
    const result = (await db.apiKey.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } })) as {
      count: number;
    };
    return result.count > 0;
  });
}
