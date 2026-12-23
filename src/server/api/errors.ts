import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TenantScopeError,
  ValidationError,
} from "@/server/tenancy/errors";

export function apiError(error: unknown): { status: 400 | 403 | 404 | 409; body: { error: string } } | null {
  if (error instanceof ValidationError) {
    return { status: 400, body: { error: error.message } };
  }
  if (error instanceof ForbiddenError || error instanceof TenantScopeError) {
    return { status: 403, body: { error: error.message } };
  }
  if (error instanceof NotFoundError) {
    return { status: 404, body: { error: error.message } };
  }
  if (error instanceof ConflictError) {
    return { status: 409, body: { error: error.message } };
  }
  return null;
}
