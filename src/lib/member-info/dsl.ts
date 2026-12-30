import { z } from "zod";
import { VISIBILITIES } from "@/server/privacy/constants";

export const DSL_VERSION = 1;
export const DSL_MAX_FIELDS = 60;
export const DSL_MAX_OPTIONS = 50;
export const DSL_MAX_SECTIONS = 12;
export const DSL_MAX_BYTES = 60_000;

export const FIELD_TYPES = [
  "text",
  "long_text",
  "number",
  "currency",
  "boolean",
  "date",
  "time",
  "datetime",
  "duration",
  "select",
  "multi_select",
  "url",
  "email",
  "phone",
  "address",
  "list",
  "contact",
  "member",
  "entry",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  currency: "Money",
  boolean: "Yes or no",
  date: "Date",
  time: "Time of day",
  datetime: "Date and time",
  duration: "Duration",
  select: "Choice",
  multi_select: "Multiple choice",
  url: "Website",
  email: "Email",
  phone: "Phone",
  address: "Address",
  list: "List",
  contact: "Contact",
  member: "Family member",
  entry: "Linked entry",
};

export const INFO_CATEGORIES = ["health", "education", "activities", "work", "finance", "other"] as const;
export type InfoCategory = (typeof INFO_CATEGORIES)[number];

export const INFO_CATEGORY_LABELS: Record<InfoCategory, string> = {
  health: "Health",
  education: "Education",
  activities: "Activities",
  work: "Work",
  finance: "Money",
  other: "Other",
};

export const INFO_ICONS = [
  "info",
  "briefcase",
  "school",
  "trophy",
  "music",
  "shield",
  "drama",
  "stethoscope",
  "pill",
  "landmark",
  "book-open",
  "heart-pulse",
  "star",
  "users",
  "church",
  "car",
  "paw-print",
  "palette",
] as const;
export type InfoIcon = (typeof INFO_ICONS)[number];

export const COMMON_FIELD_KEYS = ["name", "description", "website", "image", "contact"] as const;
export type CommonFieldKey = (typeof COMMON_FIELD_KEYS)[number];

const RESERVED_KEYS = new Set(["constructor", "prototype", "proto", "hasownproperty", "tostring", "valueof"]);

const keySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,47}$/, "Keys use lowercase letters, numbers, and underscores, and start with a letter")
  .refine((key) => !RESERVED_KEYS.has(key), "That key is reserved");

const label = z.string().trim().min(1).max(80);
const versionNumber = z.number().int().min(1).max(10_000);

const optionSchema = z.strictObject({
  value: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,47}$/, "Option values use lowercase letters, numbers, dashes, and underscores"),
  label,
  deprecated: z.boolean().optional().describe("Hidden for new choices. Existing values are kept."),
});

const validationSchema = z.strictObject({
  minLength: z.number().int().min(0).max(4000).optional(),
  maxLength: z.number().int().min(1).max(4000).optional(),
  min: z.number().optional().describe("Smallest number, amount, or duration in seconds."),
  max: z.number().optional().describe("Largest number, amount, or duration in seconds."),
  integer: z.boolean().optional(),
  maxItems: z.number().int().min(1).max(50).optional(),
});

const scalar = z.union([z.string().max(4000), z.number(), z.boolean()]);

export const fieldSchema = z.strictObject({
  key: keySchema.describe("Stable identifier. Never changes between versions."),
  label,
  type: z.enum(FIELD_TYPES).describe("Datatype. Never changes between versions."),
  help: z.string().trim().max(300).optional(),
  placeholder: z.string().trim().max(120).optional(),
  section: keySchema.optional().describe("Key of a section in this definition."),
  order: z.number().int().min(0).max(1000).optional(),
  required: z.boolean().optional(),
  secure: z.boolean().optional().describe("Needs a pincode to view and is never shown to AI."),
  summary: z.boolean().optional().describe("Shown on the collapsed entry card."),
  default: z.union([scalar, z.array(z.string().max(200)).max(50)]).optional(),
  unit: z.string().trim().max(20).optional().describe("Unit for numbers, or a currency code such as USD."),
  options: z.array(optionSchema).min(1).max(DSL_MAX_OPTIONS).optional(),
  entryTypes: z.array(keySchema).max(20).optional().describe("Type keys an entry field may link to."),
  validation: validationSchema.optional(),
  introducedIn: versionNumber.optional(),
  deprecated: z
    .strictObject({
      inVersion: versionNumber,
      replacedBy: keySchema.optional(),
      reason: z.string().trim().max(200).optional(),
    })
    .optional()
    .describe("Retires the field. Its old values stay in history."),
});

const commonSchema = z.strictObject({
  label: label.optional(),
  help: z.string().trim().max(300).optional(),
  placeholder: z.string().trim().max(120).optional(),
  hidden: z.boolean().optional(),
  required: z.boolean().optional(),
});

export const definitionShape = {
  dslVersion: z.literal(DSL_VERSION).describe("Version of this definition format."),
  key: keySchema,
  version: versionNumber,
  label,
  description: z.string().trim().max(500).optional(),
  category: z.enum(INFO_CATEGORIES),
  icon: z.enum(INFO_ICONS).optional(),
  defaultVisibility: z.enum(VISIBILITIES).optional(),
  changelog: z.string().trim().max(500).optional(),
  commonFields: z
    .strictObject({
      name: z.strictObject({ label: label.optional(), help: z.string().trim().max(300).optional(), placeholder: z.string().trim().max(120).optional() }).optional(),
      description: commonSchema.optional(),
      website: commonSchema.optional(),
      image: commonSchema.extend({ secure: z.boolean().optional() }).optional(),
      contact: commonSchema.optional(),
    })
    .optional(),
  sections: z.array(z.strictObject({ key: keySchema, label })).max(DSL_MAX_SECTIONS).optional(),
  fields: z.array(fieldSchema).max(DSL_MAX_FIELDS),
};

export type InfoField = z.infer<typeof fieldSchema>;
export type InfoOption = z.infer<typeof optionSchema>;
export type InfoDefinition = z.infer<z.ZodObject<typeof definitionShape>>;

const isChoice = (type: FieldType) => type === "select" || type === "multi_select";
export const isChoiceType = isChoice;

export function definitionHasSecure(definition: Pick<InfoDefinition, "fields" | "commonFields">): boolean {
  return Boolean(definition.commonFields?.image?.secure) || definition.fields.some((field) => field.secure && !field.deprecated);
}

function checkDefinition(definition: InfoDefinition, ctx: z.RefinementCtx) {
  const issue = (message: string, path: (string | number)[]) => ctx.addIssue({ code: "custom", message, path });
  if (JSON.stringify(definition).length > DSL_MAX_BYTES) {
    issue("This type definition is too large", []);
  }
  const sections = new Set<string>();
  for (const [i, section] of (definition.sections ?? []).entries()) {
    if (sections.has(section.key)) issue(`Section "${section.key}" is listed twice`, ["sections", i, "key"]);
    sections.add(section.key);
  }
  const keys = new Set(definition.fields.map((field) => field.key));
  const seen = new Set<string>();
  for (const [i, field] of definition.fields.entries()) {
    const at = (name: string) => ["fields", i, name];
    if (seen.has(field.key)) issue(`Field key "${field.key}" is used twice`, at("key"));
    seen.add(field.key);
    if (field.section && !sections.has(field.section)) issue(`${field.label} uses an unknown section`, at("section"));
    if (isChoice(field.type)) {
      const options = field.options ?? [];
      if (!options.some((option) => !option.deprecated)) issue(`${field.label} needs at least one choice`, at("options"));
      if (new Set(options.map((option) => option.value)).size !== options.length) issue(`${field.label} repeats a choice`, at("options"));
    } else if (field.options) {
      issue(`${field.label} cannot have choices`, at("options"));
    }
    if (field.entryTypes && field.type !== "entry") issue(`${field.label} cannot limit linked entries`, at("entryTypes"));
    if (field.secure && field.summary) issue(`${field.label} is secure, so it cannot be in the summary`, at("summary"));
    if (field.secure && field.default !== undefined) issue(`${field.label} is secure, so it cannot have a default`, at("default"));
    if (field.default !== undefined && ["address", "contact", "member", "entry"].includes(field.type)) {
      issue(`${field.label} cannot have a default`, at("default"));
    }
    const rules = field.validation ?? {};
    if (rules.min !== undefined && rules.max !== undefined && rules.min > rules.max) issue(`${field.label} has a minimum above its maximum`, at("validation"));
    if (rules.minLength !== undefined && rules.maxLength !== undefined && rules.minLength > rules.maxLength) {
      issue(`${field.label} has a minimum length above its maximum`, at("validation"));
    }
    if ((field.introducedIn ?? 1) > definition.version) issue(`${field.label} is introduced after this version`, at("introducedIn"));
    if (field.deprecated) {
      if (field.deprecated.inVersion > definition.version) issue(`${field.label} is deprecated after this version`, at("deprecated"));
      const replacement = field.deprecated.replacedBy;
      if (replacement && (replacement === field.key || !keys.has(replacement))) {
        issue(`${field.label} is replaced by an unknown field`, at("deprecated"));
      }
    }
  }
  for (const key of ["description", "website", "image", "contact"] as const) {
    const common = definition.commonFields?.[key];
    if (common?.hidden && common.required) issue(`The ${key} field cannot be both hidden and required`, ["commonFields", key]);
  }
  if (definition.defaultVisibility === "public" && definitionHasSecure(definition)) {
    issue("A type with secure fields cannot default to public", ["defaultVisibility"]);
  }
}

export const definitionSchema = z.strictObject(definitionShape).superRefine(checkDefinition);

export class InfoInputError extends Error {}

export function describeIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid input";
  const path = issue.path.join(".");
  return path && issue.code !== "custom" ? `${path}: ${issue.message}` : issue.message;
}

export function parseDefinition(input: unknown): InfoDefinition {
  const parsed = definitionSchema.safeParse(input);
  if (!parsed.success) throw new InfoInputError(describeIssue(parsed.error));
  return parsed.data;
}

export function definitionJsonSchema() {
  return z.toJSONSchema(z.strictObject(definitionShape), { io: "input", unrepresentable: "any" });
}

export function activeFields(definition: Pick<InfoDefinition, "fields">): InfoField[] {
  return definition.fields
    .map((field, index) => ({ field, index }))
    .filter(({ field }) => !field.deprecated)
    .sort((a, b) => (a.field.order ?? a.index) - (b.field.order ?? b.index) || a.index - b.index)
    .map(({ field }) => field);
}

/** Returns every way `next` breaks the versioning rules. An empty list means it is allowed. */
export function validateNextVersion(previous: InfoDefinition, next: InfoDefinition): string[] {
  const problems: string[] = [];
  if (next.key !== previous.key) problems.push("A type's key cannot change");
  if (next.version !== previous.version + 1) problems.push(`The next version must be ${previous.version + 1}`);
  if (previous.commonFields?.image?.secure && !next.commonFields?.image?.secure) {
    problems.push("The image is secure and must stay secure");
  }
  const nextFields = new Map(next.fields.map((field) => [field.key, field]));
  const previousKeys = new Set(previous.fields.map((field) => field.key));
  for (const before of previous.fields) {
    const after = nextFields.get(before.key);
    if (!after) {
      problems.push(`${before.label} cannot be removed. Deprecate it instead.`);
      continue;
    }
    if (after.type !== before.type) problems.push(`${before.label} cannot change datatype. Add a new field and deprecate this one.`);
    if (before.secure && !after.secure) problems.push(`${before.label} is secure and must stay secure`);
    if ((after.introducedIn ?? 1) !== (before.introducedIn ?? 1)) problems.push(`${before.label} cannot change when it was introduced`);
    if (before.deprecated && after.deprecated?.inVersion !== before.deprecated.inVersion) {
      problems.push(`${before.label} was deprecated and cannot be restored`);
    }
    if (!before.deprecated && after.deprecated && after.deprecated.inVersion !== next.version) {
      problems.push(`${before.label} must be deprecated in version ${next.version}`);
    }
    const options = new Map((after.options ?? []).map((option) => [option.value, option]));
    for (const option of before.options ?? []) {
      const kept = options.get(option.value);
      if (!kept) problems.push(`The choice "${option.label}" in ${before.label} cannot be removed. Deprecate it instead.`);
      else if (option.deprecated && !kept.deprecated) problems.push(`The choice "${option.label}" in ${before.label} cannot be restored`);
    }
  }
  for (const field of next.fields) {
    if (previousKeys.has(field.key)) continue;
    if (field.introducedIn !== next.version) problems.push(`${field.label} must be introduced in version ${next.version}`);
    if (field.deprecated) problems.push(`${field.label} is new and cannot be deprecated`);
  }
  return problems;
}

/** Fills in the bookkeeping a new version needs, so authors only describe the change. */
export function stampNextVersion(previous: InfoDefinition, draft: InfoDefinition): InfoDefinition {
  const version = previous.version + 1;
  const before = new Map(previous.fields.map((field) => [field.key, field]));
  return {
    ...draft,
    dslVersion: DSL_VERSION,
    key: previous.key,
    version,
    fields: draft.fields.map((field) => {
      const old = before.get(field.key);
      const stamped: InfoField = { ...field };
      if (old) {
        if (old.introducedIn === undefined) delete stamped.introducedIn;
        else stamped.introducedIn = old.introducedIn;
        if (old.deprecated) stamped.deprecated = old.deprecated;
        else if (field.deprecated) stamped.deprecated = { ...field.deprecated, inVersion: version };
      } else {
        stamped.introducedIn = version;
      }
      return stamped;
    }),
  };
}

export function stampFirstVersion(draft: InfoDefinition, key: string): InfoDefinition {
  return {
    ...draft,
    dslVersion: DSL_VERSION,
    key,
    version: 1,
    fields: draft.fields.map((field) => {
      const stamped = { ...field };
      delete stamped.introducedIn;
      return stamped;
    }),
  };
}

export function toInfoKey(text: string, fallback = "field"): string {
  let key = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");
  if (!key) key = fallback;
  if (!/^[a-z]/.test(key) || RESERVED_KEYS.has(key)) key = `${fallback}_${key}`.slice(0, 44);
  return key;
}

export function uniqueInfoKey(text: string, taken: Iterable<string>, fallback = "field"): string {
  const used = new Set(taken);
  const base = toInfoKey(text, fallback);
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
  return key;
}
