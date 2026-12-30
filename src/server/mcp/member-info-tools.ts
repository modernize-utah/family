import { z } from "zod";
import { activeFields, definitionShape } from "@/lib/member-info/dsl";
import { INFO_DESCRIPTION_MAX, INFO_NAME_MAX, type InfoEntry, type InfoType } from "@/lib/member-info/types";
import { formatInfoValue } from "@/lib/member-info/values";
import type { Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import type { MemberInfoService } from "@/server/member-info/member-info-service";
import { VISIBILITIES } from "@/server/privacy/constants";
import { idParam, type ToolDefinition, type ToolRisk } from "@/server/tools/types";

const typeKey = z.string().min(1).max(48).describe("Type key, from info_types_list.");
const entryId = z.string().min(1).max(200).describe("Entry ID, from info_entries_list.");

const draft = {
  key: definitionShape.key.optional().describe("Stable key. Derived from the label when omitted."),
  label: definitionShape.label,
  description: definitionShape.description,
  category: definitionShape.category,
  icon: definitionShape.icon,
  defaultVisibility: definitionShape.defaultVisibility,
  changelog: definitionShape.changelog,
  commonFields: definitionShape.commonFields,
  sections: definitionShape.sections,
  fields: definitionShape.fields,
};

const value = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.record(z.string(), z.string()), z.null()]);

const content = {
  schemaVersion: z.number().int().min(1).optional(),
  description: z.string().max(INFO_DESCRIPTION_MAX).optional(),
  website: z.string().max(1000).optional(),
  contact: z
    .object({ name: z.string().max(INFO_NAME_MAX).optional(), phone: z.string().max(40).optional(), email: z.string().max(254).optional() })
    .optional()
    .describe("Main contact for this entry."),
  values: z
    .record(z.string(), value)
    .optional()
    .describe(
      "Values keyed by field key from info_type_get. Dates are YYYY-MM-DD, times HH:MM, durations mm:ss. address is {line1,line2,city,region,postalCode,country}; contact is {name,phone,email}; member is a personId; entry is a lineageId. Never include secure fields. Null clears a value.",
    ),
  visibility: z.enum(VISIBILITIES).optional(),
  memberCanEdit: z.boolean().optional().describe("When adding for someone else, whether that member may edit the entry."),
};

const appLink = () => new URL("/profile/important-info", appOrigin()).toString();

function summary(type: InfoType) {
  const d = type.versions.at(-1)!;
  return { key: type.key, label: d.label, description: d.description ?? "", category: d.category, source: type.source, latestVersion: type.latestVersion, archived: type.archived };
}

function present(entry: InfoEntry) {
  const fields = activeFields(entry.definition);
  return {
    id: entry.id,
    lineageId: entry.lineageId,
    personId: entry.personId,
    typeKey: entry.typeKey,
    type: entry.definition.label,
    schemaVersion: entry.schemaVersion,
    latestVersion: entry.latestVersion,
    name: entry.name,
    description: entry.description,
    website: entry.website,
    contact: entry.contact,
    values: Object.fromEntries(fields.filter((f) => !f.secure && entry.values[f.key] !== undefined).map((f) => [f.key, entry.values[f.key]])),
    display: fields
      .filter((f) => !f.secure && entry.values[f.key] !== undefined)
      .map((f) => ({ field: f.label, text: formatInfoValue(f, entry.values[f.key], entry.references) })),
    secureFieldsInAppOnly: fields.filter((f) => f.secure && entry.secureFields.includes(f.key)).map((f) => f.label),
    visibility: entry.visibility,
    canEdit: entry.canEdit,
  };
}

function saved({ entry, missingSecure }: { entry: InfoEntry; missingSecure: string[] }) {
  const labels = entry.definition.fields.filter((f) => missingSecure.includes(f.key)).map((f) => f.label);
  return {
    entry: present(entry),
    ...(labels.length ? { fillInApp: labels, note: "These required secure fields must be filled in by the user in the app.", link: appLink() } : {}),
  };
}

export function memberInfoTools(caller: Actor, info: MemberInfoService): ToolDefinition[] {
  const actor: Actor = caller.method === "session" ? { ...caller, method: "jwt" } : caller;
  const tools: ToolDefinition[] = [];
  function tool<S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; risk: ToolRisk; routes: string[]; confirmWhen?: string[] },
    shape: S,
    run: (input: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
  ) {
    tools.push({ name, group: "info", ...config, input: z.object(shape), run: (input) => run(input as z.infer<z.ZodObject<S>>) });
  }

  tool("info_types_list", { title: "List information types", description: "List built-in and family types of important information.", risk: "read", routes: ["GET /info/types"] }, {}, async () => {
    const { types, canManage } = await info.listTypes(actor);
    return { types: types.map(summary), canCreateTypes: canManage };
  });

  tool(
    "info_type_get",
    { title: "Get an information type", description: "Return a type's fields, datatypes, and choices. Defaults to the latest version.", risk: "read", routes: ["GET /info/types/:key"] },
    { typeKey, version: z.number().int().min(1).optional() },
    async (input) => {
      const type = await info.getType(actor, input.typeKey);
      const definition = input.version ? type.versions.find((v) => v.version === input.version) : type.versions.at(-1);
      return { type: summary(type), versions: type.versions.map((v) => v.version), definition: definition ?? null };
    },
  );

  tool(
    "info_type_schema",
    { title: "Get the type definition format", description: "Return the JSON Schema and versioning rules for information type definitions.", risk: "read", routes: ["GET /info/schema"] },
    {},
    async () => ({
      schema: info.schema(),
      rules: [
        "Every entry already has name, description, website, image, and a main contact. Do not repeat them as fields; relabel or hide them with commonFields.",
        "New versions may add fields and deprecate old ones. Fields and choices are never removed, and a field's key and type never change.",
        "Mark account numbers, ID numbers, and similar identifiers secure. A secure field stays secure.",
      ],
    }),
  );

  tool(
    "info_type_draft",
    {
      title: "Draft an information type",
      description: "Validate a proposed type and return its JSON without saving. Pass basedOn to draft the next version of a family type, including all of its existing fields.",
      risk: "read",
      routes: ["POST /info/types/draft"],
    },
    { ...draft, basedOn: typeKey.optional().describe("Key of the family type to draft a new version of.") },
    async ({ basedOn, ...input }) => ({ ...(await info.draftType(actor, input, basedOn)), saved: false }),
  );

  tool(
    "info_type_create",
    { title: "Create an information type", description: "Create a new information type for the family. Validate it with info_type_draft first.", risk: "confirm", routes: ["POST /families/:familyId/info-types"] },
    draft,
    async (input) => {
      const type = await info.createType(actor, input);
      return { type: summary(type), definition: type.versions.at(-1) };
    },
  );

  tool(
    "info_type_version_create",
    {
      title: "Add a version of an information type",
      description: "Publish the next version of a family type. Include every existing field; mark retired ones deprecated.",
      risk: "confirm",
      routes: ["POST /families/:familyId/info-types/:key/versions"],
    },
    { ...draft, typeKey },
    async ({ typeKey: key, ...input }) => {
      const type = await info.createTypeVersion(actor, key, input);
      return { type: summary(type), definition: type.versions.at(-1) };
    },
  );

  tool(
    "info_entries_list",
    { title: "List important information", description: "List the important information recorded for a family member. Secure values are never included.", risk: "read", routes: ["GET /info/entries"] },
    { personId: idParam("personId").optional(), typeKey: typeKey.optional(), query: z.string().max(100).optional() },
    async (input) => {
      const list = await info.list(actor, input);
      return { personId: list.personId, canAdd: list.canAdd, entries: list.entries.map(present) };
    },
  );

  tool("info_entry_get", { title: "Get important information", description: "Return one entry of important information.", risk: "read", routes: ["GET /info/entries/:id"] }, { entryId }, async (input) => ({
    entry: present(await info.get(actor, input.entryId)),
  }));

  tool(
    "info_entry_create",
    {
      title: "Add important information",
      description: "Add an entry for the caller or, for family managers, another member. Check the type's fields with info_type_get first.",
      risk: "write",
      confirmWhen: ["visibility"],
      routes: ["POST /info/entries"],
    },
    { personId: idParam("personId").optional(), typeKey, name: z.string().min(1).max(INFO_NAME_MAX), ...content },
    async (input) => saved(await info.create(actor, input)),
  );

  tool(
    "info_entry_update",
    {
      title: "Update important information",
      description: "Change an entry. Omitted values are kept. A newer schemaVersion moves the entry to that version, keeps the old one in history, and gives the entry a new ID.",
      risk: "write",
      confirmWhen: ["visibility", "schemaVersion"],
      routes: ["PATCH /info/entries/:id"],
    },
    { entryId, name: z.string().min(1).max(INFO_NAME_MAX).optional(), ...content },
    async ({ entryId: id, ...input }) => saved(await info.update(actor, id, input)),
  );

  tool("info_entry_delete", { title: "Delete important information", description: "Permanently delete an entry and its history.", risk: "destroy", routes: ["DELETE /info/entries/:id"] }, { entryId }, async (input) => {
    await info.remove(actor, input.entryId);
    return { deleted: true };
  });

  return tools;
}
