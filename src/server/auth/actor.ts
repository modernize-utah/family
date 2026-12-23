export type Actor = {
  tenantId: string;
  userId: string | null;
  method: "api-key" | "jwt" | "session";
};
