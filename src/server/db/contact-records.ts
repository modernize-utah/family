import type { Address, AddressDraft, AddressPerson } from "@/lib/addresses";
import { householdName } from "@/lib/person-name";
import { asBoolean, asIso, asString } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { createId, withScope } from "@/server/db/scoped";

type Row = Record<string, unknown>;

function addressScope(userId: string, familyId?: string) {
  return familyId ? { type: "family" as const, familyId, userId } : { type: "user" as const, userId };
}

function addressFields(draft: AddressDraft) {
  return {
    label: draft.label,
    line1: draft.line1,
    line2: draft.line2,
    city: draft.city,
    region: draft.region,
    postalCode: draft.postalCode,
    country: draft.country,
  };
}

async function peopleForAddresses(
  db: {
    personAddress: { findMany: (args?: object) => Promise<Row[]> };
    person: { findFirst?: (args?: object) => Promise<Row | null>; findMany?: (args?: object) => Promise<Row[]> };
  },
  addressIds: string[],
): Promise<Map<string, AddressPerson[]>> {
  const people = new Map<string, AddressPerson[]>();
  if (addressIds.length === 0) {
    return people;
  }
  const links = await db.personAddress.findMany({ where: { addressId: { in: addressIds } } });
  const personIds = [...new Set(links.map((link) => asString(link.personId)).filter(Boolean))];
  const personRows =
    personIds.length && db.person.findMany
      ? await db.person.findMany({ where: { id: { in: personIds } } })
      : await Promise.all(personIds.map(async (personId) => db.person.findFirst?.({ where: { id: personId } }) ?? null));
  const peopleById = new Map(
    personRows.filter((row): row is Row => Boolean(row)).map((row) => [asString(row.id), row]),
  );
  for (const link of links) {
    const addressId = asString(link.addressId);
    const personId = asString(link.personId);
    const person = peopleById.get(personId) ?? null;
    const name = householdName(person ? mapPerson(person) : null);
    const current = people.get(addressId) ?? [];
    current.push({ personId, name });
    people.set(addressId, current);
  }
  return people;
}

function mapLinkedAddress(row: Row, personId: string, isPrimary: boolean, people: AddressPerson[]): Address {
  return {
    id: asString(row.id),
    personId,
    label: asString(row.label),
    line1: asString(row.line1),
    line2: asString(row.line2),
    city: asString(row.city),
    region: asString(row.region),
    postalCode: asString(row.postalCode),
    country: asString(row.country),
    isPrimary,
    people,
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

export async function loadAddressesByPerson(
  db: {
    personAddress: { findMany: (args?: object) => Promise<Row[]> };
    address: { findMany: (args?: object) => Promise<Row[]> };
    person: { findFirst?: (args?: object) => Promise<Row | null>; findMany?: (args?: object) => Promise<Row[]> };
  },
  personIds: string[],
): Promise<Map<string, Address[]>> {
  const addresses = new Map<string, Address[]>();
  if (personIds.length === 0) {
    return addresses;
  }
  const links = await db.personAddress.findMany({ where: { personId: { in: personIds } } });
  const addressIds = [...new Set(links.map((link) => asString(link.addressId)))];
  if (addressIds.length === 0) {
    return addresses;
  }
  const rows = await db.address.findMany({ where: { id: { in: addressIds } } });
  const byId = new Map(rows.map((row) => [asString(row.id), row]));
  const occupants = await peopleForAddresses(db, addressIds);
  for (const link of links) {
    const personId = asString(link.personId);
    const addressId = asString(link.addressId);
    const row = byId.get(addressId);
    if (!row) continue;
    const current = addresses.get(personId) ?? [];
    current.push(mapLinkedAddress(row, personId, asBoolean(link.isPrimary), occupants.get(addressId) ?? []));
    addresses.set(personId, current);
  }
  for (const [personId, list] of addresses) {
    addresses.set(
      personId,
      list.sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary) || left.label.localeCompare(right.label)),
    );
  }
  return addresses;
}

export async function loadPersonAddresses(
  db: {
    personAddress: { findMany: (args?: object) => Promise<Row[]> };
    address: { findMany: (args?: object) => Promise<Row[]> };
    person: { findFirst: (args?: object) => Promise<Row | null> };
  },
  personId: string,
): Promise<Address[]> {
  const links = await db.personAddress.findMany({ where: { personId } });
  const addressIds = links.map((link) => asString(link.addressId));
  if (addressIds.length === 0) {
    return [];
  }
  const rows = await db.address.findMany({ where: { id: { in: addressIds } } });
  const byId = new Map(rows.map((row) => [asString(row.id), row]));
  const people = await peopleForAddresses(db, addressIds);
  return links
    .map((link) => {
      const addressId = asString(link.addressId);
      const row = byId.get(addressId);
      if (!row) {
        return null;
      }
      return mapLinkedAddress(row, personId, asBoolean(link.isPrimary), people.get(addressId) ?? []);
    })
    .filter((address): address is Address => Boolean(address))
    .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary) || left.label.localeCompare(right.label));
}

export async function listAddresses(
  userId: string,
  personId: string,
  familyId?: string,
): Promise<Address[]> {
  return withScope(addressScope(userId, familyId), async (db) => loadPersonAddresses(db, personId));
}

export async function listFamilyAddresses(userId: string, familyId: string, personIds: string[]): Promise<Address[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    if (personIds.length === 0) {
      return [];
    }
    const links = await db.personAddress.findMany({ where: { personId: { in: personIds } } });
    const addressIds = [...new Set(links.map((link) => asString(link.addressId)))];
    if (addressIds.length === 0) {
      return [];
    }
    const rows = await db.address.findMany({ where: { id: { in: addressIds } } });
    const people = await peopleForAddresses(db, addressIds);
    return rows
      .map((row) => {
        const addressId = asString(row.id);
        const occupants = people.get(addressId) ?? [];
        return mapLinkedAddress(row, occupants[0]?.personId ?? "", false, occupants);
      })
      .sort((left, right) => left.label.localeCompare(right.label) || left.line1.localeCompare(right.line1));
  });
}

export async function findAddress(
  userId: string,
  addressId: string,
  familyId?: string,
  personId?: string,
): Promise<Address | null> {
  return withScope(addressScope(userId, familyId), async (db) => {
    const row = await db.address.findFirst({ where: { id: addressId } });
    if (!row) {
      return null;
    }
    const people = (await peopleForAddresses(db, [addressId])).get(addressId) ?? [];
    if (personId) {
      const link = await db.personAddress.findFirst({ where: { addressId, personId } });
      if (!link) {
        return null;
      }
      return mapLinkedAddress(row, personId, asBoolean(link.isPrimary), people);
    }
    return mapLinkedAddress(row, people[0]?.personId ?? "", false, people);
  });
}

async function setPrimaryLink(
  db: { personAddress: { updateMany: (args: { where?: object; data: Record<string, unknown> }) => Promise<unknown> } },
  personId: string,
  addressId: string,
  isPrimary: boolean,
) {
  if (isPrimary) {
    await db.personAddress.updateMany({
      where: { personId, isPrimary: true },
      data: { isPrimary: false, updatedAt: new Date() },
    });
  }
  await db.personAddress.updateMany({
    where: { personId, addressId },
    data: { isPrimary, updatedAt: new Date() },
  });
}

async function ensurePersonLink(
  db: {
    personAddress: {
      findFirst: (args?: object) => Promise<Row | null>;
      create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
    };
  },
  personId: string,
  addressId: string,
  isPrimary: boolean,
) {
  const existing = await db.personAddress.findFirst({ where: { personId, addressId } });
  if (existing) {
    return;
  }
  await db.personAddress.create({
    data: {
      id: createId("pad"),
      personId,
      addressId,
      isPrimary,
      updatedAt: new Date(),
    },
  });
}

export async function createAddress(
  userId: string,
  personId: string,
  draft: AddressDraft,
  familyId?: string,
  personIds: string[] = [],
): Promise<Address> {
  const id = createId("addr");
  await withScope(addressScope(userId, familyId), async (db) => {
    await db.address.create({
      data: { id, ...addressFields(draft), updatedAt: new Date() },
    });
    const occupants = [...new Set([personId, ...personIds])];
    for (const occupantId of occupants) {
      const existingCount = (await db.personAddress.findMany({ where: { personId: occupantId } })).length;
      const makePrimary = occupantId === personId ? draft.isPrimary : existingCount === 0;
      if (makePrimary) {
        await db.personAddress.updateMany({
          where: { personId: occupantId, isPrimary: true },
          data: { isPrimary: false, updatedAt: new Date() },
        });
      }
      await ensurePersonLink(db, occupantId, id, makePrimary);
    }
  });
  const created = await findAddress(userId, id, familyId, personId);
  if (!created) {
    throw new Error("Address was not saved");
  }
  return created;
}

export async function linkAddress(
  userId: string,
  personId: string,
  addressId: string,
  isPrimary: boolean,
  familyId?: string,
  personIds: string[] = [],
): Promise<Address | null> {
  const existing = await findAddress(userId, addressId, familyId);
  if (!existing) {
    return null;
  }
  await withScope(addressScope(userId, familyId), async (db) => {
    const occupants = [...new Set([personId, ...personIds])];
    for (const occupantId of occupants) {
      const existingCount = (await db.personAddress.findMany({ where: { personId: occupantId } })).length;
      if (occupantId !== personId && existingCount >= 10) {
        continue;
      }
      const makePrimary = occupantId === personId ? isPrimary : existingCount === 0;
      if (makePrimary) {
        await db.personAddress.updateMany({
          where: { personId: occupantId, isPrimary: true },
          data: { isPrimary: false, updatedAt: new Date() },
        });
      }
      await ensurePersonLink(db, occupantId, addressId, makePrimary);
      if (makePrimary) {
        await setPrimaryLink(db, occupantId, addressId, true);
      }
    }
  });
  return findAddress(userId, addressId, familyId, personId);
}

export async function updateAddress(
  userId: string,
  personId: string,
  addressId: string,
  draft: AddressDraft,
  familyId?: string,
  personIds?: string[],
): Promise<Address | null> {
  return withScope(addressScope(userId, familyId), async (db) => {
    const current = await db.personAddress.findFirst({ where: { addressId, personId } });
    if (!current) {
      return null;
    }
    await db.address.updateMany({
      where: { id: addressId },
      data: { ...addressFields(draft), updatedAt: new Date() },
    });
    await setPrimaryLink(db, personId, addressId, draft.isPrimary);
    if (personIds) {
      const occupants = [...new Set([personId, ...personIds])];
      const links = await db.personAddress.findMany({ where: { addressId } });
      for (const link of links) {
        const occupantId = asString(link.personId);
        if (!occupants.includes(occupantId)) {
          const wasPrimary = asBoolean(link.isPrimary);
          await db.personAddress.deleteMany({ where: { addressId, personId: occupantId } });
          if (wasPrimary) {
            const remaining = await db.personAddress.findMany({
              where: { personId: occupantId },
              orderBy: { createdAt: "asc" },
            });
            if (remaining.length > 0 && !remaining.some((row) => asBoolean(row.isPrimary))) {
              await db.personAddress.updateMany({
                where: { id: asString(remaining[0]?.id) },
                data: { isPrimary: true, updatedAt: new Date() },
              });
            }
          }
        }
      }
      for (const occupantId of occupants) {
        await ensurePersonLink(db, occupantId, addressId, false);
      }
    }
    const row = await db.address.findFirst({ where: { id: addressId } });
    if (!row) {
      return null;
    }
    const people = (await peopleForAddresses(db, [addressId])).get(addressId) ?? [];
    const link = await db.personAddress.findFirst({ where: { addressId, personId } });
    return mapLinkedAddress(row, personId, asBoolean(link?.isPrimary), people);
  });
}

export async function deleteAddress(
  userId: string,
  personId: string,
  addressId: string,
  familyId?: string,
): Promise<boolean> {
  return withScope(addressScope(userId, familyId), async (db) => {
    const current = await db.personAddress.findFirst({ where: { addressId, personId } });
    if (!current) {
      return false;
    }
    await db.personAddress.deleteMany({ where: { addressId, personId } });
    const remaining = await db.personAddress.findMany({ where: { addressId } });
    if (remaining.length === 0) {
      await db.address.deleteMany({ where: { id: addressId } });
    }
    return true;
  });
}

export async function promotePrimaryAddress(
  userId: string,
  personId: string,
  familyId?: string,
): Promise<void> {
  await withScope(addressScope(userId, familyId), async (db) => {
    const remaining = await db.personAddress.findMany({
      where: { personId },
      orderBy: { createdAt: "asc" },
    });
    if (remaining.length === 0 || remaining.some((row) => asBoolean(row.isPrimary))) {
      return;
    }
    await db.personAddress.updateMany({
      where: { id: asString(remaining[0]?.id) },
      data: { isPrimary: true, updatedAt: new Date() },
    });
  });
}

