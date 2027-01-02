import { z } from "zod";
import { defaultMerge, effectiveChanges, MERGE_FIELDS, offeredValues, type MergeField } from "@/lib/contacts/merge";
import { cleanAddress, contactName, missingAddressFields } from "@/lib/contacts/normalize";
import {
  EXPORT_FORMATS,
  HOUSEHOLD_DESTINATIONS,
  IMPORT_BATCH_SIZE,
  IMPORT_MAX_PEOPLE,
  type ContactDestination,
  type ContactDetails,
  type DraftView,
  type ImportAction,
  type ImportResult,
  type ImportRow,
} from "@/lib/contacts/types";
import { MEAL_PREP_KINDS, MEAL_SLOTS } from "@/lib/meal-rules";
import { MAX_COLOR_NAME, MAX_PALETTE_COLORS, MAX_PALETTE_NOTES } from "@/lib/palette";
import { ACCESS_ROLES, CONNECTION_RELATIONSHIPS, KINSHIPS } from "@/server/family/constants";
import { BUILTIN_FIELD_KEYS, VALUE_KINDS, VISIBILITIES } from "@/server/privacy/constants";
import { ValidationError } from "@/server/tenancy/errors";
import { RESPONSIBILITY_TOOLS } from "@/server/tools/responsibility-tools";
import { group, idParam, type ToolDefinition, type ToolInput, type ToolOutput } from "@/server/tools/types";
import { RESPONSIBILITY_PRIORITIES, TURN_INTERVALS, TURN_KINDS } from "@/server/turns/constants";

const str = (description?: string) => (description ? z.string().describe(description) : z.string());
const opt = (description?: string) => str(description).optional();
const flag = (description?: string) => (description ? z.boolean().describe(description) : z.boolean()).optional();
const date = (description = "Date") => z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe(`${description} as YYYY-MM-DD.`);
const birthDate = (description = "Birth date") =>
  z
    .string()
    .regex(/^(\d{4}(-\d{2}(-\d{2})?)?|--\d{2}(-\d{2})?)$/)
    .describe(`${description} as YYYY, YYYY-MM, YYYY-MM-DD, --MM, or --MM-DD.`);
const int = (description: string) => z.number().int().describe(description);
const list = (description?: string) => (description ? z.array(z.string()).describe(description) : z.array(z.string()));
const sex = z.enum(["Male", "Female"]).nullable().optional();
const visibility = z.enum(VISIBILITIES).describe("Who can see it: public, immediate family, extended family, or private.");
const valueKind = z.enum(VALUE_KINDS).describe("Kind of value. Defaults to short text.");
const timeZone = opt("IANA time zone, such as America/Denver.");

const profile = group("profile");
const families = group("families");
const extended = group("extended");
const messages = group("messages");
const fields = group("fields");
const turns = group("turns");
const calendar = group("calendar");
const lists = group("lists");
const school = group("school");
const meals = group("meals");
const notes = group("notes");

const F = "/families/:familyId" as const;
const T = `${F}/turns/:turnSlug` as const;
const M = `${F}/meals` as const;

const profileShape = {
  givenName: opt(),
  middleName: opt(),
  familyName: opt(),
  preferredName: opt(),
  familyTitle: opt('What the household calls this person, such as "Mom".'),
  suffix: opt('Name suffix, such as "Jr." or "III".'),
  maidenName: opt("Family name before marriage."),
  profileColor: str("Color shown on the caller's avatar and calendar events, as #rrggbb. Null removes it.").nullable().optional(),
  displayName: opt(),
  bio: opt("Biography as plain text or simple HTML."),
  birthDate: birthDate("Birth date").nullable().optional(),
  sex,
  phone: opt(),
  altEmail: opt("Alternate email."),
  slug: opt("URL slug."),
};

const paletteColors = (description: string) =>
  z
    .array(z.object({ hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).describe("Color as #rrggbb."), name: z.string().max(MAX_COLOR_NAME).optional().describe("Color name. Omit to use the closest common name.") }))
    .max(MAX_PALETTE_COLORS)
    .optional()
    .describe(description);

const familyShape = { name: str("Family name."), description: opt(), slug: opt("URL slug.") };

const turnShape = {
  title: str(),
  description: opt(),
  interval: z.enum(TURN_INTERVALS).optional().describe("How often it repeats."),
  intervalLabel: opt('Label used when interval is "other".'),
  weekday: int("0 is Sunday through 6 is Saturday.").nullable().optional(),
  whenValue: int(
    "For responsibilities: daily 0-2 (morning, afternoon, evening), weekly 0-6 (Sunday first), monthly 1-31, yearly 1-12.",
  )
    .nullable()
    .optional(),
  nextDate: date("Next date").nullable().optional(),
  trackCompletion: flag(),
  trackIfDone: flag(),
  requiresCheck: flag("Whether someone else must check the work."),
  kind: z.enum(TURN_KINDS).optional(),
  rotate: flag("Whether participants take turns."),
  participantPersonIds: list("Person IDs in rotation order."),
  slotNames: list().optional(),
  taskTitles: list("Task titles only. Prefer tasks when a task needs instructions or a checklist.").optional(),
  tasks: z
    .array(
      z.object({
        title: str("Task title."),
        instructions: opt("How to accomplish the task. A task uses instructions or a checklist, not both."),
        checklist: list("Checklist item titles. A task uses a checklist or instructions, not both.").optional(),
      }),
    )
    .optional()
    .describe("Responsibility tasks. Each task may include instructions or a checklist."),
  deadline: opt("Goal date for a one-time responsibility, YYYY-MM-DD or ISO timestamp.").nullable(),
  timeZone,
  priority: z.enum(RESPONSIBILITY_PRIORITIES).optional(),
  tags: list().optional(),
  reminderBeforeMinutes: int("Minutes before the due time to remind.").nullable().optional(),
};
const turnPatch = z.object(turnShape).omit({ kind: true }).partial().shape;

const eventShape = {
  title: str(),
  startsAt: str("Start as an ISO 8601 timestamp with offset. For an all-day event, the first day as YYYY-MM-DD."),
  endsAt: str(
    "End as an ISO 8601 timestamp with offset. For an all-day event, the day after the last day as YYYY-MM-DD. The same date as startsAt also means a single day.",
  ),
  description: opt(),
  location: opt(),
  allDay: flag("True for an event that lasts whole days."),
  timeZone,
  destination: z
    .enum(["personal", "family"])
    .describe('"personal" is the caller\'s own calendar and "family" is the shared family calendar. Family members can see both.'),
};

const taskShape = { title: str(), notes: opt(), due: date("Due date").nullable().optional(), completed: flag() };

const ruleSetShape = {
  name: str(),
  isDefault: flag(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional().describe("0 is Sunday. Empty means every day."),
  requiresPermission: flag("Whether a parent must allow it for a date."),
  birthdayOnly: flag(),
  instructions: opt("Plain-text guidance for meals that use this rule set."),
};
const mealShape = {
  name: str("Short meal name."),
  items: z.array(z.object({ name: str(), recipeId: opt("ID of a linked recipe, from recipes_list. Keep it when editing.").nullable() })).optional().describe("The dishes and components of the meal."),
  ruleSetId: opt("Rule set ID. Only parents who manage meals can choose one.").nullable(),
  submit: flag("True to submit for review. False saves a draft."),
  requestId: opt("Meal suggestion request this answers.").nullable(),
};
const prepShape = {
  date: date("Meal date"),
  kind: z.enum(MEAL_PREP_KINDS).describe('"prep" is a preparation step and "need" is something to get.'),
  title: str(),
  dueDate: date("Due date").optional(),
  time: opt("Time as HH:MM in 24-hour form.").nullable(),
  timeZone,
  addToCalendar: flag(),
  destination: z.enum(["personal", "family"]).optional(),
};

function filterEvents(result: ToolOutput, input: ToolInput): ToolOutput {
  const from = typeof input.from === "string" ? Date.parse(input.from) : Number.NEGATIVE_INFINITY;
  const to = typeof input.to === "string" ? Date.parse(input.to) + 86_400_000 : Number.POSITIVE_INFINITY;
  const events = (Array.isArray(result.events) ? result.events : []) as Array<{ startsAt: string; endsAt: string }>;
  return {
    events: events
      .filter((event) => Date.parse(event.endsAt || event.startsAt) >= from && Date.parse(event.startsAt) < to)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
  };
}

const C = `${F}/contacts` as const;
const contactsPath = (input: ToolInput, path: string) => `/families/${encodeURIComponent(String(input.familyId))}/contacts/${path}`;
const contactAddress = z.object({ label: opt(), line1: opt("Street address."), line2: opt(), city: opt(), region: opt("State or province."), postalCode: opt(), country: opt() });
const contactShape = {
  givenName: opt(),
  middleName: opt(),
  familyName: opt(),
  preferredName: opt(),
  suffix: opt("Name suffix such as Jr. or III."),
  maidenName: opt("Family name before marriage."),
  birthDate: date("Birth date").optional(),
  sex: z.enum(["Male", "Female"]).optional().describe("Male or Female. Set this from the source, or from the name and other clues when gender is clear."),
  deceased: flag(),
  notes: opt(),
  relatedTo: opt("Household member this person is related to, such as Jason."),
  relationship: opt('Kinship such as "Brother" or "Niece".'),
  relatedThrough: opt("The connecting relative, such as Sister."),
  addresses: z.array(contactAddress).max(5).optional(),
};

function presentDraft(draft: DraftView, query = ""): ToolOutput {
  const q = query.trim().toLowerCase();
  const found = draft.contacts.filter((c) => !q || `${contactName(c)} ${c.email} ${c.phone}`.toLowerCase().includes(q));
  const shown = found.slice(0, IMPORT_MAX_PEOPLE);
  const keys = new Set(shown.map((c) => c.key));
  return {
    importId: draft.id,
    source: draft.source,
    expiresAt: draft.expiresAt,
    reviewPath: draft.reviewPath,
    total: draft.contacts.length,
    warnings: found.length > shown.length ? [...draft.warnings, `Showing ${shown.length} of ${found.length} people. Call again with importId and query to find others.`] : draft.warnings,
    people: shown.map(({ groups, dropped, match, matches, repeatOf, result, ...c }) => ({
      ...Object.fromEntries(Object.entries(c).filter(([k, v]) => k !== "submissionId" && v !== "" && v !== false && !(Array.isArray(v) && !v.length))),
      ...(groups.length ? { groups } : {}),
      ...(dropped.length ? { dropped } : {}),
      ...(match ? { duplicateOf: match } : {}),
      ...(matches && matches.length > 1 ? { otherDuplicates: matches.slice(1) } : {}),
      ...(repeatOf ? { repeatsInImport: repeatOf } : {}),
      ...(result ? { result } : {}),
    })),
    ...(draft.links.length ? { links: draft.links.filter((l) => keys.has(l.from) && keys.has(l.to)) } : {}),
  };
}

type ConfirmRow = { key: string; action?: ImportAction; overwrite?: MergeField[]; destination?: ContactDestination; sendInvite?: boolean; details?: Partial<ContactDetails> };

const CONTACT_TOOLS: ToolDefinition[] = [
  {
    name: "contacts_import_preview",
    title: "Preview a contact import",
    group: "extended",
    risk: "write",
    routes: [`POST ${C}/imports/preview`, `GET ${C}/imports/:id`],
    description:
      "Start importing people. Send structured people, or the text of a vCard, CSV, or GEDCOM file. Nothing is added yet: this returns an importId, the people found with their keys, possible duplicates, and details that were dropped. Show the result to the user, then call contacts_import_confirm. Send only importId to reopen an earlier preview.",
    input: z.object({
      familyId: idParam("familyId"),
      people: z
        .array(z.object({ fullName: opt("Full name, when first and last are not separate."), ...contactShape, emails: list().optional(), phones: list().optional() }))
        .max(IMPORT_MAX_PEOPLE)
        .optional(),
      content: opt("Text of a vCard, CSV, or GEDCOM file."),
      format: z.enum(EXPORT_FORMATS).optional().describe("Format of content. Detected when omitted."),
      importId: idParam("importId").optional().describe("Reopen an earlier preview."),
      query: opt("Only return people whose name, email, or phone contains this."),
    }),
    async run(input, { api }) {
      const result = input.importId
        ? await api("GET", contactsPath(input, `imports/${encodeURIComponent(String(input.importId))}`))
        : await api("POST", contactsPath(input, "imports/preview"), { people: input.people, content: input.content, format: input.format });
      return presentDraft(result.draft as DraftView, String(input.query ?? ""));
    },
  },
  {
    name: "contacts_import_confirm",
    title: "Import contacts",
    group: "extended",
    risk: "confirm",
    routes: [`POST ${C}/imports/:id/commit`],
    description:
      "Save chosen people from a contacts_import_preview. People go to the extended family directory by default. Possible duplicates are skipped unless you choose fill, merge, or add. Safe to retry: people already saved are not added again.",
    input: z.object({
      familyId: idParam("familyId"),
      importId: idParam("importId").describe("From contacts_import_preview."),
      people: z
        .array(
          z.object({
            key: str("The person's key from the preview."),
            name: opt("The person's name, shown to the user when approving."),
            action: z.enum(["add", "fill", "merge", "skip"]).optional().describe('"fill" completes empty fields of the matched duplicate. "merge" does that and also replaces the fields listed in overwrite.'),
            overwrite: z.array(z.enum(MERGE_FIELDS)).optional().describe("With merge: fields of the existing person to replace with the imported value."),
            destination: z.enum(["directory", ...HOUSEHOLD_DESTINATIONS]).optional().describe("Defaults to directory. Other values add a household member."),
            sendInvite: flag("Email an invitation now for a new household member. Off by default."),
            details: z.object({ ...contactShape, email: opt(), altEmail: opt(), phone: opt() }).optional().describe("Corrections to the previewed details."),
          }),
        )
        .min(1)
        .max(IMPORT_MAX_PEOPLE),
      defaultCountry: opt("Country for addresses that have none."),
      skipIncompleteAddresses: flag("Leave out addresses that are missing required parts."),
      rootKey: opt("For family trees: key of the person in the file who is already in the household."),
      rootPersonId: opt("Household member matching rootKey. Defaults to the caller."),
    }),
    async run(input, { api }) {
      const path = contactsPath(input, `imports/${encodeURIComponent(String(input.importId))}`);
      const draft = (await api("GET", path)).draft as DraftView;
      const byKey = new Map(draft.contacts.map((c) => [c.key, c]));
      const confirming = input.people as ConfirmRow[];
      const caller = confirming.some((r) => r.action === "merge") ? String((await api("GET", contactsPath(input, "status"))).personId) : "";
      const rows: ImportRow[] = confirming.map((row) => {
        const c = byKey.get(row.key);
        if (!c) throw new ValidationError(`${row.key} is not in this import`);
        const repeat = c.repeatOf && (input.people as ConfirmRow[]).some((r) => r.key === c.repeatOf!.key && r.action !== "skip");
        const action = row.action ?? (c.match || repeat ? "skip" : "add");
        const addresses = (row.details?.addresses ?? c.addresses)
          .map((a) => cleanAddress({ ...a, country: a.country || String(input.defaultCountry ?? "") }))
          .filter((a) => !input.skipIncompleteAddresses || !missingAddressFields(a).length);
        const person = c.match && draft.matchedPeople?.[c.match.personId];
        if (action === "merge" && person) {
          const existing = { ...person.details, relationship: person.relationships[caller] ?? "" };
          const incoming = { ...c, ...row.details, addresses };
          const rules = { lockEmail: person.household, directory: person.directory };
          const offered = offeredValues(existing, incoming, rules);
          const chosen = Object.fromEntries((row.overwrite ?? []).filter((f) => offered[f]).map((f) => [f, offered[f]]));
          const details = effectiveChanges(existing, { ...defaultMerge(existing, incoming, rules), ...chosen }, rules);
          return { key: row.key, action, destination: "directory", matchPersonId: person.personId, details };
        }
        return { key: row.key, action, destination: row.destination ?? "directory", matchPersonId: c.match?.personId, sendInvite: row.sendInvite, details: { ...row.details, addresses } };
      });
      let root = {};
      if (input.rootKey) {
        const rootPersonId = input.rootPersonId ?? (await api("GET", contactsPath(input, "status"))).personId;
        root = { rootKey: input.rootKey, rootPersonId };
      }
      const results: ImportResult[] = [];
      for (let i = 0; i < rows.length; i += IMPORT_BATCH_SIZE) {
        const saved = await api("POST", `${path}/commit`, { rows: rows.slice(i, i + IMPORT_BATCH_SIZE), ...root });
        results.push(...(saved.results as ImportResult[]));
      }
      return { results: results.map((r) => ({ ...r, name: contactName(byKey.get(r.key)!) })) };
    },
  },
  {
    name: "contacts_export",
    title: "Export contacts",
    group: "extended",
    risk: "read",
    routes: [`GET ${C}/export`],
    description:
      "Export people as a vCard (.vcf), CSV, or GEDCOM file. Returns a filename and the file contents. Family owners and editors can export anyone; other members can export only themselves by passing their own person ID.",
    input: z.object({
      familyId: idParam("familyId"),
      format: z.enum(EXPORT_FORMATS).optional().describe("Defaults to vcard."),
      scope: z.enum(["all", "members", "directory"]).optional().describe("Household members, the extended family directory, or everyone. Defaults to all."),
      personIds: list("Export only these people.").optional(),
      includeNotes: flag("Include directory notes. Off by default."),
    }),
    async run(input, { api }) {
      const search = new URLSearchParams({ format: String(input.format ?? "vcard"), scope: String(input.scope ?? "all") });
      const ids = (input.personIds ?? []) as string[];
      if (ids.length) search.set("people", ids.join(","));
      if (input.includeNotes) search.set("notes", "1");
      return api("GET", contactsPath(input, `export?${search}`));
    },
  },
];

export const ROUTE_TOOLS: ToolDefinition[] = [
  notes("notes_list", "read", "GET /notes", "List the caller's notes."),
  notes("notes_get", "read", "GET /notes/:id", "Read one of the caller's notes."),
  notes("notes_create", "write", "POST /notes", "Create a personal note.", { title: opt(), body: opt() }),
  notes("notes_update", "write", "PUT /notes/:id", "Replace a personal note's title and markdown body.", {
    title: opt(),
    body: opt(),
  }),
  notes("notes_delete", "destroy", "DELETE /notes/:id", "Delete a personal note."),

  profile("me_get", "read", "GET /me", "Return the caller's account, profile, and person ID.", {}, {
    output: (me) => Object.fromEntries(Object.entries(me).filter(([key]) => key !== "proxy" && key !== "isAppAdmin")),
  }),
  profile("my_profile_get", "read", "GET /profile", "Return the caller's own profile details."),
  profile("my_profile_update", "write", "PATCH /profile", "Update the caller's own profile. Omitted fields stay the same.", profileShape),
  profile("my_profile_complete", "confirm", "POST /profile/complete", "Finish profile onboarding.", profileShape),
  profile("my_avatar_delete", "destroy", "DELETE /profile/avatar", "Remove the caller's profile photo."),
  profile("my_palette_get", "read", "GET /profile/palette", "Return the caller's color palette: colors that suit them, colors they avoid, and notes."),
  profile("my_palette_update", "write", "PATCH /profile/palette", "Update the caller's color palette. Omitted fields stay the same, and a provided list replaces that whole list.", {
    likes: paletteColors("Colors that suit the caller."),
    dislikes: paletteColors("Colors the caller does not care for."),
    notes: z.string().max(MAX_PALETTE_NOTES).optional().describe("Free-text description of color likes and dislikes."),
  }),

  families("families_list", "read", "GET /families", "List the caller's families."),
  families("family_default_get", "read", "GET /families/default", "Return the caller's default family."),
  families("family_get", "read", `GET ${F}`, "Return one family."),
  families("family_create", "confirm", "POST /families", "Create a family.", familyShape),
  families("family_start_own", "confirm", "POST /families/start-own", "Leave the current household and start a new family.", familyShape),
  families("family_set_default", "write", `POST ${F}/default`, "Make this the default family."),
  families("family_update", "write", `PATCH ${F}`, "Update a family's name, description, or slug.", z.object(familyShape).partial().shape),
  families("family_delete", "destroy", `DELETE ${F}`, "Permanently delete a family and its data."),
  families("members_list", "read", `GET ${F}/members`, "List the members of a family."),
  families("member_get", "read", `GET ${F}/members/:personId`, "Return one family member."),
  families(
    "member_add",
    "confirm",
    `POST ${F}/members`,
    "Add a member to a family. An email sends an invitation. Sign-in accounts are set up in the app.",
    {
      givenName: str(),
      familyName: opt(),
      middleName: opt(),
      kinship: z.enum(KINSHIPS),
      suffix: opt('Name suffix, such as "Jr." or "III".'),
      maidenName: opt("Family name before marriage."),
      accessRole: z.enum(ACCESS_ROLES).optional(),
      email: opt().nullable(),
      altEmail: opt().nullable(),
      phone: opt().nullable(),
      birthDate: birthDate("Birth date").nullable().optional(),
      sex,
      slug: opt(),
    },
  ),
  families("member_update", "confirm", `PATCH ${F}/members/:personId`, "Update a family member's role or details.", {
    kinship: z.enum(KINSHIPS).optional(),
    accessRole: z.enum(ACCESS_ROLES).optional(),
    givenName: opt(),
    middleName: opt(),
    familyName: opt(),
    preferredName: opt(),
    familyTitle: opt(),
    suffix: opt('Name suffix, such as "Jr." or "III".'),
    maidenName: opt("Family name before marriage."),
    slug: opt(),
    altEmail: opt().nullable(),
    phone: opt().nullable(),
    birthDate: birthDate("Birth date").nullable().optional(),
    sex,
  }),
  families("member_remove", "destroy", `DELETE ${F}/members/:personId`, "Remove a member from a family."),
  families("invites_list", "read", `GET ${F}/invites`, "List pending family invitations."),
  families("invite_resend", "confirm", `POST ${F}/members/:personId/invite`, "Resend a member's invitation email."),
  families("invite_revoke", "destroy", `DELETE ${F}/invites/:inviteId`, "Revoke a pending invitation."),
  extended(
    "extended_family_list",
    "read",
    `GET ${F}/extended-family`,
    "List people in the extended family directory, including emergency-contact designations.",
  ),
  extended(
    "extended_family_create",
    "confirm",
    `POST ${F}/extended-family`,
    "Add a person to the extended family directory. Details and addresses are optional. Emergency contact can be none, primary, secondary, or alternate.",
    {
      personId: opt("Existing household member to list in the directory."),
      givenName: opt(),
      middleName: opt(),
      familyName: opt(),
      suffix: opt('Name suffix, such as "Jr." or "III".'),
      maidenName: opt("Family name before marriage."),
      preferredName: opt(),
      email: opt().nullable(),
      altEmail: opt().nullable(),
      phone: opt().nullable(),
      birthDate: birthDate("Birth date").nullable().optional(),
      sex,
      relationship: z.enum(CONNECTION_RELATIONSHIPS).optional().describe("How this person or their household relates to this family."),
      emergencyPriority: z.enum(["none", "primary", "secondary", "alternate"]).optional(),
      notes: opt(),
      relationships: z
        .array(
          z.object({
            memberPersonId: str("The household member this person is related to."),
            relationship: str("How the person is related, such as Niece or Dad."),
            relatedThrough: opt("The connecting relative, such as Sister."),
          }),
        )
        .optional()
        .describe("Relationships from family members to this person, such as Jason's Niece through Sister."),
    },
  ),
  extended("extended_family_get", "read", `GET ${F}/extended-family/:contactId`, "Return one extended family directory person."),
  extended(
    "extended_family_update",
    "confirm",
    `PATCH ${F}/extended-family/:contactId`,
    "Update an extended family directory person, their details, relationships, or emergency-contact designation.",
    {
      givenName: opt(),
      middleName: opt(),
      familyName: opt(),
      suffix: opt('Name suffix, such as "Jr." or "III".'),
      maidenName: opt("Family name before marriage."),
      preferredName: opt(),
      email: opt().nullable(),
      altEmail: opt().nullable(),
      phone: opt().nullable(),
      birthDate: birthDate("Birth date").nullable().optional(),
      sex,
      relationship: z.enum(CONNECTION_RELATIONSHIPS).optional(),
      emergencyPriority: z.enum(["none", "primary", "secondary", "alternate"]).optional(),
      notes: opt(),
      relationships: z
        .array(z.object({ memberPersonId: str(), relationship: str(), relatedThrough: opt() }))
        .optional(),
    },
  ),
  extended(
    "extended_family_delete",
    "destroy",
    `DELETE ${F}/extended-family/:contactId`,
    "Remove a person from the extended family directory.",
  ),
  extended(
    "extended_family_invite",
    "confirm",
    `POST ${F}/extended-family/:contactId/invite`,
    "Invite an extended family directory person to connect their household. This does not add them as a member of this family.",
  ),
  ...CONTACT_TOOLS,
  profile("addresses_list", "read", "GET /profile/addresses", "List the caller's addresses."),
  profile(
    "address_create",
    "write",
    "POST /profile/addresses",
    "Add an address to the caller's profile, or connect the caller to an existing family address. The first address becomes primary.",
    {
      label: opt("A short name such as Home or Work."),
      line1: opt("Street address."),
      line2: opt(),
      city: opt(),
      region: opt("State or province."),
      postalCode: opt(),
      country: opt(),
      isPrimary: flag("Make this the primary address."),
      addressId: opt("Connect the caller to an existing family address instead of creating a new one."),
      personIds: list("Other family members or extended family people who also use this address.").optional(),
    },
  ),
  profile(
    "address_update",
    "write",
    "PATCH /profile/addresses/:addressId",
    "Update one of the caller's addresses.",
    {
      label: opt(),
      line1: opt(),
      line2: opt().nullable(),
      city: opt(),
      region: opt(),
      postalCode: opt(),
      country: opt(),
      isPrimary: flag(),
      personIds: list("Other family members or extended family people who also use this address.").optional(),
    },
  ),
  profile("address_delete", "destroy", "DELETE /profile/addresses/:addressId", "Remove one of the caller's addresses. The street record stays if someone else still uses it."),
  families(
    "family_addresses_list",
    "read",
    `GET ${F}/addresses`,
    "List addresses used by family members or extended family people, including who shares each one.",
  ),
  families(
    "member_addresses_list",
    "read",
    `GET ${F}/members/:personId/addresses`,
    "List a family member's or extended family person's addresses.",
  ),
  families(
    "member_address_create",
    "confirm",
    `POST ${F}/members/:personId/addresses`,
    "Add an address to an unclaimed member or extended family person, or connect them to an existing family address.",
    {
      label: opt(),
      line1: opt(),
      line2: opt(),
      city: opt(),
      region: opt(),
      postalCode: opt(),
      country: opt(),
      isPrimary: flag(),
      addressId: opt("Connect this person to an existing family address instead of creating a new one."),
      personIds: list("Other family members or extended family people who also use this address.").optional(),
    },
  ),
  families(
    "member_address_update",
    "confirm",
    `PATCH ${F}/members/:personId/addresses/:addressId`,
    "Update an address for an unclaimed member or extended family person.",
    {
      label: opt(),
      line1: opt(),
      line2: opt().nullable(),
      city: opt(),
      region: opt(),
      postalCode: opt(),
      country: opt(),
      isPrimary: flag(),
      personIds: list("Other family members or extended family people who also use this address.").optional(),
    },
  ),
  families(
    "member_address_delete",
    "destroy",
    `DELETE ${F}/members/:personId/addresses/:addressId`,
    "Remove an address from an unclaimed member or extended family person. The street record stays if someone else still uses it.",
  ),

  extended("connections_list", "read", `GET ${F}/connections`, "List connections to extended families and pending invites."),
  extended(
    "connection_invite",
    "confirm",
    `POST ${F}/connections`,
    "Invite another family to connect, by email or family slug.",
    { relationship: z.enum(CONNECTION_RELATIONSHIPS).describe("How the other family relates to this one."), email: opt(), familySlug: opt() },
  ),
  extended("connection_accept", "confirm", "POST /connections/:connectionId/accept", "Accept an extended family connection."),
  extended("connection_decline", "destroy", "POST /connections/:connectionId/decline", "Decline or remove an extended family connection."),
  extended("pedigree_get", "read", `GET ${F}/pedigree`, "Return the family pedigree graph, including household members, extended family, and parent, child, and spouse links.", {
    rootPersonId: opt("Home person for the tree. Defaults to the signed-in member."),
  }),
  extended("pedigree_relation", "read", `GET ${F}/pedigree/relation`, "Describe how one person is related to another on the family tree.", {
    fromPersonId: str("The person the relationship is described from."),
    toPersonId: str("The other person."),
  }),
  extended(
    "pedigree_relative_add",
    "confirm",
    `POST ${F}/pedigree/relatives`,
    "Add a parent, spouse, child, or sibling on the family tree. A partner or child of this household can join Members; everyone else is saved to Extended Family.",
    {
      targetPersonId: str("The person the new relative is added to."),
      relation: z.enum(["parent", "spouse", "child", "sibling"]),
      personId: opt("Existing household or directory person to link instead of creating someone new."),
      destination: z.enum(["directory", "spouse", "partner", "child", "son", "daughter"]).optional(),
      givenName: opt(),
      familyName: opt(),
      middleName: opt(),
      suffix: opt('Name suffix, such as "Jr." or "III".'),
      maidenName: opt("Family name before marriage."),
      sex,
      birthDate: birthDate("Birth date").nullable().optional(),
      living: flag(),
      parentRole: z.enum(["father", "mother", "parent"]).optional(),
      otherParentId: opt("The other parent when adding a child."),
    },
  ),
  extended(
    "pedigree_link_add",
    "confirm",
    `POST ${F}/pedigree/links`,
    "Link two existing people on the family tree as parent and child, or as spouses.",
    {
      fromPersonId: str("The parent, or one spouse."),
      toPersonId: str("The child, or the other spouse."),
      type: z.enum(["parent_child", "couple"]),
      subtype: z.enum(["biological", "adoptive", "step", "guardian", "married", "partnered"]).optional(),
    },
  ),
  extended(
    "pedigree_person_remove",
    "confirm",
    `POST ${F}/pedigree/people/:personId/remove`,
    "Remove a person from the family tree. They stay in Members or Extended Family.",
    { personId: str("The person to take off the tree.") },
  ),
  extended(
    "pedigree_person_move",
    "confirm",
    `POST ${F}/pedigree/people/:personId/move`,
    "Change a person's relationship on the family tree.",
    {
      personId: str("The person to move."),
      targetPersonId: str("The person they should be related to."),
      relation: z.enum(["parent", "spouse", "child", "sibling"]),
      otherParentId: opt("The other parent when moving someone as a child."),
    },
  ),
  extended(
    "pedigree_person_delete",
    "destroy",
    `DELETE ${F}/pedigree/people/:personId`,
    "Delete an unclaimed person from the family tree and this family.",
    { personId: str("The person to delete.") },
  ),
  extended("family_tree", "read", `GET ${F}/tree`, "Return a family, its members, and linked families.", {}, {
    // The tree route returns unredacted members, so use the redacted member list.
    output: async (result, input, context) => {
      const { members } = await context.api("GET", `/families/${encodeURIComponent(String(input.familyId))}/members`);
      return { tree: { ...(result.tree as ToolOutput), members } };
    },
  }),
  extended("person_families", "read", "GET /people/:personId/families", "List the families a person belongs to."),
  extended("person_relationships", "read", "GET /people/:personId/relationships", "List a person's relationships."),

  messages("messages_people", "read", "GET /messages/people", "List people the caller can message."),
  messages("conversations_list", "read", "GET /conversations", "List conversations and the unread count."),
  messages("conversation_get", "read", "GET /conversations/:conversationId", "Return one conversation."),
  messages("conversation_family", "read", `GET ${F}/conversation`, "Return the family's group conversation."),
  messages("conversation_open_dm", "write", "POST /conversations/dm", "Open a direct conversation with one person.", { personId: str() }),
  messages("conversation_open_group", "write", "POST /conversations", "Open a group conversation.", { personIds: list().min(1) }),
  messages("messages_list", "read", "GET /conversations/:conversationId/messages", "Read the most recent messages in a conversation.", {
    limit: int("How many recent messages to return. Defaults to 30.").min(1).max(100).optional(),
  }, {
    output: (result, input) => ({
      messages: (Array.isArray(result.messages) ? result.messages : []).slice(-Number(input.limit ?? 30)),
    }),
  }),
  messages("message_send", "confirm", "POST /conversations/:conversationId/messages", "Send a message to a conversation as the caller.", { body: str() }),
  messages("conversation_mark_read", "write", "POST /conversations/:conversationId/read", "Mark a conversation as read."),

  fields(
    "visibility_update",
    "confirm",
    "PATCH /profile/visibility",
    "Change who can see built-in profile fields.",
    { changes: z.array(z.object({ field: z.enum(BUILTIN_FIELD_KEYS), visibility })).min(1) },
    { body: (input) => Object.fromEntries((input.changes as Array<{ field: string; visibility: string }>).map((c) => [c.field, c.visibility])) },
  ),
  fields(
    "field_create",
    "write",
    "POST /profile/fields",
    "Create a non-secret custom field on the caller's profile. Secret fields are created in the app.",
    { label: str(), value: str(), valueKind: valueKind.optional(), visibility: visibility.optional(), copyToFamilyMembers: flag("Add an empty copy for other household members.") },
    { confirmWhen: ["visibility", "copyToFamilyMembers"] },
  ),
  fields(
    "field_update",
    "write",
    "PATCH /profile/fields/:fieldId",
    "Update a non-secret custom field.",
    { label: opt(), value: opt(), valueKind: valueKind.optional(), visibility: visibility.optional() },
    { confirmWhen: ["visibility"] },
  ),
  fields("field_delete", "destroy", "DELETE /profile/fields/:fieldId", "Delete a non-secret custom field."),
  fields("field_templates_list", "read", `GET ${F}/field-templates`, "List custom fields that children inherit."),
  fields("field_template_create", "confirm", `POST ${F}/field-templates`, "Create a non-secret field that every child inherits.", {
    label: str(),
    valueKind: valueKind.optional(),
    visibility: visibility.optional(),
  }),
  fields("field_template_update", "confirm", `PATCH ${F}/field-templates/:templateId`, "Update a non-secret inherited field.", {
    label: opt(),
    valueKind: valueKind.optional(),
    visibility: visibility.optional(),
  }),
  fields("field_template_delete", "destroy", `DELETE ${F}/field-templates/:templateId`, "Delete a non-secret inherited field and its values."),

  turns("turns_list", "read", `GET ${F}/turns`, "List turns and responsibilities.", { kind: z.enum(TURN_KINDS).optional() }),
  turns("turn_get", "read", `GET ${T}`, "Return one turn or responsibility with its tasks, instructions, checklist items, and history."),
  turns("turn_create", "write", `POST ${F}/turns`, "Create a turn or responsibility. For a responsibility, pass kind \"responsibility\" and tasks with instructions or a checklist.", turnShape),
  turns("turn_update", "write", `PATCH ${T}`, "Update a turn or responsibility. Sending tasks replaces the whole task list, including instructions and checklist items.", turnPatch),
  turns("turn_delete", "destroy", `DELETE ${T}`, "Delete a turn or responsibility."),
  turns("turn_next", "write", `POST ${T}/next`, "Advance to the next participant."),
  turns("turn_skip", "write", `POST ${T}/skip`, "Skip a participant.", { personId: str() }),
  turns("turn_goto", "write", `POST ${T}/goto`, "Give the current turn to a participant.", { personId: str() }),
  turns("turn_complete", "write", `POST ${T}/completions`, "Record whether a participant finished.", {
    personId: str(),
    done: z.boolean(),
    slotId: opt().nullable(),
    completedOn: date("Completion date").nullable().optional(),
    checkedByPersonId: opt().nullable(),
    verified: flag(),
  }),
  turns("turn_task_check", "write", `POST ${T}/tasks`, "Check or uncheck a responsibility task.", {
    taskId: str(),
    personId: str(),
    done: z.boolean(),
    verified: flag(),
  }),
  turns("turn_checklist_check", "write", `POST ${T}/checklist`, "Check or uncheck a checklist item.", {
    itemId: str(),
    personId: str(),
    done: z.boolean(),
  }),
  turns("turn_task_review", "confirm", `POST ${T}/review`, "Approve or send back a responsibility task.", {
    taskId: str(),
    personId: str(),
    checkedItemIds: list(),
    approved: z.boolean(),
  }),
  turns("turn_comment", "confirm", `POST ${T}/comments`, "Comment on a responsibility.", { body: str(), notifyEmail: flag() }),
  turns("responsibility_reminders", "read", "GET /responsibilities/reminders", "List due responsibility reminders."),
  turns("responsibility_ready_alerts", "read", "GET /responsibilities/ready-alerts", "List work ready for review."),
  turns("responsibility_alert_dismiss", "write", `POST ${T}/ready-alerts/dismiss`, "Dismiss a ready-for-review alert.", {
    personId: str(),
    taskId: opt().nullable(),
  }),
  turns("responsibility_reminder_dismiss", "write", `POST ${T}/reminder/dismiss`, "Dismiss a responsibility reminder."),
  ...RESPONSIBILITY_TOOLS,

  calendar(
    "calendar_status",
    "read",
    "GET /integrations/google-calendar",
    "Check whether Google Calendar is connected. Events can be created without it.",
  ),
  calendar(
    "calendar_events",
    "read",
    `GET ${F}/calendar/events`,
    "List calendar and school events, optionally within a date range.",
    { from: date("First day").optional(), to: date("Last day").optional() },
    { query: [], output: filterEvents },
  ),
  calendar(
    "calendar_event_create",
    "write", `POST ${F}/calendar/events`, "Create an appointment or event on the calendar. Works with or without Google Calendar. The event goes to the matching Google calendar when one is set up, and is otherwise saved in Family.",
    eventShape,
  ),
  calendar("calendar_event_update", "write", `PATCH ${F}/calendar/events/:eventId`, "Replace a calendar event. Send every field to keep.", eventShape),
  calendar("calendar_event_delete", "destroy", `DELETE ${F}/calendar/events/:eventId`, "Delete a calendar event."),
  calendar(
    "calendar_export",
    "read",
    `GET ${F}/calendar/export`,
    "Export one event, one day, or a range of days in iCalendar (.ics) format. Send eventId, or from with an optional to. Returns a filename and the file contents.",
    {
      eventId: opt("ID of a single event, from calendar_events."),
      from: date("First day, or the only day").optional(),
      to: date("Last day, included").optional(),
      timeZone: opt("IANA time zone that decides which day an event falls on. Defaults to UTC."),
    },
  ),
  calendar("calendar_sync", "write", `POST ${F}/calendar/sync`, "Sync the calendar now."),

  lists("lists_status", "read", "GET /integrations/google-tasks", "Check whether Google Tasks is connected."),
  lists("lists_list", "read", `GET ${F}/tasks/lists`, "List the family's lists and their tasks."),
  lists("list_create", "write", `POST ${F}/tasks/lists`, "Create a list.", { title: str() }),
  lists("list_rename", "write", `PATCH ${F}/tasks/lists/:listId`, "Rename a list.", { title: str() }),
  lists("list_delete", "destroy", `DELETE ${F}/tasks/lists/:listId`, "Delete a list and its tasks."),
  lists("task_create", "write", `POST ${F}/tasks/lists/:listId/tasks`, "Add a task to a list.", taskShape),
  lists("task_update", "write", `PATCH ${F}/tasks/:taskId`, "Update or complete a task.", z.object(taskShape).partial().shape),
  lists("task_delete", "destroy", `DELETE ${F}/tasks/:taskId`, "Delete a task."),
  lists("lists_sync", "write", `POST ${F}/tasks/sync`, "Sync lists with Google Tasks now."),

  school("school_status", "read", "GET /integrations/canvas", "Check whether Canvas is connected."),
  school("school_items", "read", `GET ${F}/school/items`, "List due and upcoming school work."),
  school("school_sync", "write", `POST ${F}/school/sync`, "Sync school work now."),

  meals("meals_overview", "read", `GET ${M}`, "Return meals, rule sets with instructions, plans, prep items, and requests for a date range.", {
    from: date("First day"),
    to: date("Last day"),
  }),
  meals("meal_rules_list", "read", `GET ${M}/rule-sets`, "List meal rule sets and their instructions."),
  meals("meal_create", "write", `POST ${M}`, "Add a meal suggestion. Read meal_rules_list first and follow the applicable instructions.", mealShape),
  meals("meal_update", "write", `PATCH ${M}/:mealId`, "Replace a meal's name and items.", mealShape),
  meals("meal_delete", "destroy", `DELETE ${M}/:mealId`, "Delete a meal."),
  meals("meal_submit", "write", `POST ${M}/:mealId/submit`, "Submit a draft meal for review."),
  meals("meal_accept", "write", `POST ${M}/:mealId/accept`, "Accept a suggested meal."),
  meals("meal_reject", "confirm", `POST ${M}/:mealId/reject`, "Reject a suggested meal."),
  meals("meal_plan_set", "write", `PUT ${M}/plans`, "Plan an accepted meal for a date and slot.", {
    date: date(),
    slot: z.enum(MEAL_SLOTS),
    mealId: str(),
    ruleSetId: opt().nullable(),
  }),
  meals("meal_plan_clear", "destroy", `DELETE ${M}/plans`, "Remove the planned meal from a slot.", { date: date(), slot: z.enum(MEAL_SLOTS) }),
  meals("meal_rule_create", "write", `POST ${M}/rule-sets`, "Create a meal rule set.", ruleSetShape),
  meals("meal_rule_update", "write", `PATCH ${M}/rule-sets/:ruleSetId`, "Replace a meal rule set. Send every field to keep.", ruleSetShape),
  meals("meal_rule_delete", "destroy", `DELETE ${M}/rule-sets/:ruleSetId`, "Delete a meal rule set."),
  meals("meal_rule_allow", "write", `POST ${M}/rule-sets/:ruleSetId/grants`, "Allow a restricted rule set on a date.", { date: date() }),
  meals("meal_rule_disallow", "destroy", `DELETE ${M}/rule-sets/:ruleSetId/grants`, "Withdraw permission for a rule set on a date.", { date: date() }),
  meals("meal_prep_create", "write", `POST ${M}/prep-items`, "Add a prep step or need for a meal date.", prepShape),
  meals("meal_prep_update", "write", `PATCH ${M}/prep-items/:itemId`, "Replace a prep step or need.", prepShape),
  meals("meal_prep_delete", "destroy", `DELETE ${M}/prep-items/:itemId`, "Delete a prep step or need."),
  meals("meal_requests_mine", "read", "GET /meals/requests", "List open requests asking the caller for a meal suggestion."),
  meals("meal_request_create", "confirm", `POST ${M}/requests`, "Ask a family member to suggest a meal.", {
    personId: str(),
    date: date().nullable().optional(),
    note: opt(),
  }),
  meals("meal_request_decline", "confirm", `POST ${M}/requests/:requestId/decline`, "Decline a meal suggestion request."),
  meals("meal_request_cancel", "destroy", `POST ${M}/requests/:requestId/cancel`, "Cancel a meal suggestion request."),
];

/** Routes intentionally kept out of agent tools. */
export const EXCLUDED_ROUTES: Record<string, string> = {
  [`GET ${C}/status`]: "Import screen setup",
  [`POST ${C}/imports/upload`]: "File upload",
  [`POST ${C}/imports/extract`]: "In-app AI extraction",
  [`DELETE ${C}/imports/:id`]: "Import drafts expire on their own",
  [`POST ${C}/imports/:id/mapping`]: "Spreadsheet mapping in the app",
  [`GET ${C}/connect/:id`]: "Integration setup",
  [`GET ${C}/entry`]: "Self-entry links",
  [`POST ${C}/entry/links`]: "Self-entry links",
  [`DELETE ${C}/entry/links/:id`]: "Self-entry links",
  [`DELETE ${C}/entry/submissions/:id`]: "Self-entry links",
  [`POST ${C}/entry/review`]: "Self-entry links",
  "PATCH /families/:familyId/info-types/:key": "Archiving information types",
  "GET /info/entries/:id/history": "Entry history",
  "POST /info/entries/:id/reveal": "Secure values",
  "GET /info/entries/:id/image": "Image download",
  "POST /info/entries/:id/image": "Image upload",
  "DELETE /info/entries/:id/image": "Image upload",
  "GET /info/shared": "Emergency contact access",
  "GET /info/shares": "Share links",
  "POST /info/shares": "Share links",
  "DELETE /info/shares/:id": "Share links",
  "GET /proxy": "Member switching",
  "POST /proxy": "Member switching",
  "DELETE /proxy": "Member switching",
  "POST /profile/avatar": "Image upload",
  "POST /profile/milestones/:id/attachments": "File upload",
  "GET /profile/milestones/:id/attachments/:attachmentId": "File download",
  "DELETE /profile/milestones/:id/attachments/:attachmentId": "File upload",
  "POST /notes/:id/images": "Image upload",
  "GET /notes/:id/images/:imageId": "Image download",
  "DELETE /notes/:id/images/:imageId": "Image upload",
  "POST /messages/attachments": "File upload",
  "GET /messages/attachments/:attachmentId": "File download",
  "DELETE /messages/attachments/:attachmentId": "File upload",
  "POST /profile/palette/suggestions": "In-app AI suggestions",
  "POST /recipes/import/photos": "Image upload",
  "GET /recipes/import/uploads/:uploadId": "Browser-only photo upload",
  "POST /recipes/import/uploads/:uploadId": "Browser-only photo upload",
  "DELETE /recipes/import/uploads/:uploadId": "Browser-only photo upload",
  "PUT /recipes/:id": "Edited in the app",
  "PATCH /recipes/:id": "Shared in the app",
  "DELETE /recipes/:id": "Deleted in the app",
  "POST /recipes/:id/image": "Image upload",
  "DELETE /recipes/:id/image": "Image upload",
  [`GET ${F}/dashboard`]: "Personal layout edited in the app",
  [`PUT ${F}/dashboard`]: "Personal layout edited in the app",
  "GET /weather": "Dashboard widget data",
  "GET /weather/locations": "Dashboard widget data",
  [`POST ${F}/members/:personId/account`]: "Credentials",
  [`PUT ${F}/members/:personId/password`]: "Credentials",
  "GET /settings/pin": "Pincode",
  "PUT /settings/pin": "Pincode",
  "GET /settings/pincode": "Pincode",
  "PUT /settings/pincode": "Pincode",
  "GET /settings/child-sign-in": "Credentials",
  "PUT /settings/child-sign-in": "Credentials",
  "POST /secrets/unlock": "Secret unlock",
  "POST /secrets/lock": "Secret unlock",
  "POST /secrets/resolve": "Browser-only secret display",
  "POST /tokens": "Credentials",
  "GET /keys": "Credentials",
  "POST /keys": "Credentials",
  "GET /integrations/google-calendar/connect": "Integration setup",
  "POST /integrations/google-calendar/disconnect": "Integration setup",
  "PUT /integrations/google-calendar/calendars": "Integration setup",
  "PUT /integrations/google-calendar/family-calendar": "Integration setup",
  "GET /integrations/google-tasks/connect": "Integration setup",
  "POST /integrations/google-tasks/disconnect": "Integration setup",
  "POST /integrations/canvas/connect": "Integration setup",
  "POST /integrations/canvas/token": "Credentials",
  "POST /integrations/canvas/disconnect": "Integration setup",
  "POST /integrations/canvas/calendar": "Credentials",
  "POST /integrations/canvas/calendar/disconnect": "Integration setup",
  "GET /games/open": "Open family games shown in the app",
  "POST /games/mindreader": "Live game created in the app",
  "GET /games/mindreader/scores": "Game scores shown in the app",
  "POST /games/know-me": "Live game created in the app",
  "GET /games/know-me/scores": "Game scores shown in the app",
  "POST /games/fitword": "Live game created in the app",
  "GET /games/fitword/scores": "Game scores shown in the app",
  "GET /admin/canvas-hosts": "AppAdmin",
  "POST /admin/canvas-hosts": "AppAdmin",
  "PATCH /admin/canvas-hosts/:hostId": "AppAdmin",
  "DELETE /admin/canvas-hosts/:hostId": "AppAdmin",
};
