import { z } from "zod";
import { apiError } from "@/server/api/errors";
import { runWithActingContext } from "@/server/auth/acting-context";
import type { Actor } from "@/server/auth/actor";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import type { InterestsService } from "@/server/interests/interests-service";
import type { MilestonesService } from "@/server/milestones/milestones-service";
import { favoritesTools } from "@/server/mcp/favorites-tools";
import { interestsTools } from "@/server/mcp/interests-tools";
import { milestonesTools } from "@/server/mcp/milestones-tools";
import { memberInfoTools } from "@/server/mcp/member-info-tools";
import type { MemberInfoService } from "@/server/member-info/member-info-service";
import { recipesTools } from "@/server/mcp/recipes-tools";
import type { RecipesService } from "@/server/recipes/recipes-service";
import type { FieldsService, VisiblePersonPayload } from "@/server/privacy/fields-service";
import { ROUTE_TOOLS } from "@/server/tools/definitions";
import { filterToolOutput } from "@/server/tools/filter";
import { idParam, type ApiCall, type ToolContext, type ToolDefinition, type ToolOutput } from "@/server/tools/types";

export class ToolError extends Error {}

export type ToolResult = { ok: true; data: ToolOutput } | { ok: false; error: string };

/** Everyday tools available to children. Everything else is withheld. */
export const CHILD_TOOLS = new Set([
  "me_get",
  "profile_get",
  "profile_interpolate",
  "my_palette_get",
  "my_palette_update",
  "people_search",
  "families_list",
  "family_default_get",
  "members_list",
  "favorites_people",
  "favorites_list",
  "favorites_get",
  "favorites_create",
  "favorites_add_item",
  "favorites_update_item",
  "favorites_retire",
  "favorites_restore",
  "interests_list",
  "interests_get",
  "interests_create",
  "milestones_list",
  "milestones_get",
  "milestones_create",
  "milestones_update",
  "interests_update",
  "turns_list",
  "turn_get",
  "turn_complete",
  "turn_task_check",
  "turn_checklist_check",
  "responsibilities_list",
  "responsibility_get",
  "responsibility_complete",
  "responsibility_task_check",
  "responsibility_checklist_check",
  "responsibility_reminders",
  "calendar_events",
  "lists_list",
  "task_create",
  "task_update",
  "school_items",
  "meals_overview",
  "meal_rules_list",
  "meal_create",
  "meal_update",
  "meal_submit",
  "meal_requests_mine",
  "recipes_list",
  "recipes_get",
  "recipes_create",
  "notes_list",
  "notes_get",
  "notes_create",
  "notes_update",
  "notes_delete",
]);

/** Inputs children may not set on otherwise allowed tools. */
const CHILD_BLOCKED_INPUTS: Record<string, string[]> = {
  favorites_create: ["visibility"],
  interests_create: ["visibility"],
  milestones_create: ["visibility"],
  recipes_create: ["visibility"],
  turn_complete: ["verified", "checkedByPersonId"],
  turn_task_check: ["verified"],
  responsibility_complete: ["verified", "checkedByPersonId"],
  responsibility_task_check: ["verified"],
};

const FAVORITE_ROUTES: Record<string, string[]> = {
  favorites_list: ["GET /profile/favorites"],
  favorites_create: ["POST /profile/favorites"],
  favorites_update: ["PUT /profile/favorites/:id"],
  favorites_retire: ["PATCH /profile/favorites/:id"],
  favorites_delete: ["DELETE /profile/favorites/:id"],
  favorites_set_item_image: ["POST /profile/favorites/:id/items/:itemId/image"],
  favorites_remove_item_image: ["DELETE /profile/favorites/:id/items/:itemId/image"],
};

const INTEREST_ROUTES: Record<string, string[]> = {
  interests_list: ["GET /profile/interests"],
  interests_create: ["POST /profile/interests"],
  interests_update: ["PUT /profile/interests/:id"],
  interests_delete: ["DELETE /profile/interests/:id"],
};

const MILESTONE_ROUTES: Record<string, string[]> = {
  milestones_list: ["GET /profile/milestones"],
  milestones_get: ["GET /profile/milestones/:id"],
  milestones_create: ["POST /profile/milestones"],
  milestones_update: ["PUT /profile/milestones/:id"],
  milestones_delete: ["DELETE /profile/milestones/:id"],
};

function plainText(html: string) {
  return html
    .replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function presentFields(profile: VisiblePersonPayload) {
  return profile.customFields.map((field) => ({
    id: field.id,
    label: field.label,
    valueKind: field.valueKind,
    visibility: field.visibility,
    secret: field.secret,
    inherited: field.inherited,
    token: field.token,
  }));
}

const CUSTOM_TOOLS: ToolDefinition[] = [
  {
    name: "people_search",
    title: "Find family members",
    group: "extended",
    risk: "read",
    routes: [],
    description: "Find immediate and extended family members by name. Omit the query to list everyone.",
    input: z.object({ query: z.string().max(100).optional().describe("Part of a name, family title, or family name.") }),
    run: async (input, { actor, fields }) => ({ people: await fields.searchPeople(actor, String(input.query ?? "")) }),
  },
  {
    name: "profile_get",
    title: "Get a person profile",
    group: "extended",
    risk: "read",
    routes: ["GET /people/:personId"],
    description:
      "Return a family member's profile, biography, relationships, favorites, interests, and milestones. Custom field values are always tokenized. Secret values are never included.",
    input: z.object({ personId: idParam("personId") }),
    run: async (input, { actor, fields }) => {
      const profile = await fields.visiblePerson(actor, String(input.personId), null, { tokenize: true });
      const related = profile.relationships.length ? await fields.visiblePeople(actor) : [];
      const names = new Map(related.map((person) => [person.personId, person.name]));
      return {
        person: profile.person,
        bio: plainText(profile.profile?.bio ?? ""),
        families: profile.families.map(({ id, name }) => ({ id, name })),
        relationships: profile.relationships.map((relationship) => ({
          ...relationship,
          fromName: names.get(relationship.fromPersonId) ?? "",
          toName: names.get(relationship.toPersonId) ?? "",
        })),
        favorites: (profile.favorites ?? []).filter((favorite) => !favorite.retiredAt),
        interests: profile.interests ?? [],
        milestones: profile.milestones ?? [],
        customFields: presentFields(profile),
      };
    },
  },
  {
    name: "profile_interpolate",
    title: "Read non-secret field values",
    group: "fields",
    risk: "read",
    routes: [],
    description:
      "Return the values behind non-secret custom field tokens the caller may see. Secret tokens are never resolved.",
    input: z.object({ tokens: z.array(z.string()).max(100) }),
    run: async (input, { actor, fields }) => ({
      values: await fields.interpolateTokens(actor, input.tokens as string[]),
    }),
  },
  {
    name: "my_fields_list",
    title: "List my custom fields",
    group: "fields",
    risk: "read",
    routes: ["GET /profile/fields"],
    description: "List the caller's custom fields as tokens, with visibility settings.",
    input: z.object({}),
    run: async (_input, { actor, fields }) => {
      const self = (await fields.visiblePeople(actor)).find((person) => person.self);
      if (!self) {
        throw new ToolError("Person not found");
      }
      const profile = await fields.visiblePerson(actor, self.personId, null, { tokenize: true });
      return { customFields: presentFields(profile), visibilities: profile.visibilities };
    },
  },
];

function favoriteDefinitions(actor: Actor, favorites: FavoritesService, fields: FieldsService): ToolDefinition[] {
  return favoritesTools(actor, favorites, fields).map((tool) => ({
    name: tool.name,
    title: tool.title,
    group: "favorites",
    description: tool.description,
    risk: tool.annotations.readOnlyHint
      ? "read"
      : "destructiveHint" in tool.annotations && tool.annotations.destructiveHint
        ? "destroy"
        : tool.annotations.openWorldHint
          ? "confirm"
          : "write",
    routes: FAVORITE_ROUTES[tool.name] ?? [],
    input: tool.input,
    confirmWhen: ["visibility"],
    run: (input) => tool.run(input),
  }));
}

function milestoneDefinitions(actor: Actor, milestones: MilestonesService): ToolDefinition[] {
  return milestonesTools(actor, milestones).map((tool) => ({
    name: tool.name,
    title: tool.title,
    group: "milestones",
    description: tool.description,
    risk: tool.annotations.readOnlyHint
      ? "read"
      : "destructiveHint" in tool.annotations && tool.annotations.destructiveHint
        ? "destroy"
        : "write",
    routes: MILESTONE_ROUTES[tool.name] ?? [],
    input: tool.input,
    confirmWhen: ["visibility"],
    run: (input) => tool.run(input),
  }));
}

function interestDefinitions(actor: Actor, interests: InterestsService): ToolDefinition[] {
  return interestsTools(actor, interests).map((tool) => ({
    name: tool.name,
    title: tool.title,
    group: "interests",
    description: tool.description,
    risk: tool.annotations.readOnlyHint
      ? "read"
      : "destructiveHint" in tool.annotations && tool.annotations.destructiveHint
        ? "destroy"
        : "write",
    routes: INTEREST_ROUTES[tool.name] ?? [],
    input: tool.input,
    confirmWhen: ["visibility"],
    run: (input) => tool.run(input),
  }));
}

/** Calls the API in-process. Only a JSON body is sent, never the caller's cookies or headers. */
export function apiCaller(dispatch: (request: Request) => Promise<Response> | Response): ApiCall {
  return async (method, path, body) => {
    const response = await dispatch(
      new Request(`http://internal/api/v1${path}`, {
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    if (response.ok && response.headers.get("content-type")?.startsWith("text/calendar")) {
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "calendar.ics";
      return { filename, ics: await response.text() };
    }
    const type = response.headers.get("content-type")?.split(";")[0];
    if (response.ok && (type === "text/vcard" || type === "text/csv" || type === "text/vnd.familysearch.gedcom")) {
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "contacts";
      return { filename, content: await response.text() };
    }
    const payload: unknown = response.status === 204 ? { ok: true } : await response.json().catch(() => null);
    const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as ToolOutput) : null;
    if (!response.ok) {
      throw new ToolError(typeof data?.error === "string" ? data.error : "Something went wrong");
    }
    return data ?? { result: payload };
  };
}

export type ToolRegistry = {
  tools: ToolDefinition[];
  call: (name: string, input: unknown) => Promise<ToolResult>;
};

export function createToolRegistry(deps: {
  actor: Actor;
  child: boolean;
  api: ApiCall;
  fields: FieldsService;
  favorites?: FavoritesService;
  recipes?: RecipesService;
  interests?: InterestsService;
  milestones?: MilestonesService;
  memberInfo?: MemberInfoService;
}): ToolRegistry {
  // Tools never run with browser-session privileges.
  const actor: Actor = deps.actor.method === "session" ? { ...deps.actor, method: "jwt" } : deps.actor;
  const context: ToolContext = { actor, child: deps.child, api: deps.api, fields: deps.fields };
  const all = actor.userId
    ? [...CUSTOM_TOOLS, ...ROUTE_TOOLS, ...(deps.favorites ? favoriteDefinitions(actor, deps.favorites, deps.fields) : []), ...(deps.interests ? interestDefinitions(actor, deps.interests) : []), ...(deps.milestones ? milestoneDefinitions(actor, deps.milestones) : []), ...(deps.memberInfo ? memberInfoTools(actor, deps.memberInfo) : []), ...(deps.recipes ? recipesTools(actor, deps.recipes, deps.child) : [])]
    : ROUTE_TOOLS.filter((tool) => tool.group === "notes");
  const tools = deps.child ? all.filter((tool) => CHILD_TOOLS.has(tool.name)) : all;
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  return {
    tools,
    async call(name, input) {
      const tool = byName.get(name);
      if (!tool) {
        return { ok: false, error: "That tool is not available" };
      }
      const parsed = tool.input.safeParse(input ?? {});
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { ok: false, error: `Invalid input${issue ? ` for ${issue.path.join(".")}: ${issue.message}` : ""}` };
      }
      const args = { ...(parsed.data as Record<string, unknown>) };
      if (deps.child) {
        for (const key of CHILD_BLOCKED_INPUTS[name] ?? []) {
          delete args[key];
        }
      }
      try {
        const output = await runWithActingContext(actor, () => tool.run(args, context));
        return { ok: true, data: filterToolOutput(output, deps.child) };
      } catch (error) {
        if (error instanceof ToolError) {
          return { ok: false, error: error.message };
        }
        const mapped = apiError(error);
        if (!mapped) {
          console.error(`Tool ${name} failed`, error instanceof Error ? error.message : "unknown error");
        }
        return { ok: false, error: mapped?.body.error ?? "Something went wrong" };
      }
    },
  };
}
