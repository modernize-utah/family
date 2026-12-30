export const ADDRESS_LABEL_MAX = 40;
export const ADDRESS_LINE_MAX = 120;
export const ADDRESS_CITY_MAX = 80;
export const ADDRESS_REGION_MAX = 80;
export const ADDRESS_POSTAL_MAX = 20;
export const ADDRESS_COUNTRY_MAX = 80;
export const ADDRESS_MAX_PER_PERSON = 10;

export const ADDRESS_LABELS = ["Home", "Work", "School", "Mailing", "Other"] as const;

export type AddressPerson = {
  personId: string;
  name: string;
};

export type Address = {
  id: string;
  personId: string;
  label: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  isPrimary: boolean;
  people: AddressPerson[];
  createdAt: string;
  updatedAt: string;
};

export type AddressInput = {
  addressId?: string;
  label?: string;
  line1?: string;
  line2?: string | null;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
  isPrimary?: boolean;
  personIds?: string[];
};

export type AddressDraft = {
  label: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  isPrimary: boolean;
};

export class AddressInputError extends Error {}

function trimRequired(value: string | undefined, max: number, label: string): string {
  const next = value?.trim() ?? "";
  if (!next) {
    throw new AddressInputError(`${label} is required`);
  }
  if (next.length > max) {
    throw new AddressInputError(`${label} must be ${max} characters or fewer`);
  }
  return next;
}

function trimOptional(value: string | null | undefined, max: number, label: string): string {
  const next = value?.trim() ?? "";
  if (next.length > max) {
    throw new AddressInputError(`${label} must be ${max} characters or fewer`);
  }
  return next;
}

export function normalizeAddress(input: AddressInput, current?: AddressDraft): AddressDraft {
  return {
    label: trimRequired(input.label ?? current?.label, ADDRESS_LABEL_MAX, "Label"),
    line1: trimRequired(input.line1 ?? current?.line1, ADDRESS_LINE_MAX, "Street address"),
    line2: trimOptional(input.line2 === undefined ? current?.line2 : input.line2, ADDRESS_LINE_MAX, "Address line 2"),
    city: trimRequired(input.city ?? current?.city, ADDRESS_CITY_MAX, "City"),
    region: trimRequired(input.region ?? current?.region, ADDRESS_REGION_MAX, "State or province"),
    postalCode: trimRequired(input.postalCode ?? current?.postalCode, ADDRESS_POSTAL_MAX, "Postal code"),
    country: trimRequired(input.country ?? current?.country, ADDRESS_COUNTRY_MAX, "Country"),
    isPrimary: input.isPrimary ?? current?.isPrimary ?? false,
  };
}

export function formatAddress(address: Pick<Address, "line1" | "line2" | "city" | "region" | "postalCode" | "country">): string {
  const cityLine = [address.city, address.region, address.postalCode].filter(Boolean).join(", ");
  return [address.line1, address.line2, cityLine, address.country].filter(Boolean).join("\n");
}
