import { createId, withScope } from "@/server/db/scoped";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import {
  BUILTIN_FIELD_KEYS,
  defaultVisibilityFor,
  isValueKind,
  type BuiltinFieldKey,
  type ValueKind,
  type Visibility,
} from "@/server/privacy/constants";
import { newTokenNonce } from "@/server/privacy/crypto";

export type VisibilityMap = Record<BuiltinFieldKey, Visibility>;

export type CustomFieldRecord = {
  id: string;
  personId: string;
  templateId: string | null;
  label: string;
  valueKind: ValueKind;
  visibility: Visibility;
  secret: boolean;
  valueText: string;
  valueCipher: string;
  tokenNonce: string;
  createdAt: string;
  updatedAt: string;
};

export type CustomFieldTemplateRecord = {
  id: string;
  familyId: string;
  createdByPersonId: string;
  label: string;
  valueKind: ValueKind;
  visibility: Visibility;
  secret: boolean;
};

export type PinRecord = {
  id: string;
  personId: string;
  pinHash: string;
  failedAttempts: number;
  lockedUntil: string | null;
};

function mapValueKind(value: unknown): ValueKind {
  const kind = asString(value, "short");
  return isValueKind(kind) ? kind : "short";
}

function mapField(row: Record<string, unknown>): CustomFieldRecord {
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    templateId: asStringOrNull(row.templateId),
    label: asString(row.label),
    valueKind: mapValueKind(row.valueKind),
    visibility: (asString(row.visibility, "immediate") as Visibility) || "immediate",
    secret: asBoolean(row.secret),
    valueText: asString(row.valueText),
    valueCipher: asString(row.valueCipher),
    tokenNonce: asString(row.tokenNonce),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function mapTemplate(row: Record<string, unknown>): CustomFieldTemplateRecord {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    createdByPersonId: asString(row.createdByPersonId),
    label: asString(row.label),
    valueKind: mapValueKind(row.valueKind),
    visibility: (asString(row.visibility, "immediate") as Visibility) || "immediate",
    secret: asBoolean(row.secret),
  };
}

export async function ensureDefaultVisibilities(userId: string, personId: string): Promise<VisibilityMap> {
  return withScope({ type: "user", userId }, async (db) => {
    const existing = await db.personFieldVisibility.findMany({ where: { personId } });
    const have = new Set(existing.map((row) => asString(row.fieldKey)));
    for (const fieldKey of BUILTIN_FIELD_KEYS) {
      if (have.has(fieldKey)) {
        continue;
      }
      await db.personFieldVisibility.create({
        data: {
          id: createId("pfv"),
          personId,
          fieldKey,
          visibility: defaultVisibilityFor(fieldKey),
          updatedAt: new Date(),
        },
      });
    }
    const rows = await db.personFieldVisibility.findMany({ where: { personId } });
    const map = {} as VisibilityMap;
    for (const key of BUILTIN_FIELD_KEYS) {
      map[key] = defaultVisibilityFor(key);
    }
    for (const row of rows) {
      const key = asString(row.fieldKey);
      if ((BUILTIN_FIELD_KEYS as readonly string[]).includes(key)) {
        map[key as BuiltinFieldKey] = asString(row.visibility, defaultVisibilityFor(key)) as Visibility;
      }
    }
    return map;
  });
}

/** Chosen profile colors for the given people. */
export async function listProfileColors(userId: string, personIds: string[]): Promise<Map<string, string>> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.person.findMany({
      where: { id: { in: personIds }, profileColor: { not: null } },
      select: { id: true, profileColor: true },
    });
    return new Map(rows.map((row) => [asString(row.id), asString(row.profileColor)]));
  });
}

/** Stored profile images for the given people, with each image's visibility setting. */
export async function listProfileImages(
  userId: string,
  personIds: string[],
): Promise<Array<{ personId: string; image: string; visibility: Visibility }>> {
  return withScope({ type: "user", userId }, async (db) => {
    const people = await db.person.findMany({
      where: { id: { in: personIds }, userId: { not: null } },
      select: { id: true, userId: true },
    });
    if (people.length === 0) {
      return [];
    }
    const profiles = await db.profile.findMany({
      where: { userId: { in: people.map((row) => asString(row.userId)) }, image: { not: null } },
      select: { userId: true, image: true },
    });
    const imageByUser = new Map(profiles.map((row) => [asString(row.userId), asString(row.image)]));
    const withImages = people
      .map((row) => ({ personId: asString(row.id), image: imageByUser.get(asString(row.userId)) ?? "" }))
      .filter((row) => row.image);
    if (withImages.length === 0) {
      return [];
    }
    const settings = await db.personFieldVisibility.findMany({
      where: { personId: { in: withImages.map((row) => row.personId) }, fieldKey: "image" },
      select: { personId: true, visibility: true },
    });
    const fallback = defaultVisibilityFor("image");
    const visibilityByPerson = new Map(
      settings.map((row) => [asString(row.personId), asString(row.visibility, fallback) as Visibility]),
    );
    return withImages.map((row) => ({ ...row, visibility: visibilityByPerson.get(row.personId) ?? fallback }));
  });
}

export async function listVisibilities(userId: string, personId: string): Promise<VisibilityMap> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.personFieldVisibility.findMany({ where: { personId } });
    const map = {} as VisibilityMap;
    for (const key of BUILTIN_FIELD_KEYS) {
      map[key] = defaultVisibilityFor(key);
    }
    for (const row of rows) {
      const key = asString(row.fieldKey);
      if ((BUILTIN_FIELD_KEYS as readonly string[]).includes(key)) {
        map[key as BuiltinFieldKey] = asString(row.visibility, defaultVisibilityFor(key)) as Visibility;
      }
    }
    return map;
  });
}

export async function listVisibilitiesPublic(slug: string, personId: string): Promise<VisibilityMap> {
  return withScope({ type: "public-profile", slug }, async (db) => {
    const rows = await db.personFieldVisibility.findMany({ where: { personId } });
    const map = {} as VisibilityMap;
    for (const key of BUILTIN_FIELD_KEYS) {
      map[key] = defaultVisibilityFor(key);
    }
    for (const row of rows) {
      const key = asString(row.fieldKey);
      if ((BUILTIN_FIELD_KEYS as readonly string[]).includes(key)) {
        map[key as BuiltinFieldKey] = asString(row.visibility, defaultVisibilityFor(key)) as Visibility;
      }
    }
    return map;
  });
}

export async function updateVisibilities(
  userId: string,
  personId: string,
  patch: Partial<Record<BuiltinFieldKey, Visibility>>,
): Promise<VisibilityMap> {
  await ensureDefaultVisibilities(userId, personId);
  return withScope({ type: "user", userId }, async (db) => {
    for (const [fieldKey, visibility] of Object.entries(patch)) {
      if (!visibility) {
        continue;
      }
      await db.personFieldVisibility.updateMany({
        where: { personId, fieldKey },
        data: { visibility },
      });
    }
    const rows = await db.personFieldVisibility.findMany({ where: { personId } });
    const map = {} as VisibilityMap;
    for (const key of BUILTIN_FIELD_KEYS) {
      map[key] = defaultVisibilityFor(key);
    }
    for (const row of rows) {
      const key = asString(row.fieldKey);
      if ((BUILTIN_FIELD_KEYS as readonly string[]).includes(key)) {
        map[key as BuiltinFieldKey] = asString(row.visibility, defaultVisibilityFor(key)) as Visibility;
      }
    }
    return map;
  });
}

export async function listCustomFields(userId: string, personId: string): Promise<CustomFieldRecord[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.customField.findMany({ where: { personId }, orderBy: { createdAt: "asc" } });
    return rows.map(mapField);
  });
}

export async function listPublicCustomFields(slug: string, personId: string): Promise<CustomFieldRecord[]> {
  return withScope({ type: "public-profile", slug }, async (db) => {
    const rows = await db.customField.findMany({
      where: { personId, visibility: "public", secret: false },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapField);
  });
}

export async function findCustomField(userId: string, fieldId: string): Promise<CustomFieldRecord | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.customField.findFirst({ where: { id: fieldId } });
    return row ? mapField(row) : null;
  });
}

export async function createCustomField(
  userId: string,
  input: {
    personId: string;
    templateId?: string | null;
    label: string;
    valueKind: ValueKind;
    visibility: Visibility;
    secret: boolean;
    valueText: string;
    valueCipher: string;
  },
): Promise<CustomFieldRecord> {
  return withScope({ type: "user", userId }, async (db) => {
    const created = await db.customField.create({
      data: {
        id: createId("cfield"),
        personId: input.personId,
        templateId: input.templateId ?? null,
        label: input.label,
        valueKind: input.valueKind,
        visibility: input.visibility,
        secret: input.secret,
        valueText: input.secret ? "" : input.valueText,
        valueCipher: input.secret ? input.valueCipher : "",
        tokenNonce: newTokenNonce(),
        updatedAt: new Date(),
      },
    });
    return mapField(created);
  });
}

export async function updateCustomField(
  userId: string,
  fieldId: string,
  data: Record<string, unknown>,
): Promise<CustomFieldRecord | null> {
  return withScope({ type: "user", userId }, async (db) => {
    await db.customField.updateMany({
      where: { id: fieldId },
      data: { ...data, tokenNonce: newTokenNonce() },
    });
    const row = await db.customField.findFirst({ where: { id: fieldId } });
    return row ? mapField(row) : null;
  });
}

export async function deleteCustomField(userId: string, fieldId: string): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    await db.secretAccessEvent.deleteMany({ where: { fieldId } });
    await db.customField.deleteMany({ where: { id: fieldId } });
  });
}

export async function listTemplates(userId: string, familyId: string): Promise<CustomFieldTemplateRecord[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.customFieldTemplate.findMany({ where: { familyId }, orderBy: { createdAt: "asc" } });
    return rows.map(mapTemplate);
  });
}

export async function createTemplate(
  userId: string,
  input: {
    familyId: string;
    createdByPersonId: string;
    label: string;
    valueKind: ValueKind;
    visibility: Visibility;
    secret: boolean;
  },
): Promise<CustomFieldTemplateRecord> {
  return withScope({ type: "family", familyId: input.familyId, userId }, async (db) => {
    const created = await db.customFieldTemplate.create({
      data: {
        id: createId("cftpl"),
        familyId: input.familyId,
        createdByPersonId: input.createdByPersonId,
        label: input.label,
        valueKind: input.valueKind,
        visibility: input.visibility,
        secret: input.secret,
        updatedAt: new Date(),
      },
    });
    return mapTemplate(created);
  });
}

export async function findTemplate(userId: string, familyId: string, templateId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.customFieldTemplate.findFirst({ where: { id: templateId, familyId } });
    return row ? mapTemplate(row) : null;
  });
}

export async function updateTemplate(
  userId: string,
  familyId: string,
  templateId: string,
  data: Record<string, unknown>,
): Promise<CustomFieldTemplateRecord | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await db.customFieldTemplate.findFirst({ where: { id: templateId, familyId } });
    const kindChanged = typeof data.valueKind === "string" && asString(current?.valueKind, "short") !== data.valueKind;
    await db.customFieldTemplate.updateMany({ where: { id: templateId, familyId }, data });
    await db.customField.updateMany({
      where: { templateId },
      data: {
        ...(typeof data.label === "string" ? { label: data.label } : {}),
        ...(typeof data.valueKind === "string" ? { valueKind: data.valueKind } : {}),
        ...(typeof data.visibility === "string" ? { visibility: data.visibility } : {}),
        ...(typeof data.secret === "boolean" ? { secret: data.secret } : {}),
        ...(kindChanged ? { valueText: "", valueCipher: "" } : {}),
        tokenNonce: newTokenNonce(),
      },
    });
    const row = await db.customFieldTemplate.findFirst({ where: { id: templateId, familyId } });
    return row ? mapTemplate(row) : null;
  });
}

export async function deleteTemplate(userId: string, familyId: string, templateId: string): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const fields = await db.customField.findMany({ where: { templateId } });
    for (const field of fields) {
      await db.secretAccessEvent.deleteMany({ where: { fieldId: asString(field.id) } });
    }
    await db.customField.deleteMany({ where: { templateId } });
    await db.customFieldTemplate.deleteMany({ where: { id: templateId, familyId } });
  });
}

export async function findPin(userId: string, personId: string): Promise<PinRecord | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.personSecretPin.findFirst({ where: { personId } });
    if (!row) {
      return null;
    }
    return {
      id: asString(row.id),
      personId: asString(row.personId),
      pinHash: asString(row.pinHash),
      failedAttempts: typeof row.failedAttempts === "number" ? row.failedAttempts : 0,
      lockedUntil: asIso(row.lockedUntil),
    };
  });
}

export async function upsertPin(userId: string, personId: string, pinHash: string): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    const existing = await db.personSecretPin.findFirst({ where: { personId } });
    if (existing) {
      await db.personSecretPin.updateMany({
        where: { personId },
        data: { pinHash, failedAttempts: 0, lockedUntil: null },
      });
      return;
    }
    await db.personSecretPin.create({
      data: {
        id: createId("pin"),
        personId,
        pinHash,
        failedAttempts: 0,
        updatedAt: new Date(),
      },
    });
  });
}

export async function updatePinAttempts(
  userId: string,
  personId: string,
  failedAttempts: number,
  lockedUntil: Date | null,
): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    await db.personSecretPin.updateMany({
      where: { personId },
      data: { failedAttempts, lockedUntil },
    });
  });
}

export async function recordSecretAccess(
  userId: string,
  input: { fieldId: string; ownerPersonId: string; viewerPersonId: string },
): Promise<void> {
  await withScope({ type: "user", userId }, async (db) => {
    await db.secretAccessEvent.create({
      data: {
        id: createId("sacc"),
        fieldId: input.fieldId,
        ownerPersonId: input.ownerPersonId,
        viewerPersonId: input.viewerPersonId,
      },
    });
  });
}

export async function findPersonBySlugPublic(slug: string) {
  return withScope({ type: "public-profile", slug }, async (db) => {
    return db.person.findFirst({ where: { slug } });
  });
}
