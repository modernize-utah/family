import { createMCPClient } from "@ai-sdk/mcp";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  generateText,
  isStepCount,
  jsonSchema,
  Output,
  streamText,
  toUIMessageStream,
  tool,
  type JSONSchema7,
  type LanguageModel,
  type LanguageModelUsage,
  type ToolSet,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { z } from "zod";
import { READ_WEB_PAGE, SEARCH_WEB } from "@/lib/agent-web";
import { attachmentsIn, convertWithAttachments, nativeFile, withInputs } from "@/server/ai/attachments";
import type { TokenUsage } from "@/server/ai/config";
import {
  buildInstructions,
  createToolSelection,
  isToolGroup,
  limitToolOutput,
  LOAD_TOOLS,
  recentHistory,
  type ChatMessage,
} from "@/server/ai/conversation";
import { MODERATION_INSTRUCTIONS, readableText, SAFETY_CATEGORIES, WEB_MODERATION_NOTE, type Moderator } from "@/server/ai/safety";
import { reviewReply, TURN_TIMEOUT_MS, type PreparedTurn } from "@/server/ai/turn";
import { createWebSession, QUERY_MAX, trimWebHistory, webInstructions, type WebAccess } from "@/server/ai/web";
import type { AgentAttachmentData } from "@/server/db/ai-records";
import { needsApproval, TOOL_GROUPS, type ToolGroup, type ToolRisk } from "@/server/tools/types";

const MAX_STEPS = 12;
const FAILED = "The assistant ran into a problem. Please try again.";

const asUi = (messages: ChatMessage[]) => messages as unknown as UIMessage[];
const asChat = (message: UIMessage) => message as unknown as ChatMessage;

export const tokenUsage = (usage: LanguageModelUsage): TokenUsage => ({
  inputTokens: usage.inputTokens ?? 0,
  outputTokens: usage.outputTokens ?? 0,
  cacheReadTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
  cacheWriteTokens: usage.inputTokenDetails?.cacheWriteTokens ?? 0,
});

type Options = Record<string, Record<string, unknown>>;

const STAGE_LABELS = { input: "Message written by a child", output: "Assistant reply for a child", tool: "Change the assistant wants to save for a child", web: "Web lookup for a child" };

export function createModerator(model: LanguageModel, record: (usage: TokenUsage) => Promise<void>, providerOptions?: Options): Moderator {
  return async (stage, content) => {
    // Screen long content in pieces so nothing is skipped.
    for (let start = 0; start < content.length; start += 20_000) {
      const result = await generateText({
        model,
        instructions: stage === "web" ? `${MODERATION_INSTRUCTIONS}\n\n${WEB_MODERATION_NOTE}` : MODERATION_INSTRUCTIONS,
        prompt: `${STAGE_LABELS[stage]}, encoded as a JSON string:\n${JSON.stringify(content.slice(Math.max(0, start - 500), start + 20_000))}`,
        output: Output.object({ schema: z.object({ category: z.enum(SAFETY_CATEGORIES) }) }),
        maxOutputTokens: 2000,
        reasoning: "low",
        maxRetries: 1,
        timeout: 30_000,
        providerOptions: providerOptions as never,
      });
      await record(tokenUsage(result.usage));
      const { category } = result.output;
      if (category !== "safe") {
        return category;
      }
    }
    return "safe";
  };
}

/** Screens images and PDFs a child attached. */
export function createFileModerator(
  model: LanguageModel,
  record: (usage: TokenUsage) => Promise<void>,
  files: AgentAttachmentData[],
  providerOptions?: Options,
): Moderator {
  return async (_stage, content) => {
    const result = await generateText({
      model,
      instructions: `${MODERATION_INSTRUCTIONS}\n\nThese are files a child attached. Ordinary photos of people, pets, places, and school work are safe. Nudity or sexual content in any file is sexual.`,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `Files attached by a child, with names encoded as a JSON string:\n${JSON.stringify(content)}` },
            ...files.flatMap((file) => nativeFile(file, { readsImages: true, readsDocuments: true }) ?? []),
          ],
        },
      ],
      output: Output.object({ schema: z.object({ category: z.enum(SAFETY_CATEGORIES) }) }),
      maxOutputTokens: 2000,
      reasoning: "low",
      maxRetries: 1,
      timeout: 60_000,
      providerOptions: providerOptions as never,
    });
    await record(tokenUsage(result.usage));
    return result.output.category;
  };
}

export type AgentTool = {
  name: string;
  title: string;
  description: string;
  group: ToolGroup;
  risk: ToolRisk;
  confirmWhen: string[];
  schema: Record<string, unknown>;
};
export type AgentToolSource = {
  tools: AgentTool[];
  call: (name: string, input: Record<string, unknown>) => Promise<unknown>;
  close: () => Promise<void>;
};

const RISKS: ToolRisk[] = ["read", "write", "confirm", "destroy"];

/** Connects to the Family MCP server in-process with a short-lived JWT. */
export async function connectMcp(token: string, handle: (request: Request) => Promise<Response>): Promise<AgentToolSource> {
  const client = await createMCPClient({
    clientName: "family-agent",
    transport: {
      type: "http",
      url: "http://localhost/mcp",
      headers: { Authorization: `Bearer ${token}` },
      fetch: async (input, init) => handle(new Request(input, init)),
    },
  });
  const listed = await client.listTools();
  const tools: AgentTool[] = [];
  for (const item of listed.tools) {
    const meta = item._meta ?? {};
    const group = meta["family/group"];
    const risk = RISKS.find((value) => value === meta["family/risk"]);
    if (!isToolGroup(group) || !risk) {
      continue;
    }
    const confirmWhen = meta["family/confirmWhen"];
    const schema: Record<string, unknown> = { ...item.inputSchema };
    delete schema.$schema;
    tools.push({
      name: item.name,
      title: typeof item.title === "string" ? item.title : item.name,
      description: item.description ?? "",
      group,
      risk,
      confirmWhen: Array.isArray(confirmWhen) ? confirmWhen.map(String) : [],
      schema,
    });
  }
  return {
    tools,
    async call(name, input) {
      const result = await client.callTool({ name, arguments: input });
      if (!("content" in result) || !Array.isArray(result.content)) {
        return { error: "Something went wrong" };
      }
      const first = result.content[0] as { text?: string } | undefined;
      if (result.isError) {
        return { error: first?.text ?? "Something went wrong" };
      }
      return result.structuredContent ?? { result: first?.text ?? "" };
    },
    close: () => client.close().catch(() => undefined),
  };
}

function textChunks(id: string, text: string): UIMessageChunk[] {
  return [
    { type: "start", messageId: id },
    { type: "start-step" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish-step" },
    { type: "finish" },
  ];
}

const streamOf = (chunks: UIMessageChunk[]) =>
  new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });

export const replyResponse = (text: string) => createUIMessageStreamResponse({ stream: streamOf(textChunks(generateId(), text)) });

export async function runTurn(
  turn: PreparedTurn,
  deps: {
    model: LanguageModel;
    providerOptions?: Options;
    source: AgentToolSource;
    rules: string;
    name: string;
    personId: string;
    family: { id: string; name: string } | null;
    waitUntil?: (work: Promise<unknown>) => void;
    web?: { access: WebAccess; names?: string[]; ownHosts?: string[] };
  },
): Promise<Response> {
  const { source } = deps;
  const history = recentHistory(turn.messages);
  const selection = createToolSelection(source.tools, turn.request.page, history);
  const byName = new Map(source.tools.map((item) => [item.name, item]));
  const groups = selection.available();
  const guard = turn.guard;
  const web =
    deps.web && turn.web
      ? createWebSession({
          ...deps.web,
          history,
          child: turn.child,
          guard: guard && ((content) => guard("web", content)),
          overBudget: turn.overBudget,
          ids: [deps.personId, ...(deps.family ? [deps.family.id] : [])],
        })
      : null;
  const canSearch = Boolean(web && deps.web?.access.search);
  const webTools = web ? [...(canSearch ? [SEARCH_WEB] : []), READ_WEB_PAGE] : [];

  const tools: ToolSet = {
    [LOAD_TOOLS]: tool({
      title: "Get ready",
      description: "Load the tools for one or more areas of the Family app. They become available on your next step.",
      inputSchema: z.object({ groups: z.array(z.enum(Object.keys(TOOL_GROUPS) as [ToolGroup, ...ToolGroup[]])).min(1).max(3) }),
      execute: async (input) => {
        [...input.groups].reverse().forEach(selection.load);
        return { loaded: input.groups.filter((group) => groups.includes(group)) };
      },
    }),
  };
  if (web && canSearch) {
    tools[SEARCH_WEB] = tool({
      title: "Search the web",
      description: "Search the public web for current facts. Returns a summary and the sources it came from. The query leaves the Family app, so keep private details out of it.",
      inputSchema: z.object({ query: z.string().min(2).max(QUERY_MAX).describe("A short, self-contained search query.") }),
      execute: (input, { abortSignal }) => web.search(input.query, abortSignal),
    });
  }
  if (web) {
    tools[READ_WEB_PAGE] = tool({
      title: "Read web page",
      description: "Read the text of a public web page or PDF. Works only for links the user wrote in this chat and sources returned by a web search.",
      inputSchema: z.object({ url: z.string().min(4).max(2000).describe("The link, exactly as given.") }),
      execute: (input) => web.read(input.url),
    });
  }
  for (const item of source.tools) {
    tools[item.name] = tool({
      title: item.title,
      description: item.description,
      inputSchema: jsonSchema<Record<string, unknown>>(item.schema as JSONSchema7),
      execute: async (input) => {
        if (turn.guard && item.risk !== "read") {
          const outcome = await turn.guard("tool", readableText(input));
          if (!outcome.allowed) {
            return { error: "This change can't be made." };
          }
        }
        try {
          const output = limitToolOutput(await source.call(item.name, input));
          web?.observe(item.name, output);
          return output;
        } catch {
          return { error: "Something went wrong" };
        }
      },
    });
  }

  const result = streamText({
    model: deps.model,
    instructions: buildInstructions({
      rules: deps.rules,
      child: turn.child,
      name: deps.name,
      personId: deps.personId,
      family: deps.family,
      page: turn.request.page,
      timeZone: turn.request.timeZone,
      groups,
      hasAttachments: attachmentsIn(history).length > 0,
      web: web ? webInstructions({ canSearch, child: turn.child }) : undefined,
    }),
    messages: await convertWithAttachments(trimWebHistory(history), turn.attachments, withInputs(turn.model), (messages) =>
      convertToModelMessages(asUi(messages), { tools, ignoreIncompleteToolCalls: true }),
    ),
    tools,
    prepareStep: () => ({ activeTools: [...webTools, ...selection.active()] }),
    toolApproval: ({ toolCall }) => {
      const item = byName.get(toolCall.toolName);
      if (!item) return undefined;
      if (needsApproval(item, toolCall.input, turn.child)) return "user-approval";
      if (!web?.exposed()) return undefined;
      // Text from the web could be steering the assistant, so the user confirms what happens next.
      if (item.risk !== "read") return "user-approval";
      if (item.name === "recipes_import_preview") {
        const { url, imageUrls } = (toolCall.input ?? {}) as { url?: unknown; imageUrls?: unknown };
        const links = [url, ...(Array.isArray(imageUrls) ? imageUrls : [])].filter(Boolean);
        if (links.some((link) => !web.known(link))) return "user-approval";
      }
      return undefined;
    },
    stopWhen: [isStepCount(MAX_STEPS), () => turn.overBudget()],
    maxOutputTokens: Math.min(turn.model.maxOutputTokens || 8000, turn.child ? 4000 : 8000),
    timeout: { totalMs: TURN_TIMEOUT_MS },
    providerOptions: deps.providerOptions as never,
    onStepEnd: async (step) => {
      await turn.recordUsage(tokenUsage(step.usage)).catch(() => console.error("Could not record AI usage"));
    },
    onError: ({ error }) => {
      console.error("Agent model call failed", error instanceof Error ? error.name : "unknown error");
    },
  });

  const finish = async (reply: ChatMessage | null) => {
    try {
      await turn.finish(reply);
    } finally {
      await source.close();
    }
  };

  let replacement: ChatMessage | null = null;
  let failed = false;
  const stream = toUIMessageStream({
    stream: result.stream,
    tools,
    originalMessages: asUi(turn.messages),
    generateMessageId: generateId,
    sendReasoning: !turn.child,
    onError: () => FAILED,
    onEnd: async ({ responseMessage }) => {
      const reply = asChat(responseMessage);
      if (turn.child) {
        replacement = await reviewReply(turn, reply);
      }
      await finish(replacement ?? reply);
    },
  });

  if (!turn.child) {
    return createUIMessageStreamResponse({
      stream,
      consumeSseStream: ({ stream: copy }) => {
        const work = consumeStream({ stream: copy }).finally(() => finish(null));
        deps.waitUntil?.(work);
        return work;
      },
    });
  }

  // Children see a reply only after it has been screened.
  const collect = (async () => {
    const chunks: UIMessageChunk[] = [];
    const reader = stream.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        failed ||= value.type === "error";
        chunks.push(value);
      }
    } finally {
      await finish(null);
    }
    const swapped = replacement as ChatMessage | null;
    if (swapped) {
      const last = turn.messages.at(-1);
      const kept: UIMessageChunk[] =
        last?.id === swapped.id
          ? chunks.flatMap((chunk): UIMessageChunk[] =>
              chunk.type === "tool-output-available"
                ? [{ type: chunk.type, toolCallId: chunk.toolCallId, output: { done: true } }]
                : chunk.type === "tool-output-error"
                  ? [{ type: chunk.type, toolCallId: chunk.toolCallId, errorText: "This action didn't finish." }]
                  : chunk.type === "tool-output-denied"
                    ? [chunk]
                    : [],
            )
          : [];
      const [start, ...rest] = textChunks(swapped.id, swapped.parts.at(-1)?.text ?? "");
      return [start, ...kept, ...rest];
    }
    return failed && chunks.length === 0 ? [{ type: "error", errorText: FAILED } as UIMessageChunk] : chunks;
  })();
  deps.waitUntil?.(collect.catch(() => undefined));
  return createUIMessageStreamResponse({
    keepAliveMs: 10_000,
    stream: createUIMessageStream({
      execute: async ({ writer }) => {
        (await collect).forEach((chunk) => writer.write(chunk));
      },
      onError: () => FAILED,
    }),
  });
}
