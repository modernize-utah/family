import { ValidationError } from "@/server/tenancy/errors";

export const MU_AUTH_PASSWORD_MIN = 12;
export const MU_AUTH_PASSWORD_MAX = 128;

export type CheckPasswordContract = {
  method: string;
  fields: {
    password: { type: string; required: boolean; minLength?: number; maxLength?: number };
    userId?: { type: string; required: boolean };
    username?: { type: string; required: boolean };
  };
};

export const CHECK_PASSWORD_CONTRACT: CheckPasswordContract = {
  method: "POST",
  fields: {
    password: { type: "string", required: true, minLength: 12, maxLength: 128 },
  },
};

export function parseCheckPasswordContract(body: unknown): CheckPasswordContract {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const contract = (raw?.contract && typeof raw.contract === "object" ? raw.contract : raw) as
    | CheckPasswordContract
    | null;
  if (!contract || contract.method !== "POST" || contract.fields?.password?.type !== "string") {
    throw new ValidationError("Modernize Utah returned an unexpected password-check contract");
  }
  return contract;
}

export function assertMuAuthPassword(password: string, contract: CheckPasswordContract = CHECK_PASSWORD_CONTRACT) {
  const min = contract.fields.password.minLength ?? MU_AUTH_PASSWORD_MIN;
  const max = contract.fields.password.maxLength ?? MU_AUTH_PASSWORD_MAX;
  if (password.length < min || password.length > max) {
    throw new ValidationError(`Password must be ${min} to ${max} characters`);
  }
}
