export type Actor = {
  tenantId: string;
  userId: string | null;
  method: "api-key" | "jwt" | "oauth" | "session" | "mobile";
  /** The MobileSession behind a mobile actor. */
  mobileSessionId?: string;
  signedInUserId?: string | null;
  actingPersonId?: string | null;
  actingUserId?: string | null;
};

export function signedInUserId(actor: Actor): string | null {
  return actor.signedInUserId ?? actor.userId;
}

export function isProxying(actor: Actor): boolean {
  return Boolean(actor.actingPersonId);
}
