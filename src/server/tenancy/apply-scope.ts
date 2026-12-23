import { TenantScopeError } from "@/server/tenancy/errors";
import { assertTenantId, assertTenantSlug, assertUserId } from "@/server/tenancy/tenant-id";

export type ScopeMode =
  | { type: "tenant"; tenantId: string }
  | { type: "user"; userId: string }
  | { type: "slug"; slug: string }
  | { type: "api-key"; hash: string }
  | { type: "provision"; tenantId: string };

export type ScopeArgs = {
  where?: Record<string, unknown>;
  data?: unknown;
  select?: Record<string, boolean>;
};

const CHILD_MODELS = new Set(["Note", "Membership", "ApiKey"]);

const PUBLIC_TENANT_SELECT = {
  id: true,
  slug: true,
  name: true,
} as const;

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TenantScopeError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function mergeTenantWhere(tenantId: string, where: Record<string, unknown> | undefined) {
  if (where && "tenantId" in where && where.tenantId !== tenantId) {
    throw new TenantScopeError("Query tenant does not match the active tenant");
  }
  return { AND: [where ?? {}, { tenantId }] };
}

function scopeChild(tenantId: string, operation: string, args: ScopeArgs): ScopeArgs {
  if (operation === "create") {
    const data = asRecord(args.data, "Create data");
    if (data.tenantId !== undefined && data.tenantId !== tenantId) {
      throw new TenantScopeError("Create tenant does not match the active tenant");
    }
    return { ...args, data: { ...data, tenantId } };
  }

  if (operation === "update" || operation === "delete" || operation === "upsert") {
    throw new TenantScopeError(
      "Use updateMany or deleteMany so the tenant filter cannot be dropped",
    );
  }

  return { ...args, where: mergeTenantWhere(tenantId, args.where) };
}

export function applyScope(
  mode: ScopeMode,
  model: string,
  operation: string,
  args: ScopeArgs = {},
): ScopeArgs {
  if (operation === "findUnique" || operation === "findUniqueOrThrow") {
    throw new TenantScopeError(
      "findUnique cannot take a tenant filter. Use findFirst or updateMany.",
    );
  }

  if (mode.type === "tenant") {
    assertTenantId(mode.tenantId);
    if (model === "Tenant") {
      if (operation === "create" || operation === "createMany") {
        throw new TenantScopeError("Provision a tenant with the provision scope");
      }
      if (operation === "update" || operation === "delete" || operation === "upsert") {
        throw new TenantScopeError("Use updateMany for tenant records");
      }
      return {
        ...args,
        where: { AND: [args.where ?? {}, { id: mode.tenantId }] },
      };
    }
    if (!CHILD_MODELS.has(model)) {
      throw new TenantScopeError(`Model ${model} is not tenant scoped`);
    }
    return scopeChild(mode.tenantId, operation, args);
  }

  if (mode.type === "user") {
    assertUserId(mode.userId);
    const readsMembership = model === "Membership" && (operation === "findFirst" || operation === "findMany");
    if (!readsMembership) {
      throw new TenantScopeError("User lookup can only read memberships");
    }
    const where = args.where ?? {};
    if ("userId" in where && where.userId !== mode.userId) {
      throw new TenantScopeError("Query user does not match the active user");
    }
    return { ...args, where: { AND: [where, { userId: mode.userId }] } };
  }

  if (mode.type === "slug") {
    assertTenantSlug(mode.slug);
    if (model !== "Tenant" || operation !== "findFirst") {
      throw new TenantScopeError("Public tenant lookup can only read a tenant by slug");
    }
    return {
      ...args,
      where: { AND: [args.where ?? {}, { slug: mode.slug }] },
      select: { ...PUBLIC_TENANT_SELECT },
    };
  }

  if (mode.type === "api-key") {
    if (!/^[a-f0-9]{64}$/.test(mode.hash)) {
      throw new TenantScopeError("Invalid API key hash");
    }
    if (model !== "ApiKey" || operation !== "findFirst") {
      throw new TenantScopeError("API key lookup can only read an API key");
    }
    return {
      ...args,
      where: { AND: [args.where ?? {}, { hash: mode.hash, revokedAt: null }] },
    };
  }

  assertTenantId(mode.tenantId);
  if (model !== "Tenant" || operation !== "create") {
    throw new TenantScopeError("Provisioning can only create a tenant");
  }
  const data = asRecord(args.data, "Create data");
  if (data.id !== mode.tenantId) {
    throw new TenantScopeError("Provisioned tenant does not match the active scope");
  }
  return { ...args, data };
}
