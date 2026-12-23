import { TenantScopeError } from "@/server/tenancy/errors";

const TENANT_ID = /^[a-zA-Z0-9_-]{8,64}$/;
const USER_ID = /^[A-Za-z0-9_-]{8,128}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function assertTenantId(tenantId: string): void {
  if (!TENANT_ID.test(tenantId)) {
    throw new TenantScopeError("Invalid tenant id");
  }
}

export function assertUserId(userId: string): void {
  if (!USER_ID.test(userId)) {
    throw new TenantScopeError("Invalid user id");
  }
}

export function personalTenantSlug(userId: string): string {
  assertUserId(userId);
  const compact = userId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
  return `user-${compact || "account"}`;
}

export function assertTenantSlug(slug: string): void {
  if (!SLUG.test(slug)) {
    throw new TenantScopeError("Invalid tenant slug");
  }
}
