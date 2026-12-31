import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { MILESTONE_TYPES } from "@/lib/milestones";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { MilestonesService } from "@/server/milestones/milestones-service";
import { VISIBILITIES } from "@/server/privacy/constants";

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DESTROY = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const milestoneId = z.string().min(1).describe("ID of the milestone, from milestones_list or milestones_create.");
const type = z.enum(MILESTONE_TYPES).describe("Blessing, christening, baptism, ordination, marriage, graduation, event, or other.");
const name = z.string().describe("Name of the milestone.");
const description = z.string().describe("What happened.");
const location = z.string().describe("Where it happened.");
const date = z.string().describe("Calendar day as YYYY-MM-DD.");
const detail = z
  .string()
  .optional()
  .describe("Required for some types: office for ordination, level for graduation, category for event, label for other.");
const visibility = z.enum(VISIBILITIES).describe("Who can see this milestone: public, immediate family, extended family, or private.");
const personId = z.string().optional().describe("Person to look up or update. Omit for the caller. Parents may pass a child's person ID.");

async function respond(run: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const payload = await run();
    return { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload };
  } catch (error) {
    const mapped = apiError(error);
    if (!mapped) {
      console.error("Milestones MCP tool failed", error);
    }
    return { isError: true, content: [{ type: "text", text: mapped?.body.error ?? "Something went wrong" }] };
  }
}

type Annotations = typeof READ;

export type MilestonesTool = {
  name: string;
  title: string;
  description: string;
  annotations: Annotations;
  input: z.ZodObject;
  run: (input: unknown) => Promise<Record<string, unknown>>;
};

export function milestonesTools(actor: Actor, milestones: MilestonesService): MilestonesTool[] {
  const tools: MilestonesTool[] = [];
  function tool<S extends z.ZodRawShape>(
    toolName: string,
    config: { title: string; description: string; annotations: Annotations },
    shape: S,
    run: (input: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
  ) {
    tools.push({ name: toolName, ...config, input: z.object(shape), run: (input) => run(input as z.infer<z.ZodObject<S>>) });
  }

  tool(
    "milestones_list",
    {
      title: "List milestones",
      description: "List milestones the caller may see. Defaults to the caller's own milestones. Parents may list a child's.",
      annotations: READ,
    },
    { personId },
    async (input) => milestones.list(actor, input),
  );

  tool(
    "milestones_get",
    { title: "Get a milestone", description: "Return one milestone, including attachment names. Files themselves are opened in the app.", annotations: READ },
    { milestoneId },
    async (input) => ({ milestone: await milestones.get(actor, input.milestoneId) }),
  );

  tool(
    "milestones_create",
    {
      title: "Create a milestone",
      description:
        "Add a milestone. Include name, type, description, location, and date. Ordination needs office, graduation needs level, event needs category, and other needs label, all in detail. Parents may pass a child's personId. Upload supporting files in the app.",
      annotations: WRITE,
    },
    {
      personId,
      name,
      type,
      detail,
      description,
      location,
      date,
      visibility: visibility.optional().describe("Who can see it. Defaults to immediate."),
    },
    async (input) => ({ milestone: await milestones.create(actor, input) }),
  );

  tool(
    "milestones_update",
    {
      title: "Update a milestone",
      description: "Change only the fields provided on a milestone. Parents may update a child's milestone.",
      annotations: WRITE,
    },
    {
      milestoneId,
      name: name.optional(),
      type: type.optional(),
      detail,
      description: description.optional(),
      location: location.optional(),
      date: date.optional(),
      visibility: visibility.optional(),
    },
    async ({ milestoneId: id, ...patch }) => ({ milestone: await milestones.update(actor, id, patch) }),
  );

  tool(
    "milestones_delete",
    {
      title: "Delete a milestone",
      description: "Permanently delete a milestone and its files.",
      annotations: DESTROY,
    },
    { milestoneId },
    async (input) => {
      await milestones.remove(actor, input.milestoneId);
      return { deleted: true, milestoneId: input.milestoneId };
    },
  );

  return tools;
}

export async function runMilestonesTool(tool: MilestonesTool, input: unknown) {
  return respond(() => tool.run(input));
}
