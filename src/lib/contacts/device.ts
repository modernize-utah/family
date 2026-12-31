import type { RawContact } from "@/lib/contacts/types";

type PickedAddress = { addressLine?: string[]; city?: string; region?: string; postalCode?: string; country?: string };
export type PickedContact = { name?: string[]; email?: string[]; tel?: string[]; address?: PickedAddress[] };
type ContactsManager = {
  getProperties: () => Promise<string[]>;
  select: (properties: string[], options: { multiple: boolean }) => Promise<PickedContact[]>;
};

const manager = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { contacts?: ContactsManager }).contacts);

export const canPickDeviceContacts = () => typeof manager()?.select === "function";

export function fromPickedContacts(picked: PickedContact[]): RawContact[] {
  return picked.map((c) => ({
    fullName: c.name?.[0] ?? "",
    emails: c.email ?? [],
    phones: c.tel ?? [],
    addresses: (c.address ?? []).map((a) => ({
      line1: a.addressLine?.[0] ?? "",
      line2: (a.addressLine ?? []).slice(1).join(", "),
      city: a.city ?? "",
      region: a.region ?? "",
      postalCode: a.postalCode ?? "",
      country: a.country ?? "",
    })),
  }));
}

export async function pickDeviceContacts(): Promise<RawContact[]> {
  const contacts = manager();
  if (!contacts) return [];
  const available = await contacts.getProperties();
  const wanted = ["name", "email", "tel", "address"].filter((p) => available.includes(p));
  return fromPickedContacts(await contacts.select(wanted, { multiple: true }));
}
