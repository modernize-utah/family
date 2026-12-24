import { ValidationError } from "@/server/tenancy/errors";

export type CreateChildContract = {
  method: string;
  fields: {
    username: { type: string; required: boolean };
    password: { type: string; required: boolean; minLength?: number; maxLength?: number };
    parentAccountEmail: { type: string; required: boolean };
    firstName: { type: string; required: boolean };
    lastName: { type: string; required: boolean };
    allowOauth?: { type: string; required: boolean; default?: boolean };
    childAccountEmail?: { type: string; required: boolean; requiredWhen?: { allowOauth: boolean } };
  };
};

export type CreateChildOnMuAuthInput = {
  username: string;
  password: string;
  parentAccountEmail: string;
  firstName: string;
  lastName: string;
  allowOauth?: boolean;
  childAccountEmail?: string;
};

export type CreatedMuAuthChild = {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  allowOauth: boolean;
  childAccountEmail: string | null;
};

const USERNAME = /^[a-z0-9._]{3,30}$/;

export function normalizeChildUsername(value: string | undefined, fallback: string): string {
  const username = (value || fallback).trim().toLowerCase().replace(/-/g, ".");
  if (!USERNAME.test(username)) {
    throw new ValidationError("Username must be 3 to 30 letters, numbers, dots, or underscores");
  }
  return username;
}

export function assertCreateChildInput(contract: CreateChildContract, input: CreateChildOnMuAuthInput) {
  const passwordMin = contract.fields.password.minLength ?? 12;
  const passwordMax = contract.fields.password.maxLength ?? 128;
  if (input.password.length < passwordMin || input.password.length > passwordMax) {
    throw new ValidationError(`Password must be ${passwordMin} to ${passwordMax} characters`);
  }
  if (contract.fields.childAccountEmail?.requiredWhen?.allowOauth && input.allowOauth && !input.childAccountEmail) {
    throw new ValidationError("Child account email is required when OAuth is allowed");
  }
}
