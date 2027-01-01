import {
  activeFields,
  definitionJsonSchema,
  InfoInputError,
  parseDefinition,
  stampFirstVersion,
  stampNextVersion,
  toInfoKey,
  uniqueInfoKey,
  validateNextVersion,
  type InfoDefinition,
} from "@/lib/member-info/dsl";
import { GLOBAL_INFO_TYPES, globalInfoType } from "@/lib/member-info/global-types";
import {
  INFO_DESCRIPTION_MAX,
  INFO_MAX_ENTRIES,
  INFO_MAX_FAMILY_TYPES,
  INFO_NAME_MAX,
  SHARE_CODE_MIN,
  SHARE_DEFAULT_DAYS,
  SHARE_MAX_DAYS,
  SHARE_MAX_ITEMS,
  type InfoEntry,
  type InfoEntryInput,
  type InfoList,
  type InfoPerson,
  type InfoShare,
  type InfoShareInput,
  type InfoType,
  type RevealedInfo,
  type SharedInfoGroup,
  type SharedInfoView,
} from "@/lib/member-info/types";
import { formatInfoValue, normalizeEmailValue, normalizePhone, normalizeValues, normalizeWebsite, type InfoValues } from "@/lib/member-info/values";
import { householdName, memberDropdownLabel } from "@/lib/person-name";
import type { Actor } from "@/server/auth/actor";
import { findFamilyForUser, listFamilyMembers } from "@/server/db/family-records";
import { isUniqueConflict } from "@/server/db/map";
import {
  addFamilyTypeVersion,
  claimShareAttempt,
  createFamilyType,
  deleteLineage,
  findEntry,
  findShareByToken,
  findTypeVersions,
  insertEntry,
  insertShare,
  listContactPeople,
  listEntries,
  listFamilyTypes,
  listHistory,
  listShares,
  loadPersonContexts,
  newEntryId,
  newLineageId,
  noticeTarget,
  openSecureValues,
  readImage,
  recordAccess,
  revokeShare,
  saveEntry,
  setFamilyTypeArchived,
  touchShare,
  type EntryRecord,
  type EntryWrite,
  type FamilyTypeRecord,
  type InfoScope,
  type PersonInfoContext,
  type ShareRecord,
} from "@/server/db/member-info-records";
import { findCurrentPerson } from "@/server/db/profile-records";
import { sendSecretAccessEmail } from "@/server/email/secret-access-email";
import { assertUploadSize, processFavoriteImage } from "@/server/favorites/image";
import { canAddInfo, canEditEntry, canManageEntry, canShareInfo, canViewEntry, managesInfoFor, type InfoContext } from "@/server/member-info/access";
import { hashShareToken, isShareToken, newShareToken } from "@/server/member-info/crypto";
import { isVisibility, PIN_LOCKOUT_MS, PIN_MAX_ATTEMPTS, type Visibility } from "@/server/privacy/constants";
import { hashPin, verifyPin } from "@/server/privacy/crypto";
import { readUnlockGrant } from "@/server/privacy/unlock";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const NOT_FOUND = "Entry not found";
const SHARE_GONE = "This link has expired or was turned off";
const VIEW_LOG_GAP_MS = 10 * 60 * 1000;

type Viewer = {
  userId: string;
  scope: InfoScope;
  self: PersonInfoContext;
  name: string;
  session: boolean;
};

function checked<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof InfoInputError) throw new ValidationError(error.message);
    throw error;
  }
}

async function viewerFor(actor: Actor): Promise<Viewer> {
  if (!actor.userId) throw new ForbiddenError("A signed-in user is required");
  const person = await findCurrentPerson(actor.userId);
  const self = person ? (await loadPersonContexts(actor.userId, [person.id])).get(person.id) : undefined;
  if (!person || !self) throw new NotFoundError("Person not found");
  if (self.isChild && actor.method !== "session") throw new ForbiddenError("Important information is only available in the app for this account");
  return { userId: actor.userId, scope: { type: "user", userId: actor.userId }, self, name: householdName(person), session: actor.method === "session" };
}

function requireSession(viewer: Viewer) {
  if (!viewer.session) throw new ForbiddenError("This can only be done in the app");
}

function isUnlocked(viewer: Viewer, cookie: string | null) {
  return viewer.session && readUnlockGrant(cookie, viewer.userId, viewer.self.personId);
}

async function contextsFor(viewer: Viewer, personIds: string[]): Promise<Map<string, InfoContext>> {
  const [people, contacts] = await Promise.all([loadPersonContexts(viewer.userId, personIds), listContactPeople(viewer.userId)]);
  const contactFor = new Set(contacts.map((c) => c.personId));
  const result = new Map<string, InfoContext>();
  for (const person of people.values()) {
    result.set(person.personId, {
      viewerId: viewer.self.personId,
      viewerFamilyId: viewer.self.familyId,
      viewerIsChild: viewer.self.isChild,
      viewerIsManager: viewer.self.isManager,
      subjectId: person.personId,
      subjectFamilyId: person.familyId,
      subjectIsChild: person.isChild,
      // Contexts load only for connected families and emergency contacts; row security narrows the rest.
      extended: true,
      emergencyContact: contactFor.has(person.personId),
    });
  }
  return result;
}

async function contextFor(viewer: Viewer, personId: string): Promise<InfoContext> {
  const context = (await contextsFor(viewer, [personId])).get(personId);
  if (!context) throw new NotFoundError("Person not found");
  return context;
}

async function familyMembers(viewer: Viewer): Promise<InfoPerson[]> {
  if (!viewer.self.familyId) return [];
  return (await listFamilyMembers(viewer.userId, viewer.self.familyId)).map((m) => ({ personId: m.personId, name: memberDropdownLabel(m.person) }));
}

const globalType = (key: string, versions: readonly InfoDefinition[]): InfoType => ({
  key,
  source: "global",
  familyId: null,
  archived: false,
  latestVersion: versions[versions.length - 1].version,
  versions: [...versions],
});

const familyType = (type: FamilyTypeRecord): InfoType => ({
  key: type.key,
  source: "family",
  familyId: type.familyId,
  archived: type.archived,
  latestVersion: type.versions[type.versions.length - 1].version,
  versions: type.versions.map((v) => v.definition),
});

async function typesFor(viewer: Viewer): Promise<FamilyTypeRecord[]> {
  return viewer.self.familyId ? (await listFamilyTypes(viewer.userId, viewer.self.familyId)).filter((t) => t.versions.length) : [];
}

async function requireManager(viewer: Viewer, familyIdOrSlug?: string): Promise<string> {
  const familyId = viewer.self.familyId;
  if (familyIdOrSlug && (await findFamilyForUser(viewer.userId, familyIdOrSlug))?.id !== familyId) throw new NotFoundError("Family not found");
  if (!familyId || !viewer.self.isManager) throw new ForbiddenError("Only family owners and editors can manage types");
  return familyId;
}

/** Accepts a loosely written draft and fills in the format defaults. */
function draftOf(input: unknown, base: { key: string; version: number }): InfoDefinition {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ValidationError("A type definition is required");
  const raw = input as Record<string, unknown>;
  return checked(() =>
    parseDefinition({ category: "other", fields: [], ...raw, dslVersion: raw.dslVersion ?? 1, key: base.key, version: base.version }),
  );
}

function firstVersion(input: unknown, taken: string[]): InfoDefinition {
  const raw = (input ?? {}) as Record<string, unknown>;
  const wanted = typeof raw.key === "string" && raw.key ? raw.key : uniqueInfoKey(String(raw.label ?? ""), taken, "type");
  if (taken.includes(wanted)) throw new ConflictError(`A type with the key "${wanted}" already exists`);
  const definition = stampFirstVersion(draftOf(input, { key: wanted, version: 1 }), wanted);
  const retired = definition.fields.find((f) => f.deprecated);
  if (retired) throw new ValidationError(`${retired.label} cannot be deprecated in the first version`);
  return definition;
}

function nextVersion(previous: InfoDefinition, input: unknown): InfoDefinition {
  const version = previous.version + 1;
  const raw = (input ?? {}) as Record<string, unknown>;
  if (raw.key !== undefined && raw.key !== previous.key) throw new ValidationError("A type's key cannot change");
  const draft = draftOf(input, { key: previous.key, version });
  const next = checked(() => parseDefinition(stampNextVersion(previous, draft)));
  const problems = validateNextVersion(previous, next);
  if (problems.length) throw new ValidationError(problems[0]);
  return next;
}

type Definitions = { get: (e: EntryRecord) => InfoDefinition | undefined; latest: (e: EntryRecord) => number };

async function definitionsFor(scope: InfoScope, entries: EntryRecord[], family: FamilyTypeRecord[] = []): Promise<Definitions> {
  const known = new Map(family.flatMap((t) => t.versions).map((v) => [v.id, v]));
  const missing = entries.map((e) => e.typeVersionId).filter((id): id is string => Boolean(id) && !known.has(id!));
  for (const v of await findTypeVersions(scope, missing)) known.set(v.id, v);
  const latest = new Map(family.filter((t) => !t.archived).map((t) => [t.id, t.versions[t.versions.length - 1].version]));
  return {
    get: (e) => (e.typeVersionId ? known.get(e.typeVersionId)?.definition : globalInfoType(e.typeKey)?.find((d) => d.version === e.schemaVersion)),
    latest: (e) => {
      if (!e.typeVersionId) return globalInfoType(e.typeKey)?.at(-1)?.version ?? e.schemaVersion;
      return latest.get(known.get(e.typeVersionId)?.typeId ?? "") ?? e.schemaVersion;
    },
  };
}

function present(
  e: EntryRecord,
  defs: Definitions,
  options: { context?: InfoContext; names?: Map<string, string>; imageBase?: string },
): InfoEntry | null {
  const definition = defs.get(e);
  if (!definition) return null;
  const references: Record<string, string> = {};
  for (const field of definition.fields) {
    const id = e.values[field.key];
    if ((field.type === "member" || field.type === "entry") && typeof id === "string" && options.names?.has(id)) references[id] = options.names.get(id)!;
  }
  const editable = Boolean(options.context && canEditEntry(options.context, e));
  return {
    id: e.id,
    lineageId: e.lineageId,
    personId: e.personId,
    typeKey: e.typeKey,
    schemaVersion: e.schemaVersion,
    latestVersion: editable ? defs.latest(e) : e.schemaVersion,
    definition,
    name: e.name,
    description: e.description,
    website: e.website,
    contact: e.contact,
    hasImage: Boolean(e.imageId),
    imageSecure: e.imageSecure,
    imageUrl: e.imageId && !e.imageSecure && options.imageBase ? `${options.imageBase}/${e.id}/image?v=${e.imageId}` : null,
    values: e.values,
    secureFields: e.secureFields,
    references,
    visibility: e.visibility,
    managedByFamily: e.managedByFamily,
    memberCanEdit: e.memberCanEdit,
    canEdit: editable && !e.deprecatedAt,
    canManage: Boolean(options.context && canManageEntry(options.context, e)),
    deprecatedAt: e.deprecatedAt,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

const presentAll = (list: Array<InfoEntry | null>) => list.filter((e): e is InfoEntry => Boolean(e));

function refersTo(defs: Definitions, entries: EntryRecord[], type: "member" | "entry"): string[] {
  return entries.flatMap((e) =>
    (defs.get(e)?.fields ?? []).filter((f) => f.type === type && typeof e.values[f.key] === "string").map((f) => e.values[f.key] as string),
  );
}

async function presentForViewer(viewer: Viewer, entries: EntryRecord[], contexts: Map<string, InfoContext>): Promise<InfoEntry[]> {
  if (!entries.length) return [];
  const defs = await definitionsFor(viewer.scope, entries, await typesFor(viewer));
  const names = new Map<string, string>();
  const linked = refersTo(defs, entries, "entry");
  if (linked.length) {
    for (const e of await visibleEntries(viewer, await listEntries(viewer.scope, { lineageIds: linked }))) names.set(e.entry.lineageId, e.entry.name);
  }
  if (refersTo(defs, entries, "member").length) for (const m of await familyMembers(viewer)) names.set(m.personId, m.name);
  return presentAll(
    entries.map((e) => present(e, defs, { context: contexts.get(e.personId), names, imageBase: viewer.session ? "/api/v1/info/entries" : undefined })),
  );
}

async function visibleEntries(viewer: Viewer, entries: EntryRecord[]) {
  if (!entries.length) return [];
  const contexts = await contextsFor(viewer, entries.map((e) => e.personId));
  return entries.flatMap((entry) => {
    const context = contexts.get(entry.personId);
    return context && canViewEntry(context, entry) ? [{ entry, context }] : [];
  });
}

async function loadEntry(viewer: Viewer, id: string, mode: "view" | "edit" = "view") {
  const entry = await findEntry(viewer.scope, id);
  if (!entry) throw new NotFoundError(NOT_FOUND);
  const context = (await contextsFor(viewer, [entry.personId])).get(entry.personId);
  if (!context || !canViewEntry(context, entry)) throw new NotFoundError(NOT_FOUND);
  if (entry.deprecatedAt) {
    const [current] = await listEntries(viewer.scope, { lineageIds: [entry.lineageId] });
    if (!current || !canEditEntry(context, current)) throw new NotFoundError(NOT_FOUND);
    if (mode === "edit") throw new ConflictError("This is an older version. Open the current one to make changes.");
  }
  if (mode === "edit" && !canEditEntry(context, entry)) throw new ForbiddenError("You cannot change this entry");
  return { entry, context };
}

async function one(viewer: Viewer, entry: EntryRecord, context: InfoContext): Promise<InfoEntry> {
  const [shown] = await presentForViewer(viewer, [entry], new Map([[entry.personId, context]]));
  if (!shown) throw new NotFoundError(NOT_FOUND);
  return shown;
}

function matches(entry: InfoEntry, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [
    entry.name,
    entry.description,
    entry.definition.label,
    entry.contact.name,
    entry.contact.phone,
    entry.contact.email,
    ...entry.definition.fields.map((f) => formatInfoValue(f, entry.values[f.key], entry.references)),
  ]
    .join(" ")
    .toLowerCase();
  return words.every((w) => text.includes(w));
}

function str(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new ValidationError(`${label} must be text`);
  const text = value.trim();
  if (text.length > max) throw new ValidationError(`${label} must be ${max} characters or fewer`);
  return text;
}

async function build(
  viewer: Viewer,
  definition: InfoDefinition,
  input: InfoEntryInput,
  base: { current?: EntryRecord; cookie: string | null },
) {
  const { current } = base;
  const given = input.values ?? {};
  if (typeof given !== "object" || given === null || Array.isArray(given)) throw new ValidationError("Values must be an object");
  const fields = new Map(activeFields(definition).map((f) => [f.key, f]));
  const secureInput = Object.keys(given).filter((k) => fields.get(k)?.secure && given[k] !== undefined);
  if (!viewer.session && secureInput.length) {
    throw new ForbiddenError(`${fields.get(secureInput[0])!.label} is secure and can only be filled in inside the app`);
  }
  const storedSecure = current ? openSecureValues(current) : {};
  if (secureInput.some((k) => storedSecure[k] !== undefined) && !isUnlocked(viewer, base.cookie)) {
    throw new ForbiddenError("Unlock with your pincode before changing secure fields");
  }
  const previous = current ? { ...current.values, ...storedSecure } : undefined;
  const withDefaults: Record<string, unknown> = { ...given };
  for (const field of fields.values()) {
    const isNew = !current || (field.introducedIn ?? 1) > current.schemaVersion;
    if (isNew && field.default !== undefined && withDefaults[field.key] === undefined) withDefaults[field.key] = field.default;
  }
  const normalized = checked(() => normalizeValues(definition, withDefaults, { previous, deferSecure: !viewer.session }));

  for (const field of fields.values()) {
    const value = normalized.values[field.key] ?? normalized.secureValues[field.key];
    if (typeof value !== "string" || value === previous?.[field.key]) continue;
    if (field.type === "member" && !(await familyMembers(viewer)).some((m) => m.personId === value)) {
      throw new ValidationError(`${field.label} must be someone in your family`);
    }
    if (field.type === "entry") {
      const [target] = await visibleEntries(viewer, await listEntries(viewer.scope, { lineageIds: [value] }));
      if (!target || value === current?.lineageId || (field.entryTypes?.length && !field.entryTypes.includes(target.entry.typeKey))) {
        throw new ValidationError(`${field.label} must link to a matching entry`);
      }
    }
  }

  const common = definition.commonFields ?? {};
  const name = input.name === undefined && current ? current.name : str(input.name, common.name?.label ?? "Name", INFO_NAME_MAX);
  if (!name) throw new ValidationError(`${common.name?.label ?? "Name"} is required`);
  const description =
    input.description === undefined && current ? current.description : str(input.description, "Description", INFO_DESCRIPTION_MAX);
  const website = input.website === undefined && current ? current.website : checked(() => normalizeWebsite(str(input.website, "Website", 1000)));
  const c = { ...(current?.contact ?? { name: "", phone: "", email: "" }), ...(input.contact ?? {}) };
  const contact = checked(() => ({
    name: str(c.name, "Contact name", INFO_NAME_MAX),
    phone: normalizePhone(str(c.phone, "Contact phone", 40)),
    email: normalizeEmailValue(str(c.email, "Contact email", 254)),
  }));
  if (common.description?.required && !description) throw new ValidationError(`${common.description.label ?? "Description"} is required`);
  if (common.website?.required && !website) throw new ValidationError(`${common.website.label ?? "Website"} is required`);
  if (common.contact?.required && !contact.name && !contact.phone && !contact.email) {
    throw new ValidationError(`${common.contact.label ?? "Contact"} is required`);
  }

  const imageSecure = Boolean(common.image?.secure);
  const hasSecrets = Object.keys(normalized.secureValues).length > 0 || (imageSecure && Boolean(current?.imageId));
  const visibility: Visibility = input.visibility ?? current?.visibility ?? definition.defaultVisibility ?? "immediate";
  if (!isVisibility(visibility)) throw new ValidationError("Unknown visibility");
  if (hasSecrets && visibility === "public") throw new ValidationError("Entries with secure information cannot be public");
  return { content: { name, description, website, contact, values: normalized.values, secureValues: normalized.secureValues, imageSecure, visibility }, missingSecure: normalized.missingSecure };
}

function rewrite(entry: EntryRecord): EntryWrite {
  return { ...entry, secureValues: openSecureValues(entry) };
}

async function persist(viewer: Viewer, current: EntryRecord, next: EntryWrite, image?: Buffer) {
  const saved = await saveEntry(viewer.userId, current, next, image).catch((error) => {
    if (isUniqueConflict(error)) return null;
    throw error;
  });
  if (!saved) throw new ConflictError("Someone else just changed this entry. Reload and try again.");
  return saved;
}

const dataUrl = (image: Buffer | null) => (image ? `data:image/webp;base64,${image.toString("base64")}` : null);

export function imageResponse(image: Buffer): Response {
  return new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function presentShare(s: ShareRecord): InfoShare {
  return {
    id: s.id,
    label: s.label,
    createdByPersonId: s.createdByPersonId,
    expiresAt: s.expiresAt,
    revokedAt: s.revokedAt,
    lastViewedAt: s.lastViewedAt,
    includeSecure: s.includeSecure,
    items: s.items,
    createdAt: s.createdAt,
  };
}

async function openShare(token: string) {
  if (!isShareToken(token)) throw new NotFoundError(SHARE_GONE);
  const scope: InfoScope = { type: "member-info-share", hash: hashShareToken(token) };
  const found = await findShareByToken(scope);
  if (!found || found.share.revokedAt || Date.parse(found.share.expiresAt) <= Date.now()) throw new NotFoundError(SHARE_GONE);
  const allowed = new Set(found.share.items.map((i) => i.lineageId));
  const entries = (await listEntries(scope)).filter((e) => allowed.has(e.lineageId));
  return { scope, ...found, entries };
}

async function presentOutside(scope: InfoScope, entries: EntryRecord[], names: Map<string, string>, imageBase: string) {
  const defs = await definitionsFor(scope, entries);
  const all = new Map(names);
  for (const e of entries) all.set(e.lineageId, e.name);
  return presentAll(entries.map((e) => present(e, defs, { names: all, imageBase })));
}

export async function listPublicInfo(slug: string): Promise<InfoEntry[]> {
  const scope: InfoScope = { type: "public-profile", slug };
  try {
    const entries = (await listEntries(scope)).filter((e) => e.visibility === "public" && !e.hasSecrets);
    return await presentOutside(scope, entries, new Map(), `/api/public/profiles/${slug}/info`);
  } catch (error) {
    // A missing key should not take down the whole public profile.
    console.error("Public information unavailable", error instanceof Error ? error.message : "");
    return [];
  }
}

export async function publicInfoImage(slug: string, id: string): Promise<Response> {
  const scope: InfoScope = { type: "public-profile", slug };
  const entry = await findEntry(scope, id);
  const image = entry && entry.visibility === "public" && !entry.hasSecrets ? await readImage(scope, entry) : null;
  if (!image) throw new NotFoundError("Image not found");
  return imageResponse(image);
}

export function createMemberInfoService() {
  return {
    schema() {
      return definitionJsonSchema();
    },

    async listTypes(actor: Actor) {
      const viewer = await viewerFor(actor);
      const family = await typesFor(viewer);
      return {
        types: [...[...GLOBAL_INFO_TYPES].map(([k, v]) => globalType(k, v)), ...family.map(familyType)],
        canManage: viewer.self.isManager,
        familyId: viewer.self.familyId,
      };
    },

    async getType(actor: Actor, key: string): Promise<InfoType> {
      const found = (await this.listTypes(actor)).types.find((t) => t.key === key);
      if (!found) throw new NotFoundError("Type not found");
      return found;
    },

    /** Validates a proposed type, or a new version of one, without saving it. */
    async draftType(actor: Actor, input: unknown, basedOn?: string) {
      const { types, canManage } = await this.listTypes(actor);
      let definition: InfoDefinition;
      if (basedOn) {
        const existing = types.find((t) => t.key === basedOn);
        if (!existing) throw new NotFoundError("Type not found");
        if (existing.source === "global") throw new ValidationError("Built-in types cannot be changed. Create a new family type instead.");
        definition = nextVersion(existing.versions.at(-1)!, input);
      } else {
        definition = firstVersion(input, types.map((t) => t.key));
      }
      const words = (d: InfoDefinition) => new Set(toInfoKey(`${d.label} ${d.description ?? ""}`).split("_").filter((w) => w.length > 3));
      const mine = words(definition);
      const similar = basedOn
        ? []
        : types
            .filter((t) => !t.archived)
            .map((t) => ({ t, d: t.versions.at(-1)! }))
            .map(({ t, d }) => ({ t, d, score: [...words(d)].filter((w) => mine.has(w)).length }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map(({ t, d }) => ({ key: t.key, label: d.label, description: d.description ?? "" }));
      return { definition, canCreate: canManage, similarTypes: similar };
    },

    async createType(actor: Actor, input: unknown, familyIdOrSlug?: string): Promise<InfoType> {
      const viewer = await viewerFor(actor);
      const familyId = await requireManager(viewer, familyIdOrSlug);
      const existing = await listFamilyTypes(viewer.userId, familyId);
      if (existing.length >= INFO_MAX_FAMILY_TYPES) throw new ValidationError(`A family can have at most ${INFO_MAX_FAMILY_TYPES} types`);
      const definition = firstVersion(input, [...GLOBAL_INFO_TYPES.keys(), ...existing.map((t) => t.key)]);
      await createFamilyType(viewer.userId, familyId, viewer.self.personId, definition).catch((error) => {
        if (isUniqueConflict(error)) throw new ConflictError("A type with that key already exists");
        throw error;
      });
      return { key: definition.key, source: "family", familyId, archived: false, latestVersion: 1, versions: [definition] };
    },

    async createTypeVersion(actor: Actor, key: string, input: unknown, familyIdOrSlug?: string): Promise<InfoType> {
      const viewer = await viewerFor(actor);
      const familyId = await requireManager(viewer, familyIdOrSlug);
      if (globalInfoType(key)) throw new ValidationError("Built-in types cannot be changed");
      const type = (await listFamilyTypes(viewer.userId, familyId)).find((t) => t.key === key);
      if (!type?.versions.length) throw new NotFoundError("Type not found");
      const definition = nextVersion(type.versions.at(-1)!.definition, input);
      await addFamilyTypeVersion(viewer.userId, type.id, viewer.self.personId, definition).catch((error) => {
        if (isUniqueConflict(error)) throw new ConflictError("Someone else just added a version. Reload and try again.");
        throw error;
      });
      const shown = familyType(type);
      return { ...shown, latestVersion: definition.version, versions: [...shown.versions, definition] };
    },

    async archiveType(actor: Actor, key: string, archived: boolean, familyIdOrSlug?: string): Promise<InfoType> {
      const viewer = await viewerFor(actor);
      const familyId = await requireManager(viewer, familyIdOrSlug);
      const type = (await listFamilyTypes(viewer.userId, familyId)).find((t) => t.key === key);
      if (!type?.versions.length) throw new NotFoundError("Type not found");
      await setFamilyTypeArchived(viewer.userId, type.id, archived);
      return familyType({ ...type, archived });
    },

    async list(actor: Actor, options: { personId?: string; typeKey?: string; query?: string } = {}): Promise<InfoList> {
      const viewer = await viewerFor(actor);
      const context = await contextFor(viewer, options.personId || viewer.self.personId);
      const rows = (await listEntries(viewer.scope, { personIds: [context.subjectId] })).filter(
        (e) => canViewEntry(context, e) && (!options.typeKey || e.typeKey === options.typeKey),
      );
      const entries = await presentForViewer(viewer, rows, new Map([[context.subjectId, context]]));
      const canAdd = canAddInfo(context);
      return {
        personId: context.subjectId,
        entries: entries.filter((e) => matches(e, options.query ?? "")),
        canAdd,
        canManage: managesInfoFor(context),
        canShare: canShareInfo(context),
        members: canAdd ? await familyMembers(viewer) : [],
      };
    },

    async get(actor: Actor, id: string) {
      const viewer = await viewerFor(actor);
      const { entry, context } = await loadEntry(viewer, id);
      return one(viewer, entry, context);
    },

    async history(actor: Actor, id: string) {
      const viewer = await viewerFor(actor);
      const { entry, context } = await loadEntry(viewer, id);
      if (!canEditEntry(context, entry)) throw new ForbiddenError("You cannot see this entry's history");
      const rows = await listHistory(viewer.userId, entry.lineageId);
      return presentForViewer(viewer, rows, new Map([[entry.personId, context]]));
    },

    async create(actor: Actor, input: InfoEntryInput, cookie: string | null = null) {
      const viewer = await viewerFor(actor);
      const context = await contextFor(viewer, input.personId || viewer.self.personId);
      if (!canAddInfo(context)) throw new ForbiddenError("You cannot add information for this person");
      const key = input.typeKey ?? "";
      const family = globalInfoType(key) ? undefined : (await typesFor(viewer)).find((t) => t.key === key);
      const versions = globalInfoType(key)?.map((definition) => ({ id: null as string | null, definition })) ?? (family && !family.archived ? family.versions : undefined);
      if (!versions?.length) throw new ValidationError("Choose a type");
      const chosen = input.schemaVersion === undefined ? versions.at(-1) : versions.find((v) => v.definition.version === input.schemaVersion);
      if (!chosen) throw new ValidationError("That version does not exist");
      if ((await listEntries(viewer.scope, { personIds: [context.subjectId] })).length >= INFO_MAX_ENTRIES) {
        throw new ValidationError(`Each person can have at most ${INFO_MAX_ENTRIES} entries`);
      }
      const managed = managesInfoFor(context);
      const { content, missingSecure } = await build(viewer, chosen.definition, input, { cookie });
      const saved = await insertEntry(viewer.userId, {
        ...content,
        id: newEntryId(),
        lineageId: newLineageId(),
        personId: context.subjectId,
        familyId: context.subjectFamilyId,
        typeKey: key,
        typeVersionId: chosen.id,
        schemaVersion: chosen.definition.version,
        imageId: null,
        managedByFamily: managed,
        memberCanEdit: managed ? input.memberCanEdit !== false : true,
        createdByPersonId: viewer.self.personId,
      });
      return { entry: await one(viewer, saved, context), missingSecure };
    },

    async update(actor: Actor, id: string, input: InfoEntryInput, cookie: string | null = null) {
      const viewer = await viewerFor(actor);
      const { entry, context } = await loadEntry(viewer, id, "edit");
      if (input.typeKey !== undefined && input.typeKey !== entry.typeKey) throw new ValidationError("An entry's type cannot change");
      const target = input.schemaVersion ?? entry.schemaVersion;
      if (!Number.isInteger(target) || target < entry.schemaVersion) throw new ValidationError("An entry can only move to a newer version");

      let definition: InfoDefinition | undefined;
      let typeVersionId = entry.typeVersionId;
      if (!entry.typeVersionId) {
        definition = globalInfoType(entry.typeKey)?.find((d) => d.version === target);
      } else {
        const [current] = await findTypeVersions(viewer.scope, [entry.typeVersionId]);
        definition = current?.definition;
        if (current && target !== entry.schemaVersion) {
          const type = (await typesFor(viewer)).find((t) => t.id === current.typeId && !t.archived);
          const next = type?.versions.find((v) => v.version === target);
          definition = next?.definition;
          typeVersionId = next?.id ?? null;
        }
      }
      if (!definition) throw new ValidationError("That version is not available");

      let memberCanEdit = entry.memberCanEdit;
      if (input.memberCanEdit !== undefined && input.memberCanEdit !== entry.memberCanEdit) {
        if (!canManageEntry(context, entry) || !entry.managedByFamily) throw new ForbiddenError("You cannot change who edits this entry");
        memberCanEdit = input.memberCanEdit === true;
      }
      const { content, missingSecure } = await build(viewer, definition, input, { current: entry, cookie });
      const upgrade = target !== entry.schemaVersion;
      const saved = await persist(viewer, entry, {
        ...entry,
        ...content,
        memberCanEdit,
        ...(upgrade ? { id: newEntryId(), schemaVersion: target, typeVersionId, familyId: context.subjectFamilyId } : {}),
      });
      return { entry: await one(viewer, saved, context), missingSecure };
    },

    async remove(actor: Actor, id: string) {
      const viewer = await viewerFor(actor);
      const { entry } = await loadEntry(viewer, id, "edit");
      if (!viewer.session && entry.hasSecrets) throw new ForbiddenError("Entries with secure information can only be deleted in the app");
      if (!(await deleteLineage(viewer.userId, entry))) throw new NotFoundError(NOT_FOUND);
    },

    async reveal(actor: Actor, id: string, cookie: string | null): Promise<RevealedInfo> {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      const { entry, context } = await loadEntry(viewer, id);
      if (!isUnlocked(viewer, cookie)) throw new ForbiddenError("Unlock with your pincode first");
      if (entry.hasSecrets && entry.personId !== viewer.self.personId) {
        await recordAccess(viewer.scope, { kind: "reveal", ownerPersonId: entry.personId, viewerPersonId: viewer.self.personId, lineageId: entry.lineageId });
        if (!(context.subjectIsChild && canManageEntry(context, entry))) {
          const owner = await noticeTarget(viewer.userId, entry.lineageId);
          if (owner?.email) {
            const label = (await definitionsFor(viewer.scope, [entry])).get(entry)?.label ?? "Important info";
            await sendSecretAccessEmail({ to: owner.email, ownerName: owner.name, viewerName: viewer.name, fieldLabel: label }).catch(() => undefined);
          }
        }
      }
      return { values: openSecureValues(entry), image: entry.imageSecure ? dataUrl(await readImage(viewer.scope, entry)) : null };
    },

    async image(actor: Actor, id: string) {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      const { entry } = await loadEntry(viewer, id);
      const image = entry.imageSecure ? null : await readImage(viewer.scope, entry);
      if (!image) throw new NotFoundError("Image not found");
      return imageResponse(image);
    },

    async setImage(actor: Actor, id: string, file: File | null, cookie: string | null) {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      const { entry, context } = await loadEntry(viewer, id, "edit");
      const definition = (await definitionsFor(viewer.scope, [entry])).get(entry);
      const imageSecure = Boolean(definition?.commonFields?.image?.secure);
      if (entry.imageSecure && !isUnlocked(viewer, cookie)) throw new ForbiddenError("Unlock with your pincode before changing this image");
      if (file && imageSecure && entry.visibility === "public") throw new ValidationError("Entries with secure information cannot be public");
      let image: Buffer | undefined;
      if (file) {
        assertUploadSize(file.size);
        image = await processFavoriteImage(Buffer.from(await file.arrayBuffer()));
      }
      const saved = await persist(viewer, entry, { ...rewrite(entry), imageId: null, imageSecure }, image);
      return one(viewer, saved, context);
    },

    async isEmergencyContact(actor: Actor) {
      return Boolean(actor.userId) && (await listContactPeople(actor.userId!)).length > 0;
    },

    /** Families that list the viewer as an emergency contact. */
    async sharedWithMe(actor: Actor): Promise<SharedInfoGroup[]> {
      const viewer = await viewerFor(actor);
      const people = await listContactPeople(viewer.userId);
      if (!people.length) return [];
      const contexts = await contextsFor(viewer, people.map((p) => p.personId));
      const rows = (await listEntries(viewer.scope, { personIds: people.map((p) => p.personId) })).filter((e) => {
        const c = contexts.get(e.personId);
        return c && canViewEntry(c, e);
      });
      const entries = await presentForViewer(viewer, rows, contexts);
      return people
        .map((p) => ({ personId: p.personId, name: p.name, familyName: p.familyName, entries: entries.filter((e) => e.personId === p.personId) }))
        .sort((a, b) => a.familyName.localeCompare(b.familyName) || a.name.localeCompare(b.name));
    },

    /** Entries the viewer may put in a share link. */
    async shareable(actor: Actor): Promise<SharedInfoGroup[]> {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      if (viewer.self.isChild) return [];
      const people = viewer.self.isManager ? await familyMembers(viewer) : [{ personId: viewer.self.personId, name: viewer.name }];
      const contexts = await contextsFor(viewer, people.map((p) => p.personId));
      const rows = (await listEntries(viewer.scope, { personIds: people.map((p) => p.personId) })).filter((e) => {
        const c = contexts.get(e.personId);
        return c && canEditEntry(c, e);
      });
      const entries = await presentForViewer(viewer, rows, contexts);
      return people.map((p) => ({ ...p, entries: entries.filter((e) => e.personId === p.personId) })).filter((g) => g.entries.length);
    },

    async listShares(actor: Actor) {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      return (await listShares(viewer.userId, viewer.self.personId)).map(presentShare);
    },

    async createShare(actor: Actor, input: InfoShareInput, cookie: string | null) {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      if (viewer.self.isChild) throw new ForbiddenError("Only adults can create share links");
      const label = str(input.label, "Link name", 80);
      if (!label) throw new ValidationError("Give this link a name");
      const ids = Array.isArray(input.lineageIds) ? [...new Set(input.lineageIds.filter((v) => typeof v === "string"))] : [];
      if (!ids.length) throw new ValidationError("Choose at least one entry to share");
      if (ids.length > SHARE_MAX_ITEMS) throw new ValidationError(`A link can share at most ${SHARE_MAX_ITEMS} entries`);
      const days = input.expiresInDays ?? SHARE_DEFAULT_DAYS;
      if (!Number.isInteger(days) || days < 1 || days > SHARE_MAX_DAYS) throw new ValidationError(`Links last 1 to ${SHARE_MAX_DAYS} days`);
      const includeSecure = input.includeSecure === true;
      const code = typeof input.accessCode === "string" ? input.accessCode.trim() : "";
      if (includeSecure) {
        if (!isUnlocked(viewer, cookie)) throw new ForbiddenError("Unlock with your pincode before sharing secure information");
        if (code.length < SHARE_CODE_MIN || code.length > 64) throw new ValidationError(`The access code needs at least ${SHARE_CODE_MIN} characters`);
      }
      const rows = (await visibleEntries(viewer, await listEntries(viewer.scope, { lineageIds: ids }))).filter((r) => canEditEntry(r.context, r.entry));
      if (rows.length !== ids.length) throw new ForbiddenError("You cannot share one of those entries");
      const token = newShareToken();
      const share = await insertShare(viewer.userId, {
        createdByPersonId: viewer.self.personId,
        familyId: viewer.self.familyId,
        label,
        tokenHash: hashShareToken(token),
        includeSecure,
        codeHash: includeSecure ? hashPin(code) : "",
        expiresAt: new Date(Date.now() + days * 86_400_000),
        items: rows.map(({ entry }) => ({ lineageId: entry.lineageId, personId: entry.personId })),
      });
      return { share: presentShare(share), path: `/care/${token}` };
    },

    async revokeShare(actor: Actor, id: string) {
      const viewer = await viewerFor(actor);
      requireSession(viewer);
      if (!(await revokeShare(viewer.userId, viewer.self.personId, id))) throw new NotFoundError("Link not found");
    },

    async viewShare(token: string): Promise<SharedInfoView> {
      const { scope, share, names, entries } = await openShare(token);
      const shown = (await presentOutside(scope, entries, names, `/api/care/${token}/entries`)).map((e) =>
        share.includeSecure ? e : { ...e, secureFields: [], hasImage: e.hasImage && !e.imageSecure, imageSecure: false },
      );
      const owners = [...new Set(shown.map((e) => e.personId))];
      if (!share.lastViewedAt || Date.now() - Date.parse(share.lastViewedAt) > VIEW_LOG_GAP_MS) {
        for (const ownerPersonId of owners) await recordAccess(scope, { kind: "share_view", ownerPersonId, shareId: share.id });
      }
      await touchShare(scope, share.id, { lastViewedAt: new Date() });
      return {
        label: share.label,
        expiresAt: share.expiresAt,
        includeSecure: share.includeSecure,
        groups: owners.map((personId) => ({ personId, name: names.get(personId) ?? "Family member", entries: shown.filter((e) => e.personId === personId) })),
      };
    },

    async shareImage(token: string, id: string) {
      const { scope, entries } = await openShare(token);
      const entry = entries.find((e) => e.id === id);
      const image = entry && !entry.imageSecure ? await readImage(scope, entry) : null;
      if (!image) throw new NotFoundError("Image not found");
      return imageResponse(image);
    },

    async revealShare(token: string, code: string): Promise<Record<string, RevealedInfo>> {
      const { scope, share, entries } = await openShare(token);
      if (!share.includeSecure) throw new ForbiddenError("This link does not include secure information");
      if (!(await claimShareAttempt(scope, share.id, PIN_MAX_ATTEMPTS, PIN_LOCKOUT_MS))) {
        throw new ForbiddenError("Too many attempts. Try again in 15 minutes.");
      }
      if (typeof code !== "string" || code.length > 64 || !verifyPin(code.trim(), share.codeHash)) throw new ForbiddenError("That access code is incorrect");
      await touchShare(scope, share.id, { failedAttempts: 0, lockedUntil: null });
      const result: Record<string, RevealedInfo> = {};
      for (const entry of entries.filter((e) => e.hasSecrets)) {
        await recordAccess(scope, { kind: "share_reveal", ownerPersonId: entry.personId, lineageId: entry.lineageId, shareId: share.id });
        const values: InfoValues = openSecureValues(entry);
        result[entry.id] = { values, image: entry.imageSecure ? dataUrl(await readImage(scope, entry)) : null };
      }
      return result;
    },
  };
}

export type MemberInfoService = ReturnType<typeof createMemberInfoService>;
