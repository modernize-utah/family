import { z } from "zod";
import type { Actor } from "@/server/auth/actor";
import type { FieldsService } from "@/server/privacy/fields-service";

export const TOOL_GROUPS = {
  profile: "Your own account and profile",
  families: "Your household, its members, and invites",
  extended: "Extended family connections, the family tree, and relationships",
  messages: "Family conversations and direct messages",
  fields: "Custom profile fields, inherited fields, and visibility",
  favorites: "Favorite things, likes, and dislikes",
  interests: "Interested In and Not Interested In profile lists",
  milestones: "Dated life events and supporting documents on a member profile",
  info: "Important information about members (school, work, sports, health, insurance) and designing custom information types",
  turns: "Turns and responsibilities (chores, task instructions, checklists, and rotations)",
  calendar: "Calendar events",
  lists: "Shared lists and tasks, such as groceries",
  school: "School assignments from Canvas",
  meals: "Recipes and recipe import, meal suggestions, meal instructions, meal plans, and prep",
  notes: "Personal notes",
} as const;
export type ToolGroup = keyof typeof TOOL_GROUPS;

/** read: no change. write: ordinary change. confirm: needs approval. destroy: removes data and needs approval. */
export type ToolRisk = "read" | "write" | "confirm" | "destroy";
export type ToolInput = Record<string, unknown>;
export type ToolOutput = Record<string, unknown>;
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiCall = (method: HttpMethod, path: string, body?: unknown) => Promise<ToolOutput>;

export type ToolContext = {
  actor: Actor;
  child: boolean;
  api: ApiCall;
  fields: FieldsService;
};

export type ToolDefinition = {
  name: string;
  title: string;
  group: ToolGroup;
  description: string;
  risk: ToolRisk;
  /** "METHOD /path" entries of the /api/v1 routes this tool covers. */
  routes: string[];
  input: z.ZodObject;
  /** Inputs that raise an ordinary write to needing approval. */
  confirmWhen?: string[];
  run: (input: ToolInput, context: ToolContext) => Promise<ToolOutput>;
};

export const idParam = (name: string) =>
  z
    .string()
    .min(1)
    .max(200)
    .regex(/^[^/\\?#%\s]+$/)
    .refine((value) => !/^\.+$/.test(value), "Invalid ID")
    .describe(
      name === "familyId"
        ? "Family ID or slug, from families_list."
        : name === "personId"
          ? "Person ID, from people_search."
          : name === "turnSlug"
            ? "Slug of the turn or responsibility, from turns_list."
            : `The ${name}.`,
    );

const VERBS = new Set(["get", "list", "create", "update", "delete", "submit", "accept", "reject", "add", "remove", "send", "resend", "revoke", "decline", "cancel", "complete", "check", "review", "skip", "sync", "rename", "clear", "set", "allow", "disallow", "dismiss", "invite"]);

export function titleFor(name: string) {
  const words = name.split("_");
  const last = words[words.length - 1];
  const text = (words.length > 1 && VERBS.has(last) ? [last, ...words.slice(0, -1)] : words).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type Options = {
  query?: string[];
  confirmWhen?: string[];
  body?: (input: ToolInput) => unknown;
  output?: (result: ToolOutput, input: ToolInput, context: ToolContext) => ToolOutput | Promise<ToolOutput>;
};

/** Declares tools for one group. Path parameters in the route become required inputs. */
export function group(name: ToolGroup) {
  return (
    tool: string,
    risk: ToolRisk,
    route: `${HttpMethod} /${string}`,
    description: string,
    shape: z.ZodRawShape = {},
    options: Options = {},
  ): ToolDefinition => {
    const [method, path] = route.split(" ") as [HttpMethod, string];
    const params = [...path.matchAll(/:(\w+)/g)].map((match) => match[1]);
    const query = options.query ?? (method === "GET" || method === "DELETE" ? Object.keys(shape) : []);
    const input = z.object({ ...Object.fromEntries(params.map((param) => [param, idParam(param)])), ...shape });
    return {
      name: tool,
      title: titleFor(tool),
      group: name,
      description,
      risk,
      routes: [route],
      input,
      confirmWhen: options.confirmWhen,
      async run(args, context) {
        const target = path.replace(/:(\w+)/g, (_, param: string) => encodeURIComponent(String(args[param])));
        const search = new URLSearchParams();
        const body: ToolInput = {};
        for (const [key, value] of Object.entries(args)) {
          if (value === undefined || params.includes(key)) {
            continue;
          }
          if (query.includes(key)) {
            search.set(key, String(value));
          } else {
            body[key] = value;
          }
        }
        const sendsBody = method !== "GET" && method !== "DELETE";
        const result = await context.api(
          method,
          search.size ? `${target}?${search}` : target,
          sendsBody ? (options.body ? options.body(body) : body) : undefined,
        );
        return options.output ? options.output(result, args, context) : result;
      },
    };
  };
}

export function needsApproval(tool: Pick<ToolDefinition, "risk" | "confirmWhen">, input: unknown, child: boolean) {
  if (tool.risk === "read") {
    return false;
  }
  if (child || tool.risk !== "write") {
    return true;
  }
  const args = (input ?? {}) as ToolInput;
  return (tool.confirmWhen ?? []).some((key) => args[key] !== undefined && args[key] !== false);
}
