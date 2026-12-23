import { randomBytes } from "node:crypto";
import { applyScope, type ScopeMode } from "@/server/tenancy/apply-scope";
import { getPrisma } from "@/server/db/client";

export function createId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("base64url")}`;
}

type Row = {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  title: string;
  body: string;
  createdAt: Date;
  hash: string;
  userId?: string;
  role?: string;
  prefix?: string;
  revokedAt?: Date | null;
};

export type ScopedClient = {
  $executeRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
  tenant: {
    findFirst: (args?: object) => Promise<Row | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<Row>;
    updateMany: (args: { where?: object; data: Record<string, unknown> }) => Promise<unknown>;
  };
  note: {
    findMany: (args?: object) => Promise<Row[]>;
    create: (args: { data: Record<string, unknown> }) => Promise<Row>;
  };
  apiKey: {
    findFirst: (args?: object) => Promise<Row | null>;
    findMany: (args?: object) => Promise<Row[]>;
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
    updateMany: (args: { where?: object; data: Record<string, unknown> }) => Promise<unknown>;
  };
  membership: {
    findFirst: (args?: object) => Promise<Row | null>;
    findMany: (args?: object) => Promise<Row[]>;
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
  };
};

async function applySessionSettings(tx: ScopedClient, mode: ScopeMode) {
  if (mode.type === "tenant") {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${mode.tenantId}, true)`;
    return;
  }
  if (mode.type === "user") {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${mode.userId}, true)`;
    return;
  }
  if (mode.type === "slug") {
    await tx.$executeRaw`SELECT set_config('app.tenant_slug', ${mode.slug}, true)`;
    return;
  }
  if (mode.type === "api-key") {
    await tx.$executeRaw`SELECT set_config('app.api_key_hash', ${mode.hash}, true)`;
    return;
  }
  await tx.$executeRaw`SELECT set_config('app.tenant_id', ${mode.tenantId}, true)`;
}

export async function withScope<T>(mode: ScopeMode, run: (db: ScopedClient) => Promise<T>): Promise<T> {
  const prisma = getPrisma().$extends({
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: {
          model: string;
          operation: string;
          args: unknown;
          query: (args: unknown) => Promise<unknown>;
        }) {
          return query(applyScope(mode, model, operation, (args ?? {}) as never));
        },
      },
    },
  });

  return prisma.$transaction(async (tx) => {
    const db = tx as unknown as ScopedClient;
    await applySessionSettings(db, mode);
    return run(db);
  });
}
