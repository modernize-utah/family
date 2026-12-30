import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { INTEREST_KINDS } from "@/lib/interests";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { InterestsService } from "@/server/interests/interests-service";
import { VISIBILITIES } from "@/server/privacy/constants";

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DESTROY = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const interestId = z.string().min(1).describe("ID of the interest, from interests_list or interests_create.");
const kind = z
  .enum(INTEREST_KINDS)
  .describe('Use "interested" for Interested In, or "not_interested" for Not Interested In.');
const name = z.string().describe('Area of interest, such as "Reading" or "Math".');
const description = z
  .string()
  .describe('Details, such as favorite authors or the kinds of math the member dislikes.');
const level = z
  .number()
  .int()
  .min(1)
  .max(5)
  .describe(
    "Strength from 1 to 5. For Interested In, 1 is sometimes enjoy and 5 is might want to major in. For Not Interested In, 1 is can handle and 5 is loath.",
  );
const visibility = z
  .enum(VISIBILITIES)
  .describe("Who can see this entry: public, immediate family, extended family, or private.");

async function respond(run: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const payload = await run();
    return { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload };
  } catch (error) {
    const mapped = apiError(error);
    if (!mapped) {
      console.error("Interests MCP tool failed", error);
    }
    return { isError: true, content: [{ type: "text", text: mapped?.body.error ?? "Something went wrong" }] };
  }
}

type Annotations = typeof READ;

export type InterestsTool = {
  name: string;
  title: string;
  description: string;
  annotations: Annotations;
  input: z.ZodObject;
  run: (input: unknown) => Promise<Record<string, unknown>>;
};

export function registerInterestsTools(server: McpServer, actor: Actor, interests: InterestsService) {
  for (const { name: toolName, title, description: toolDescription, annotations, input, run } of interestsTools(actor, interests)) {
    server.registerTool(toolName, { title, description: toolDescription, annotations, inputSchema: input }, (args: unknown) =>
      respond(() => run(args)),
    );
  }
}

export function interestsTools(actor: Actor, interests: InterestsService): InterestsTool[] {
  const tools: InterestsTool[] = [];
  function tool<S extends z.ZodRawShape>(
    toolName: string,
    config: { title: string; description: string; annotations: Annotations },
    shape: S,
    run: (input: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
  ) {
    tools.push({ name: toolName, ...config, input: z.object(shape), run: (input) => run(input as z.infer<z.ZodObject<S>>) });
  }

  tool(
    "interests_list",
    {
      title: "List interests",
      description:
        "List Interested In and Not Interested In entries the caller may see. Defaults to the caller's own lists.",
      annotations: READ,
    },
    {
      personId: z.string().optional().describe("Person to look up. Omit for the caller."),
      kind: kind.optional().describe("Limit the list to Interested In or Not Interested In."),
      query: z.string().optional().describe("Case-insensitive text to find in names, descriptions, or level labels."),
    },
    async (input) => ({ interests: await interests.list(actor, input) }),
  );

  tool(
    "interests_get",
    { title: "Get an interest", description: "Return one Interested In or Not Interested In entry.", annotations: READ },
    { interestId },
    async (input) => ({ interest: await interests.get(actor, input.interestId) }),
  );

  tool(
    "interests_create",
    {
      title: "Create an interest",
      description:
        "Add an Interested In or Not Interested In entry to the caller's profile. Include a name, a description, and a level from 1 to 5.",
      annotations: WRITE,
    },
    {
      kind,
      name,
      description: description.optional(),
      level,
      visibility: visibility.optional().describe("Who can see it. Defaults to immediate."),
    },
    async (input) => ({ interest: await interests.create(actor, input) }),
  );

  tool(
    "interests_update",
    {
      title: "Update an interest",
      description: "Change only the fields provided on an Interested In or Not Interested In entry.",
      annotations: WRITE,
    },
    {
      interestId,
      kind: kind.optional(),
      name: name.optional(),
      description: description.optional(),
      level: level.optional(),
      visibility: visibility.optional(),
    },
    async ({ interestId: id, ...patch }) => ({ interest: await interests.update(actor, id, patch) }),
  );

  tool(
    "interests_delete",
    {
      title: "Delete an interest",
      description: "Permanently delete an Interested In or Not Interested In entry.",
      annotations: DESTROY,
    },
    { interestId },
    async (input) => {
      await interests.remove(actor, input.interestId);
      return { deleted: true, interestId: input.interestId };
    },
  );

  return tools;
}
