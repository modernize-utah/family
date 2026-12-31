import { createHash, randomBytes } from "node:crypto";
import { ADDRESS_MAX_PER_PERSON, type Address } from "@/lib/addresses";
import { createDuplicateFinder, findRepeats } from "@/lib/contacts/duplicates";
import { buildGedcom, looksLikeGedcom } from "@/lib/contacts/gedcom";
import {
  addressKey,
  applyEdits,
  contactName,
  directoryGroupFor,
  isUsableContact,
  line,
  normalizeContact,
  resolveRelatedTo,
} from "@/lib/contacts/normalize";
import { validateMerge } from "@/lib/contacts/merge";
import { buildCsv, guessMapping, parseMapping, sheetToContacts } from "@/lib/contacts/spreadsheet";
import { canonicalLink, describeRelation, linkKey, treeIndex } from "@/lib/contacts/tree";
import {
  DRAFT_MAX_PEOPLE,
  EXPORT_FILES,
  EXPORT_FORMATS,
  HOUSEHOLD_DESTINATIONS,
  IMPORT_MAX_PEOPLE,
  type ContactAddress,
  type ContactDetails,
  type ContactMatch,
  type DraftContact,
  type DraftView,
  type EntrySubmission,
  type ExportFormat,
  type ExportPerson,
  type ImportResult,
  type ImportRow,
  type ImportSource,
  type MatchedPerson,
  type RawContact,
  type SheetData,
  type TransferStatus,
  type TreeLink,
} from "@/lib/contacts/types";
import { buildVcards, looksLikeVcard } from "@/lib/contacts/vcard";
import { householdName } from "@/lib/person-name";
import { isProxying, type Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import {
  CONTACT_AI_MAX_CHARS,
  CONTACT_AI_UNAVAILABLE,
  extractedContacts,
  type ContactExtractor,
} from "@/server/contacts-transfer/extractor";
import {
  isContactProvider,
  providerConfigured,
  startContactsOAuth,
  type ContactProvider,
  type ContactsOAuthState,
} from "@/server/contacts-transfer/providers";
import { parseContactFile, parseContactText, prepareExtraction, type ParsedSource, type Upload } from "@/server/contacts-transfer/sources";
import * as records from "@/server/db/contact-transfer-records";
import { apiError } from "@/server/api/errors";
import type { ExtendedFamilyContact } from "@/server/extended-family/types";
import { canManageFamilyMembers } from "@/server/family/constants";
import type { FamilyService } from "@/server/family/family-service";
import { wouldCycle } from "@/server/family/relationships";
import type { Family, FamilyMember } from "@/server/family/types";
import { decryptSecret, encryptSecret } from "@/server/privacy/crypto";
import type { Person } from "@/server/profile/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const CONTACT_AI_DAILY_LIMIT = 20;
export const COMMIT_MAX_ROWS = 25;
const MAX_OPEN_DRAFTS = 10;
const MAX_ACTIVE_LINKS = 10;
const LEASE_MS = 2 * 60 * 1000;

type NewPerson = {
  givenName: string;
  middleName: string;
  familyName: string;
  preferredName: string;
  suffix: string;
  maidenName: string;
  email: string | null;
  altEmail: string;
  phone: string;
  birthDate: string | null;
  sex: string | null;
};
type Relation = { memberPersonId: string; relationship: string; relatedThrough?: string };

/** Everything the service needs from the rest of the app. */
export type TransferDeps = {
  store: typeof records;
  extractor: ContactExtractor;
  fetchContacts: (state: ContactsOAuthState, code: string) => Promise<RawContact[]>;
  findFamily: (userId: string, idOrSlug: string) => Promise<Family | null>;
  defaultFamily: (userId: string) => Promise<Family | null>;
  membership: (userId: string, familyId: string) => Promise<FamilyMember | null>;
  members: (userId: string, familyId: string) => Promise<FamilyMember[]>;
  directory: (userId: string, familyId: string) => Promise<ExtendedFamilyContact[]>;
  addresses: (userId: string, familyId: string, personIds: string[]) => Promise<Address[]>;
  householdLinks: (userId: string, familyId: string) => Promise<TreeLink[]>;
  redact: (userId: string, people: Person[]) => Promise<Map<string, { person: Person; relationships: boolean }>>;
  emailTaken: (email: string) => Promise<boolean>;
  addMember: FamilyService["addMember"];
  sendInvite: FamilyService["resendInvite"];
  createDirectoryPerson: (
    userId: string,
    familyId: string,
    person: NewPerson,
    entry: { relationship: string; notes: string; contactEmail: string; deceased: boolean; relationships: Relation[] },
  ) => Promise<string>;
  updatePerson: (userId: string, familyId: string, personId: string, patch: Partial<NewPerson>) => Promise<void>;
  updateEntry: (
    userId: string,
    familyId: string,
    contactId: string,
    patch: { notes?: string; contactEmail?: string; deceased?: boolean; relationships?: Relation[] },
  ) => Promise<void>;
  addAddress: (userId: string, familyId: string, personId: string, address: ContactAddress, existingId: string | null, primary: boolean) => Promise<string>;
};

type Payload = {
  contacts: DraftContact[];
  links: TreeLink[];
  warnings: string[];
  sheets?: SheetData[];
  sheetIndex?: number;
  pendingText?: string;
};

type Known = {
  id: string;
  name: string;
  givenName: string;
  middleName: string;
  familyName: string;
  preferredName: string;
  suffix: string;
  maidenName: string;
  email: string;
  altEmail: string;
  phone: string;
  birthDate: string;
  sex: ContactDetails["sex"];
  household: boolean;
  editable: boolean;
  showAddresses: boolean;
  showLinks: boolean;
  deceased: boolean;
  entry: ExtendedFamilyContact | null;
  addresses: ContactAddress[];
};

type Context = records.DraftOwner & { actor: Actor; family: Family; member: FamilyMember };

const seal = (value: unknown) => encryptSecret(JSON.stringify(value));
const open = <T>(cipher: string) => JSON.parse(decryptSecret(cipher)) as T;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const toAddress = (a: ContactAddress): ContactAddress => ({
  label: a.label,
  line1: a.line1,
  line2: a.line2,
  city: a.city,
  region: a.region,
  postalCode: a.postalCode,
  country: a.country,
});
const detailsOf = (c: Omit<ContactDetails, "relatedTo" | "relatedThrough"> & Partial<Pick<ContactDetails, "relatedTo" | "relatedThrough">>): ContactDetails => ({
  givenName: c.givenName,
  middleName: c.middleName,
  familyName: c.familyName,
  preferredName: c.preferredName,
  suffix: c.suffix ?? "",
  maidenName: c.maidenName ?? "",
  email: c.email,
  altEmail: c.altEmail,
  phone: c.phone,
  birthDate: c.birthDate,
  sex: c.sex,
  deceased: c.deceased,
  notes: c.notes,
  relationship: c.relationship,
  relatedTo: c.relatedTo ?? "",
  relatedThrough: c.relatedThrough ?? "",
  addresses: c.addresses,
});

function aiLimit() {
  const configured = Number(process.env.CONTACT_AI_DAILY_LIMIT);
  return Number.isInteger(configured) && configured > 0 ? configured : CONTACT_AI_DAILY_LIMIT;
}

function buildContacts(raw: RawContact[], rawLinks: TreeLink[] = [], warnings: string[] = []): Payload {
  const contacts: DraftContact[] = [];
  const keys = new Map<string, string>();
  let unnamed = 0;
  let truncated = false;
  for (const item of raw) {
    if (contacts.length >= DRAFT_MAX_PEOPLE) {
      truncated = true;
      break;
    }
    const key = `c${contacts.length + 1}`;
    const contact = normalizeContact(isObject(item) ? item : {}, key);
    if (!isUsableContact(contact)) {
      unnamed++;
      continue;
    }
    if (typeof item.ref === "string") keys.set(item.ref, key);
    contacts.push(contact);
  }
  if (!contacts.length) throw new ValidationError("No people with names were found");
  const notes = [...warnings];
  if (unnamed) notes.push(`${unnamed} ${unnamed === 1 ? "entry" : "entries"} without a name ${unnamed === 1 ? "was" : "were"} left out.`);
  if (truncated) notes.push(`Only the first ${DRAFT_MAX_PEOPLE} people are shown.`);
  const links = rawLinks.flatMap((l) => {
    const from = keys.get(l.from);
    const to = keys.get(l.to);
    return from && to ? [{ from, to, type: l.type }] : [];
  });
  return { contacts, links, warnings: notes };
}

const NAME_FIELDS = new Set(["fullName", "givenName", "familyName"]);
const hasNameColumn = (mapping: string[]) => mapping.some((m) => NAME_FIELDS.has(parseMapping(m)?.field ?? ""));

function wholeNumber(value: unknown, fallback: number, min: number, max: number, label: string) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${label} must be between ${min} and ${max}`);
  return n;
}

export function createContactTransferService(deps: TransferDeps) {
  const { store } = deps;

  async function context(actor: Actor, familyRef: string | null, manage = true): Promise<Context> {
    const userId = actor.userId;
    if (!userId) throw new ForbiddenError("A signed-in user is required");
    const family = familyRef === null ? await deps.defaultFamily(userId) : await deps.findFamily(userId, familyRef);
    const member = family && (await deps.membership(userId, family.id));
    if (!family || !member) throw new NotFoundError("Family not found");
    if (manage && !canManageFamilyMembers(member)) throw new ForbiddenError("Only family owners and editors can import or export contacts");
    return { actor, userId, family, familyId: family.id, personId: member.personId, member };
  }

  /** The family's own people, with other people's details limited to what the viewer may see. */
  async function loadKnown(ctx: Context, only?: string) {
    const members = await deps.members(ctx.userId, ctx.familyId);
    const directory = canManageFamilyMembers(ctx.member) ? await deps.directory(ctx.userId, ctx.familyId) : [];
    const entries = new Map(directory.map((e) => [e.personId, e]));
    const household = new Set(members.map((m) => m.personId));
    const people = [...members.map((m) => m.person), ...directory.filter((e) => !household.has(e.personId)).map((e) => e.person)].filter(
      (p) => !only || p.id === only,
    );
    const outsider = (p: Person) => !household.has(p.id) && Boolean(entries.get(p.id)?.otherFamilyId);
    const guarded = people.filter((p) => p.id !== ctx.personId && (p.userId || outsider(p) || (household.has(p.id) && !canManageFamilyMembers(ctx.member))));
    const redacted = await deps.redact(ctx.userId, guarded);

    const known = new Map<string, Known>();
    for (const original of people) {
      const view = redacted.get(original.id);
      const p = view?.person ?? original;
      const entry = entries.get(p.id) ?? null;
      const inHousehold = household.has(p.id);
      known.set(p.id, {
        id: p.id,
        name: p.displayName || [p.givenName, p.familyName].filter(Boolean).join(" ") || "Unnamed",
        givenName: p.givenName,
        middleName: p.middleName,
        familyName: p.familyName,
        preferredName: p.preferredName ?? "",
        suffix: p.suffix ?? "",
        maidenName: p.maidenName ?? "",
        email: (p.email ?? "").toLowerCase(),
        altEmail: (p.altEmail ?? "").toLowerCase(),
        phone: p.phone ?? "",
        birthDate: p.birthDate ?? "",
        sex: p.sex === "Male" || p.sex === "Female" ? p.sex : "",
        household: inHousehold,
        editable: !original.userId && !outsider(original),
        showAddresses: inHousehold || (!outsider(original) && !original.userId) || Boolean(entry?.connected),
        showLinks: view?.relationships ?? true,
        deceased: entry?.deceased || original.living === false,
        entry,
        addresses: [],
      });
    }
    const shared = new Map<string, string>();
    const visible = [...known.values()].filter((k) => k.showAddresses).map((k) => k.id);
    for (const address of await deps.addresses(ctx.userId, ctx.familyId, visible)) {
      const clean = toAddress(address);
      shared.set(addressKey(clean), address.id);
      for (const occupant of address.people) {
        const k = known.get(occupant.personId);
        if (k?.showAddresses) k.addresses.push(clean);
      }
    }
    return { known, shared };
  }

  async function loadDraft(ctx: Context, id: string) {
    const draft = await store.findDraftRecord(ctx, id);
    if (!draft || Date.parse(draft.expiresAt) <= Date.now()) throw new NotFoundError("This import has expired. Start it again.");
    return { draft, payload: open<Payload>(draft.payloadCipher) };
  }

  async function view(ctx: Context, draft: records.DraftRecord, payload: Payload): Promise<DraftView> {
    const finder = createDuplicateFinder(payload.contacts.length ? [...(await loadKnown(ctx)).known.values()] : []);
    const repeats = findRepeats(payload.contacts, payload.links.length > 0);
    const matchedPeople: Record<string, MatchedPerson> = {};
    const toMatch = (person: Known, reason: ContactMatch["reason"]): ContactMatch => {
      matchedPeople[person.id] ??= {
        personId: person.id,
        name: person.name,
        household: person.household,
        directory: Boolean(person.entry),
        canMerge: person.editable,
        self: person.id === ctx.personId,
        details: detailsOf({ ...person, notes: person.entry?.notes ?? "", relationship: "" }),
        relationships: Object.fromEntries((person.entry?.relationships ?? []).map((r) => [r.memberPersonId, r.relationship])),
        relatedThroughs: Object.fromEntries((person.entry?.relationships ?? []).map((r) => [r.memberPersonId, r.relatedThrough ?? ""])),
      };
      return { personId: person.id, name: person.name, reason, household: person.household, canFill: person.editable };
    };
    const index = payload.sheetIndex ?? 0;
    const sheet = payload.sheets?.[index];
    return {
      id: draft.id,
      source: draft.source,
      expiresAt: draft.expiresAt,
      contacts: payload.contacts.map((raw) => {
        const c = { ...raw, ...detailsOf(raw), key: raw.key, groups: raw.groups, dropped: raw.dropped, submissionId: raw.submissionId };
        const result = draft.results[c.key] ?? null;
        const done = result?.status === "added" || result?.status === "updated";
        const matches = done ? [] : finder.find(c).map((m) => toMatch(m.person, m.reason));
        return { ...c, match: matches[0] ?? null, matches, repeatOf: repeats.get(c.key) ?? null, result };
      }),
      matchedPeople,
      links: payload.links,
      sheet: sheet
        ? {
            sheets: payload.sheets!.map((s) => s.name),
            index,
            headers: sheet.rows[0],
            sample: sheet.rows.slice(1, 4),
            mapping: guessMapping(sheet.rows[0]),
            rowCount: sheet.rows.length - 1,
          }
        : null,
      pendingText: payload.pendingText ?? "",
      warnings: payload.warnings,
      reviewPath: `/families/${ctx.family.slug}/extensions/import?draft=${draft.id}`,
    };
  }

  async function createDraft(ctx: Context, source: ImportSource, payload: Payload) {
    const draft = await store.createDraftRecord(ctx, source, seal(payload), new Date(Date.now() + DRAFT_TTL_MS), MAX_OPEN_DRAFTS);
    return view(ctx, draft, payload);
  }

  function fromParsed(ctx: Context, parsed: ParsedSource, autoMap = false) {
    if (!parsed.sheets) return createDraft(ctx, parsed.source, buildContacts(parsed.contacts, parsed.links, parsed.warnings));
    const sheets = parsed.sheets.filter((s) => s.rows.length > 1);
    if (!sheets.length) throw new ValidationError("That spreadsheet needs a header row and at least one person");
    if (autoMap) {
      const mapping = guessMapping(sheets[0].rows[0]);
      if (!hasNameColumn(mapping)) throw new ValidationError("No name column was recognized. Send structured people instead.");
      return createDraft(ctx, parsed.source, buildContacts(sheetToContacts(sheets[0].rows, mapping)));
    }
    return createDraft(ctx, parsed.source, { contacts: [], links: [], warnings: [], sheets, sheetIndex: 0 });
  }

  async function extract(ctx: Context, input: { text?: string; files?: Upload[] }, source: ImportSource = "ai") {
    if (!deps.extractor.available()) throw new ValidationError(CONTACT_AI_UNAVAILABLE);
    const prepared = await prepareExtraction(input);
    if (!(await store.claimContactExtraction(ctx.userId, ctx.familyId, aiLimit()))) {
      throw new ValidationError("Your family has reached today's limit for AI imports. Try again tomorrow.");
    }
    const household = (await deps.members(ctx.userId, ctx.familyId)).map((member) => householdName(member.person)).filter(Boolean);
    return createDraft(ctx, source, buildContacts(extractedContacts(await deps.extractor.extract({ ...prepared, household }))));
  }

  async function commit(ctx: Context, draftId: string, body: Record<string, unknown>) {
    const rows = body.rows;
    if (!Array.isArray(rows) || !rows.length) throw new ValidationError("Choose at least one person");
    if (rows.length > COMMIT_MAX_ROWS) throw new ValidationError(`Save up to ${COMMIT_MAX_ROWS} people at a time`);
    const { payload } = await loadDraft(ctx, draftId);
    const draft = await store.lockDraftRecord(ctx, draftId, LEASE_MS);
    if (!draft) throw new ConflictError("This import is already being saved. Wait a moment and try again.");
    const results = { ...draft.results };
    const saved = () => Object.values(results).filter((r) => r.status === "added" || r.status === "updated").length;
    const output: ImportResult[] = [];
    try {
      const byKey = new Map(payload.contacts.map((c) => [c.key, c]));
      const { known, shared } = await loadKnown(ctx);
      const members = await deps.members(ctx.userId, ctx.familyId);
      const relatedMember = (value: string, fallback: string) => resolveRelatedTo(value, members, fallback);
      const pending = payload.contacts.some((c) => c.submissionId)
        ? new Set((await store.listSubmissions(ctx.userId, ctx.familyId)).map((s) => s.id))
        : new Set<string>();
      const index = treeIndex(payload.links);
      const rootKey = typeof body.rootKey === "string" && byKey.has(body.rootKey) ? body.rootKey : "";
      const rootPerson = typeof body.rootPersonId === "string" ? known.get(body.rootPersonId) : undefined;
      const root = rootKey && rootPerson?.household ? rootPerson : null;
      if (root) results[rootKey] = { key: rootKey, status: "skipped", personId: root.id, message: `Matched to ${root.name}` };
      const touched: string[] = root ? [rootKey] : [];

      const saveAddresses = async (personId: string, addresses: ContactAddress[], existing: ContactAddress[]) => {
        const have = new Set(existing.map(addressKey));
        for (const address of addresses) {
          const key = addressKey(address);
          if (have.has(key) || have.size >= ADDRESS_MAX_PER_PERSON) continue;
          const id = await deps.addAddress(ctx.userId, ctx.familyId, personId, address, shared.get(key) ?? null, have.size === 0);
          shared.set(key, id);
          have.add(key);
        }
      };

      const mergeRow = async (row: ImportRow, key: string, target: Known): Promise<ImportResult> => {
        if (!target.editable) throw new ForbiddenError(`${target.name} manages their own details`);
        const contact = byKey.get(key)!;
        const described = root ? describeRelation(index, rootKey, key, contact.sex) : null;
        const wanted = row.details?.relationship;
        const fromTree = Boolean(root && described && (!contact.relationship || contact.relationship === described.label) && wanted === described.label);
        const relatedTo = fromTree && root ? root.id : relatedMember(row.details?.relatedTo || contact.relatedTo, ctx.personId);
        const current = (target.entry?.relationships ?? []).map(({ memberPersonId, relationship, relatedThrough }) => ({
          memberPersonId,
          relationship,
          relatedThrough,
        }));
        const existingRel = current.find((r) => r.memberPersonId === relatedTo);
        const existing = detailsOf({
          ...target,
          notes: target.entry?.notes ?? "",
          relationship: existingRel?.relationship ?? "",
          relatedTo,
          relatedThrough: existingRel?.relatedThrough ?? "",
        });
        const changes = validateMerge(existing, row.details, { lockEmail: target.household, directory: Boolean(target.entry) });
        if (typeof changes === "string") throw new ValidationError(changes);

        const { email, birthDate, sex, notes, relationship, relatedThrough, deceased, addresses = [], ...plain } = changes;
        delete plain.relatedTo;
        const patch: Partial<NewPerson> = { ...plain };
        if (birthDate !== undefined) patch.birthDate = birthDate || null;
        if (sex !== undefined) patch.sex = sex || null;
        const entryPatch: Parameters<TransferDeps["updateEntry"]>[3] = {};
        if (email !== undefined) {
          const holder = email ? [...known.values()].find((k) => k.id !== target.id && k.email === email) : undefined;
          if (holder) throw new ConflictError(`${holder.name} already uses this email. Keep the current email or save it as the alternate.`);
          if (target.entry?.contactEmail || (email && (await deps.emailTaken(email)))) {
            entryPatch.contactEmail = email;
            if (target.entry && !target.entry.contactEmail && target.email) patch.email = null;
          } else patch.email = email || null;
        }
        if (Object.keys(patch).length) await deps.updatePerson(ctx.userId, ctx.familyId, target.id, patch);
        Object.assign(target, plain, {
          email: email ?? target.email,
          birthDate: birthDate ?? target.birthDate,
          sex: sex ?? target.sex,
          deceased: deceased ?? target.deceased,
        });
        if (target.entry) {
          if (notes !== undefined) entryPatch.notes = notes;
          if (deceased !== undefined) entryPatch.deceased = deceased;
          if (relationship !== undefined || relatedThrough !== undefined) {
            const previous = current.find((r) => r.memberPersonId === relatedTo);
            const nextRelationship = relationship ?? previous?.relationship ?? "";
            const nextThrough = relatedThrough ?? previous?.relatedThrough ?? "";
            entryPatch.relationships = [
              ...current.filter((r) => r.memberPersonId !== relatedTo),
              ...(nextRelationship ? [{ memberPersonId: relatedTo, relationship: nextRelationship, relatedThrough: nextThrough }] : []),
            ];
          }
          if (Object.keys(entryPatch).length) await deps.updateEntry(ctx.userId, ctx.familyId, target.entry.id, entryPatch);
          const { relationships, ...saved } = entryPatch;
          target.entry = {
            ...target.entry,
            ...saved,
            relationships: relationships
              ? relationships.map((r) => ({ id: "", memberName: "", label: "", relatedThrough: "", ...r }))
              : target.entry.relationships,
          };
        }
        await saveAddresses(target.id, addresses, target.addresses);
        target.addresses = [...target.addresses, ...addresses];
        return { key, status: "updated", personId: target.id, merged: true, message: `Merged into ${target.name}` };
      };

      const saveRow = async (row: ImportRow, contact: DraftContact): Promise<ImportResult> => {
        const { key } = contact;
        const target = typeof row.matchPersonId === "string" ? known.get(row.matchPersonId) : undefined;
        if (row.action === "skip" && typeof row.mergedIntoKey === "string") {
          const into = results[row.mergedIntoKey];
          if (row.mergedIntoKey === key || !into?.personId || (into.status !== "added" && into.status !== "updated")) {
            throw new ValidationError("The entry this was merged into has not been saved");
          }
          return { key, status: "updated", personId: into.personId, merged: true, message: "Merged with another entry in this import" };
        }
        if (row.action === "skip") return { key, status: "skipped", ...(target ? { personId: target.id } : {}) };
        if (row.action !== "add" && row.action !== "fill" && row.action !== "merge") throw new ValidationError("Unknown action");
        if (saved() >= IMPORT_MAX_PEOPLE) throw new ValidationError(`One import can add up to ${IMPORT_MAX_PEOPLE} people`);
        if (contact.submissionId && !pending.has(contact.submissionId)) throw new ConflictError("This submission was already handled");
        if (row.action === "merge") {
          if (!target) throw new ValidationError("Choose the existing person to update");
          return mergeRow(row, key, target);
        }
        const d = applyEdits(contact, row.details);
        if (typeof d === "string") throw new ValidationError(d);
        const sameEmail = d.email ? [...known.values()].find((k) => k.email === d.email) : undefined;

        const relatedTo = relatedMember(d.relatedTo, ctx.personId);
        let relation: Relation | null = d.relationship ? { memberPersonId: relatedTo, relationship: d.relationship, relatedThrough: d.relatedThrough } : null;
        let group = directoryGroupFor(d.relationship);
        if (root) {
          const described = describeRelation(index, rootKey, key, d.sex);
          const keepTree = described && (!d.relationship || d.relationship === described.label) && (!d.relatedTo || relatedTo === root.id);
          if (keepTree && described) {
            relation = { memberPersonId: root.id, relationship: described.label, relatedThrough: d.relatedThrough };
            group = root.id === ctx.personId ? described.group : "other";
          }
        }

        if (row.action === "fill") {
          if (!target) throw new ValidationError("Choose the existing person to update");
          if (!target.editable) throw new ForbiddenError(`${target.name} manages their own details`);
          const patch: Partial<NewPerson> = {};
          for (const f of ["middleName", "familyName", "preferredName", "suffix", "maidenName", "altEmail", "phone", "birthDate", "sex"] as const) {
            if (!target[f] && d[f]) patch[f] = d[f];
          }
          const entryPatch: Parameters<TransferDeps["updateEntry"]>[3] = {};
          if (!target.email && d.email && !sameEmail) {
            if (target.household) {
              // A household member's sign-in email is set from their profile.
              if (!target.altEmail) patch.altEmail = d.email;
            } else if (await deps.emailTaken(d.email)) entryPatch.contactEmail = d.email;
            else patch.email = d.email;
          }
          const finalEmail = target.email || patch.email || entryPatch.contactEmail;
          if (patch.altEmail && patch.altEmail === finalEmail) delete patch.altEmail;
          if (Object.keys(patch).length) await deps.updatePerson(ctx.userId, ctx.familyId, target.id, patch);
          Object.assign(target, patch, entryPatch.contactEmail ? { email: entryPatch.contactEmail } : {});
          if (target.entry) {
            if (!target.entry.notes && d.notes) entryPatch.notes = d.notes;
            if (d.deceased && !target.entry.deceased) entryPatch.deceased = true;
            const current = target.entry.relationships.map(({ memberPersonId, relationship, relatedThrough }) => ({
              memberPersonId,
              relationship,
              relatedThrough,
            }));
            if (relation && !current.some((r) => r.memberPersonId === relation.memberPersonId)) entryPatch.relationships = [...current, relation];
            else if (relation?.relatedThrough) {
              const have = current.find((r) => r.memberPersonId === relation.memberPersonId);
              if (have && !have.relatedThrough) {
                entryPatch.relationships = current.map((r) => (r.memberPersonId === relation.memberPersonId ? { ...r, relatedThrough: relation.relatedThrough } : r));
              }
            }
            if (Object.keys(entryPatch).length) await deps.updateEntry(ctx.userId, ctx.familyId, target.entry.id, entryPatch);
          }
          await saveAddresses(target.id, d.addresses, target.addresses);
          return { key, status: "updated", personId: target.id };
        }

        if (sameEmail) throw new ConflictError(`${sameEmail.name} already uses this email. Merge their details or remove the email.`);
        const person: NewPerson = {
          givenName: d.givenName,
          middleName: d.middleName,
          familyName: d.familyName,
          preferredName: d.preferredName,
          suffix: d.suffix,
          maidenName: d.maidenName,
          email: d.email || null,
          altEmail: d.altEmail,
          phone: d.phone,
          birthDate: d.birthDate || null,
          sex: d.sex || null,
        };
        const destination = row.destination ?? "directory";
        let personId: string;
        let message: string | undefined;
        if (destination === "directory") {
          const taken = d.email ? await deps.emailTaken(d.email) : false;
          personId = await deps.createDirectoryPerson(
            ctx.userId,
            ctx.familyId,
            taken ? { ...person, email: null } : person,
            { relationship: group, notes: d.notes, contactEmail: taken ? d.email : "", deceased: d.deceased, relationships: relation ? [relation] : [] },
          );
        } else if ((HOUSEHOLD_DESTINATIONS as readonly string[]).includes(destination)) {
          if (d.deceased) throw new ValidationError("Add deceased people to the extended family directory");
          const send = row.sendInvite === true;
          const added = await deps.addMember(ctx.actor, ctx.familyId, { ...person, kinship: destination }, { holdInviteEmail: true, newPersonOnly: true });
          personId = added.personId;
          if (d.email && !send) message = "Invitation not sent yet. You can send it from their profile.";
          if (d.email && send) {
            try {
              await deps.sendInvite(ctx.actor, ctx.familyId, personId);
              message = "Invitation sent";
            } catch {
              message = "Added, but the invitation could not be sent. You can resend it from their profile.";
            }
          }
        } else throw new ValidationError("Unknown destination");

        known.set(personId, {
          ...d,
          id: personId,
          name: contactName(d),
          household: destination !== "directory",
          editable: true,
          showAddresses: true,
          showLinks: true,
          entry: null,
        });
        try {
          await saveAddresses(personId, d.addresses, []);
        } catch (error) {
          console.error("Imported address failed", error instanceof Error ? error.name : "unknown");
          message = "Added, but an address could not be saved";
        }
        return { key, status: "added", personId, ...(message ? { message } : {}) };
      };

      for (const row of rows as ImportRow[]) {
        const contact = isObject(row) ? byKey.get(row.key) : undefined;
        if (!contact) throw new ValidationError("That person is not in this import");
        const previous = results[contact.key];
        if (previous && previous.status !== "skipped") {
          output.push(previous);
          continue;
        }
        if (root && contact.key === rootKey) {
          output.push(previous);
          continue;
        }
        let result: ImportResult;
        try {
          result = await saveRow(row, contact);
        } catch (error) {
          const mapped = apiError(error);
          if (!mapped) console.error("Contact import row failed", error instanceof Error ? error.name : "unknown");
          output.push({ key: contact.key, status: "failed", message: mapped?.body.error ?? "This person could not be saved" });
          continue;
        }
        results[contact.key] = result;
        output.push(result);
        if (result.personId) touched.push(contact.key);
        if (result.status !== "skipped") {
          await store.saveDraftResults(ctx, draftId, results, false);
          if (contact.submissionId) {
            pending.delete(contact.submissionId);
            await store.deleteSubmission(ctx.userId, ctx.familyId, contact.submissionId);
          }
        }
      }

      if (payload.links.length && touched.length) {
        const changed = new Set(touched);
        const existing = [...(await deps.householdLinks(ctx.userId, ctx.familyId)), ...(await store.listTreeLinks(ctx.userId, ctx.familyId))];
        const seen = new Set(existing.map(linkKey));
        const edges = existing.map((l) => ({ fromPersonId: l.from, toPersonId: l.to, type: l.type }));
        const fresh: TreeLink[] = [];
        for (const l of payload.links) {
          if (!changed.has(l.from) && !changed.has(l.to)) continue;
          const from = results[l.from]?.personId;
          const to = results[l.to]?.personId;
          if (!from || !to || from === to) continue;
          const link = canonicalLink({ from, to, type: l.type });
          const edge = { fromPersonId: link.from, toPersonId: link.to, type: link.type };
          if (seen.has(linkKey(link)) || wouldCycle(edges, edge)) continue;
          seen.add(linkKey(link));
          edges.push(edge);
          fresh.push(link);
        }
        await store.addTreeLinks(ctx.userId, ctx.familyId, fresh);
      }
      return { results: output, saved: saved() };
    } finally {
      await store.saveDraftResults(ctx, draftId, results, true);
    }
  }

  return {
    async status(actor: Actor, familyRef: string): Promise<TransferStatus> {
      const ctx = await context(actor, familyRef, false);
      const canManage = canManageFamilyMembers(ctx.member);
      const oauth = canManage && !isProxying(actor);
      return {
        canManage,
        personId: ctx.personId,
        ai: canManage && deps.extractor.available(),
        google: oauth && providerConfigured("google"),
        microsoft: oauth && providerConfigured("microsoft"),
        drafts: canManage ? await store.listDraftRecords(ctx) : [],
      };
    },

    async importFile(actor: Actor, familyRef: string, file: Upload) {
      const ctx = await context(actor, familyRef);
      return fromParsed(ctx, parseContactFile(file));
    },

    async preview(actor: Actor, familyRef: string, body: Record<string, unknown>) {
      const ctx = await context(actor, familyRef);
      if (typeof body.content === "string" && body.content.trim()) {
        return fromParsed(ctx, parseContactText(body.content, typeof body.format === "string" ? body.format : undefined), true);
      }
      if (Array.isArray(body.people) && body.people.length) {
        if (body.people.length > 1000) throw new ValidationError("Send up to 1000 people at a time");
        return createDraft(ctx, body.source === "device" ? "device" : "assistant", buildContacts(body.people as RawContact[]));
      }
      throw new ValidationError("Provide people or file content");
    },

    async extract(actor: Actor, familyRef: string, input: { text?: string; files?: Upload[] }) {
      return extract(await context(actor, familyRef), input);
    },

    /** Content posted from another app's share menu. */
    async receiveShare(actor: Actor, input: { file?: Upload; text?: string }) {
      const ctx = await context(actor, null);
      const content = input.file ? input.file.data.toString("utf8") : (input.text ?? "");
      if (looksLikeVcard(content) || looksLikeGedcom(content)) return fromParsed(ctx, { ...parseContactText(content), source: "share" });
      if (!input.text?.trim()) throw new ValidationError("Nothing was shared");
      // Free text would spend AI budget, so it waits for the editor to confirm in the app.
      return createDraft(ctx, "share", { contacts: [], links: [], warnings: [], pendingText: input.text.trim().slice(0, CONTACT_AI_MAX_CHARS) });
    },

    async getDraft(actor: Actor, familyRef: string, id: string) {
      const ctx = await context(actor, familyRef);
      const { draft, payload } = await loadDraft(ctx, id);
      return view(ctx, draft, payload);
    },

    async discardDraft(actor: Actor, familyRef: string, id: string) {
      await store.deleteDraftRecord(await context(actor, familyRef), id);
    },

    async mapSheet(actor: Actor, familyRef: string, id: string, body: Record<string, unknown>) {
      const ctx = await context(actor, familyRef);
      const { draft, payload } = await loadDraft(ctx, id);
      if (!payload.sheets) throw new ValidationError("This import has no columns to match");
      const index = wholeNumber(body.sheetIndex, payload.sheetIndex ?? 0, 0, payload.sheets.length - 1, "Sheet");
      let next: Payload = { ...payload, sheetIndex: index };
      if (body.mapping !== undefined) {
        const sheet = payload.sheets[index];
        if (!Array.isArray(body.mapping) || body.mapping.length !== sheet.rows[0].length) throw new ValidationError("Invalid column mapping");
        const mapping = body.mapping.map((m) => (parseMapping(m) ? (m as string) : ""));
        if (!hasNameColumn(mapping)) throw new ValidationError("Choose a column for names");
        next = buildContacts(sheetToContacts(sheet.rows, mapping));
      }
      await store.updateDraftPayload(ctx, id, seal(next));
      return view(ctx, draft, next);
    },

    async commit(actor: Actor, familyRef: string, id: string, body: Record<string, unknown>) {
      return commit(await context(actor, familyRef), id, body);
    },

    async export(actor: Actor, familyRef: string, query: { format?: string; scope?: string; people?: string; notes?: string }) {
      const ctx = await context(actor, familyRef, false);
      const format = (query.format || "vcard") as ExportFormat;
      if (!EXPORT_FORMATS.includes(format)) throw new ValidationError("Choose vcard, csv, or gedcom");
      const ids = new Set((query.people ?? "").split(",").map((s) => s.trim()).filter(Boolean));
      const selfOnly = ids.size === 1 && ids.has(ctx.personId);
      if (!selfOnly && !canManageFamilyMembers(ctx.member)) throw new ForbiddenError("You can only export your own contact card");
      const scope = query.scope || "all";
      if (!["all", "members", "directory"].includes(scope)) throw new ValidationError("Choose all, members, or directory");
      const { known } = await loadKnown(ctx, selfOnly ? ctx.personId : undefined);
      const chosen = [...known.values()].filter((k) =>
        ids.size ? ids.has(k.id) : scope === "all" || (scope === "members" ? k.household : Boolean(k.entry)),
      );
      if (!chosen.length) throw new NotFoundError("No people to export");
      const people: ExportPerson[] = chosen.map((k) => ({
        ...detailsOf({ ...k, notes: "", relationship: "" }),
        id: k.id,
        displayName: k.name,
        notes: query.notes === "1" || query.notes === "true" ? (k.entry?.notes ?? "") : "",
        relationship: k.entry?.relationships.find((r) => r.memberPersonId === ctx.personId)?.relationship ?? "",
        relatedThrough: k.entry?.relationships.find((r) => r.memberPersonId === ctx.personId)?.relatedThrough ?? "",
      }));
      let content: string;
      if (format === "vcard") content = buildVcards(people);
      else if (format === "csv") content = buildCsv(people);
      else {
        const links = [...(await deps.householdLinks(ctx.userId, ctx.familyId)), ...(await store.listTreeLinks(ctx.userId, ctx.familyId))];
        const unique = new Map(links.filter((l) => known.get(l.from)?.showLinks && known.get(l.to)?.showLinks).map((l) => [linkKey(l), l]));
        content = buildGedcom(people, [...unique.values()]);
      }
      const base = (people.length === 1 ? people[0].displayName : `${ctx.family.slug}-contacts`)
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
      const file = EXPORT_FILES[format];
      return { filename: `${base || "contacts"}.${file.extension}`, contentType: file.contentType, content };
    },

    async startProvider(actor: Actor, familyRef: string, provider: string, section: string) {
      const ctx = await context(actor, familyRef);
      if (!isContactProvider(provider)) throw new NotFoundError("Unknown contact source");
      if (isProxying(actor) || actor.method !== "session") throw new ForbiddenError("Connect from your own account in the app");
      return startContactsOAuth({
        provider,
        userId: ctx.userId,
        familyId: ctx.familyId,
        familySlug: ctx.family.slug,
        section: section === "members" ? "members" : "extensions",
      });
    },

    async finishProvider(actor: Actor, provider: ContactProvider, state: ContactsOAuthState, code: string) {
      if (isProxying(actor) || state.provider !== provider || state.userId !== actor.userId) throw new ForbiddenError("Session mismatch");
      const ctx = await context(actor, state.familyId);
      const draft = await createDraft(ctx, provider, buildContacts(await deps.fetchContacts(state, code)));
      return `/families/${ctx.family.slug}/${state.section}/import?draft=${draft.id}`;
    },

    async entryQueue(actor: Actor, familyRef: string) {
      const ctx = await context(actor, familyRef);
      const links = await store.listEntryLinks(ctx.userId, ctx.familyId);
      const labels = new Map(links.map((l) => [l.id, l.label]));
      const submissions: EntrySubmission[] = (await store.listSubmissions(ctx.userId, ctx.familyId)).map((s) => ({
        id: s.id,
        linkLabel: labels.get(s.linkId) ?? "",
        createdAt: s.createdAt,
        contact: open<ContactDetails>(s.payloadCipher),
      }));
      return { links, submissions };
    },

    async createEntryLink(actor: Actor, familyRef: string, body: Record<string, unknown>) {
      const ctx = await context(actor, familyRef);
      const label = line(body.label) || "Family contacts";
      if (label.length > 80) throw new ValidationError("Label must be 80 characters or fewer");
      const days = wholeNumber(body.days, 14, 1, 90, "Days");
      const maxSubmissions = wholeNumber(body.maxSubmissions, 50, 1, 200, "Submission limit");
      const active = (await store.listEntryLinks(ctx.userId, ctx.familyId)).filter((l) => !l.revokedAt && Date.parse(l.expiresAt) > Date.now());
      if (active.length >= MAX_ACTIVE_LINKS) throw new ValidationError("Revoke an old link before creating another");
      const token = randomBytes(24).toString("base64url");
      const link = await store.createEntryLink(ctx, { label, tokenHash: hashToken(token), maxSubmissions, expiresAt: new Date(Date.now() + days * 86_400_000) });
      return { link, url: new URL(`/contact-form/${token}`, appOrigin()).toString() };
    },

    async revokeEntryLink(actor: Actor, familyRef: string, id: string) {
      const ctx = await context(actor, familyRef);
      if (!(await store.revokeEntryLink(ctx.userId, ctx.familyId, id))) throw new NotFoundError("Link not found");
    },

    async rejectSubmission(actor: Actor, familyRef: string, id: string) {
      const ctx = await context(actor, familyRef);
      if (!(await store.deleteSubmission(ctx.userId, ctx.familyId, id))) throw new NotFoundError("Submission not found");
    },

    async reviewSubmissions(actor: Actor, familyRef: string, ids: unknown) {
      const ctx = await context(actor, familyRef);
      const wanted = Array.isArray(ids) && ids.length ? new Set(ids) : null;
      const chosen = (await store.listSubmissions(ctx.userId, ctx.familyId)).filter((s) => !wanted || wanted.has(s.id)).slice(0, IMPORT_MAX_PEOPLE);
      if (!chosen.length) throw new ValidationError("There are no submissions to review");
      const contacts = chosen.map((s, i) => ({ ...open<ContactDetails>(s.payloadCipher), key: `c${i + 1}`, groups: [], dropped: [], submissionId: s.id }));
      return createDraft(ctx, "self-entry", { contacts, links: [], warnings: [] });
    },
  };
}

export type ContactTransferService = ReturnType<typeof createContactTransferService>;

const FORM_CLOSED = "This form is closed or the link is no longer valid";

export function createContactFormService(store: Pick<typeof records, "entryFormFamily" | "submitEntry"> = records) {
  const hash = (token: string) => {
    if (!/^[A-Za-z0-9_-]{32}$/.test(token)) throw new NotFoundError(FORM_CLOSED);
    return hashToken(token);
  };
  return {
    async get(token: string) {
      const familyName = await store.entryFormFamily(hash(token));
      if (familyName === null) throw new NotFoundError(FORM_CLOSED);
      return { familyName };
    },
    async submit(token: string, body: Record<string, unknown>) {
      const tokenHash = hash(token);
      // Only automated submitters fill in the hidden field.
      if (line(body.website)) return { ok: true };
      if (!line(body.givenName)) throw new ValidationError("First name is required");
      const addresses = Array.isArray(body.addresses) ? body.addresses.slice(0, 1) : [];
      const details = applyEdits(detailsOf(normalizeContact({}, "")), {
        givenName: line(body.givenName),
        middleName: line(body.middleName),
        familyName: line(body.familyName),
        preferredName: line(body.preferredName),
        email: line(body.email),
        phone: line(body.phone),
        birthDate: line(body.birthDate),
        relationship: line(body.relationship),
        notes: typeof body.notes === "string" ? body.notes : "",
        addresses: addresses as ContactAddress[],
      });
      if (typeof details === "string") throw new ValidationError(details.replace(" Complete it or skip it.", ""));
      if (!details.email && !details.phone && !details.addresses.length) throw new ValidationError("Add an email, phone number, or address");
      if (!(await store.submitEntry(tokenHash, seal(details)))) throw new NotFoundError(FORM_CLOSED);
      return { ok: true };
    },
  };
}
