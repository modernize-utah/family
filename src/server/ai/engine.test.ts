import { createMcpHandler } from "@modelcontextprotocol/server";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { connectMcp, createModerator, runTurn, type AgentToolSource } from "@/server/ai/engine";
import { SUPPORT_REPLY, type SafetyCategory } from "@/server/ai/safety";
import { CHAT_ID, chatBody, memoryStore, TEST_ENV } from "@/server/ai/test-fixtures";
import { startTurn } from "@/server/ai/turn";
import type { WebAccess } from "@/server/ai/web";
import { createRegistryServer } from "@/server/mcp/registry-server";
import type { FieldsService } from "@/server/privacy/fields-service";
import { createToolRegistry } from "@/server/tools/registry";

const usage = {
  inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 100, text: 100, reasoning: 0 },
};
type Step = { text: string } | { tool: string; input: object };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function chunks(step: Step, index: number): any[] {
  return "text" in step
    ? [
        { type: "text-start", id: "1" },
        { type: "text-delta", id: "1", delta: step.text },
        { type: "text-end", id: "1" },
        { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
      ]
    : [
        { type: "tool-call", toolCallId: `call-${index}-${Math.random()}`, toolName: step.tool, input: JSON.stringify(step.input) },
        { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_calls" }, usage },
      ];
}

function setup(child = false, verdict: (stage: string) => SafetyCategory = () => "safe", web?: WebAccess) {
  const memory = memoryStore();
  const call = jest.fn(async (name: string) => ({ ran: name }));
  const schema = { type: "object", properties: { familyId: { type: "string" } } };
  const source: AgentToolSource = {
    tools: [
      { name: "meal_create", title: "Create", description: "", group: "meals", risk: "write", confirmWhen: [], schema },
      { name: "meal_delete", title: "Delete", description: "", group: "meals", risk: "destroy", confirmWhen: [], schema },
      { name: "lists_list", title: "Lists", description: "", group: "lists", risk: "read", confirmWhen: [], schema },
    ],
    call,
    close: async () => undefined,
  };
  const offered: string[][] = [];
  const prompts: unknown[] = [];
  async function send(steps: Step[], body: object = chatBody()) {
    const start = await startTurn(body, { scope: { userId: "u1", personId: "p1" }, child, chatEnabled: true }, {
      store: memory.store,
      env: TEST_ENV,
      newId: () => `m${Math.random()}`,
      moderator: () => async (stage) => verdict(stage),
      notifyGuardians: async () => undefined,
    });
    if (start.kind !== "run") throw new Error(JSON.stringify(start));
    let index = 0;
    const model = new MockLanguageModelV4({
      doStream: async (options) => {
        prompts.push(options.prompt);
        offered.push((options.tools ?? []).map((tool) => tool.name));
        return { stream: simulateReadableStream({ chunks: chunks(steps[index], index++) }) };
      },
    });
    const work: Promise<unknown>[] = [];
    const response = await runTurn(start.turn, {
      model, source, rules: "rules", name: "Ada", personId: "p1", family: null, waitUntil: (w) => void work.push(w), web: web && { access: web },
    });
    const text = await response.text();
    await Promise.all(work);
    return text;
  }
  const stored = () => memory.chats.get(CHAT_ID)!;
  const approvalId = () => stored().messages.at(-1)!.parts.find((part) => part.approval)!.approval!.id;
  return { ...memory, call, send, stored, approvalId, offered, prompts };
}

it("streams a reply, loads tools on demand, and records usage", async () => {
  const t = setup();
  const out = await t.send([
    { tool: "load_tools", input: { groups: ["lists"] } },
    { tool: "lists_list", input: { familyId: "f1" } },
    { text: "All done" },
  ]);
  expect(out).toContain("All done");
  expect(t.offered[0]).not.toContain("lists_list");
  expect(t.offered[1]).toContain("lists_list");
  expect(t.call).toHaveBeenCalledWith("lists_list", { familyId: "f1" });
  expect(t.usage).toHaveLength(3);
  expect(t.stored().busy).toBe(false);
  expect(t.stored().messages).toHaveLength(2);
});

it("waits for approval before deleting and runs it once", async () => {
  const t = setup();
  await t.send([{ tool: "meal_delete", input: { familyId: "f1" } }]);
  expect(t.call).not.toHaveBeenCalled();
  const body = chatBody({ approvals: [{ id: t.approvalId(), approved: true }] });
  await t.send([{ text: "Deleted" }], body);
  expect(t.call).toHaveBeenCalledTimes(1);
  expect(t.stored().messages).toHaveLength(2);
  expect(t.stored().messages[1].parts.find((p) => p.approval)?.state).toBe("output-available");
  await expect(t.send([{ text: "again" }], body)).rejects.toThrow("already answered");
});

it("continues after a declined or abandoned approval", async () => {
  const t = setup();
  await t.send([{ tool: "meal_delete", input: {} }]);
  expect(await t.send([{ text: "Okay" }], chatBody({ approvals: [{ id: t.approvalId(), approved: false }] }))).toContain("Okay");
  await t.send([{ tool: "meal_delete", input: {} }]);
  expect(await t.send([{ text: "Moving on" }])).toContain("Moving on");
  expect(t.call).not.toHaveBeenCalled();
});

it("requires approval for any write by a child", async () => {
  const t = setup(true);
  await t.send([{ tool: "meal_create", input: { familyId: "f1" } }]);
  expect(t.call).not.toHaveBeenCalled();
  expect(await t.send([{ text: "Saved" }], chatBody({ approvals: [{ id: t.approvalId(), approved: true }] }))).toContain("Saved");
  expect(t.call).toHaveBeenCalledTimes(1);
});

it("withholds unsafe replies from children", async () => {
  const t = setup(true, (stage) => (stage === "output" ? "violence" : "safe"));
  const out = await t.send([{ text: "UNSAFE CONTENT" }]);
  expect(out).not.toContain("UNSAFE");
  expect(out).toContain("can't share");
  expect(JSON.stringify(t.stored().messages)).not.toContain("UNSAFE");
  expect(t.safety).toEqual([{ stage: "output", category: "violence", notified: false }]);
});

it("does not log self-harm signals found in a reply", async () => {
  const t = setup(true, (stage) => (stage === "output" ? "self_harm" : "safe"));
  await t.send([{ text: "something" }]);
  expect(t.stored().messages[1].parts[0].text).toBe(SUPPORT_REPLY);
  expect(t.safety).toHaveLength(0);
});

it("classifies content with a separate model call", async () => {
  const record = jest.fn(async () => undefined);
  const model = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: '{"category":"hate"}' }],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      warnings: [],
    }),
  });
  expect(await createModerator(model, record)("input", "x")).toBe("hate");
  expect(record).toHaveBeenCalled();
});

it("talks to the MCP server in-process with the bearer token", async () => {
  const registry = createToolRegistry({
    actor: { tenantId: "t1", userId: "u1", method: "jwt" },
    child: false,
    api: async () => ({ notes: [{ title: "Hi" }] }),
    fields: {} as FieldsService,
  });
  const seen = new Set<string | null>();
  const source = await connectMcp("tok", async (request) => {
    seen.add(request.headers.get("authorization"));
    return createMcpHandler(() => createRegistryServer(registry, "rules")).fetch(request);
  });
  expect(source.tools.find((tool) => tool.name === "family_delete")).toMatchObject({ group: "families", risk: "destroy" });
  expect(source.tools).toHaveLength(registry.tools.length);
  expect(await source.call("notes_list", {})).toEqual({ notes: [{ title: "Hi" }] });
  expect([...seen]).toEqual(["Bearer tok"]);
  await source.close();
});

it("sends attachments to the model and stores only references", async () => {
  const t = setup();
  t.upload("f1");
  t.upload("f2", "text/plain", "Picnic at noon");
  await t.send([{ text: "Nice" }], chatBody({ message: "Look", attachmentIds: ["f1", "f2"] }));
  const prompt = JSON.stringify(t.prompts[0]);
  expect(prompt).toContain('"mediaType":"image/jpeg"');
  expect(prompt).toContain("Picnic at noon");
  expect(t.stored().messages[0].parts[0]).toMatchObject({ type: "file", url: "/api/agent/attachments/f1" });
});

const webAccess = (): WebAccess => ({
  search: async () => ({ summary: "Tacos are popular.", sources: [{ title: "Food", url: "https://example.com/tacos" }] }),
  read: async (url) => ({ url, title: "Food", text: "Tacos are a popular dinner for families everywhere." }),
});

it("searches the web and then asks before changing anything", async () => {
  const t = setup(false, undefined, webAccess());
  await t.send([{ tool: "meal_create", input: {} }, { text: "Saved" }]);
  expect(t.call).toHaveBeenCalledTimes(1);
  await t.send([
    { tool: "search_web", input: { query: "popular dinners" } },
    { tool: "read_web_page", input: { url: "https://example.com/tacos" } },
    { tool: "meal_create", input: {} },
  ]);
  expect(t.offered[0]).toEqual(expect.arrayContaining(["search_web", "read_web_page"]));
  expect(JSON.stringify(t.prompts[0])).toContain("Looking things up on the web");
  expect(JSON.stringify(t.prompts.at(-1))).toContain("popular dinner for families");
  expect(t.call).toHaveBeenCalledTimes(1);
  await t.send([{ text: "Saved again" }], chatBody({ approvals: [{ id: t.approvalId(), approved: true }] }));
  expect(t.call).toHaveBeenCalledTimes(2);
});

it("screens web lookups for children", async () => {
  const t = setup(true, (stage) => (stage === "web" ? "other" : "safe"), webAccess());
  await t.send([{ tool: "search_web", input: { query: "popular dinners" } }, { text: "Ask a parent." }]);
  expect(JSON.stringify(t.stored().messages)).not.toContain("Tacos");
  expect(t.safety).toEqual([{ stage: "web", category: "other", notified: false }]);
});
