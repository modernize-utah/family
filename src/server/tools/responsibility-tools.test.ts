import type { Actor } from "@/server/auth/actor";
import type { FieldsService } from "@/server/privacy/fields-service";
import { createToolRegistry } from "@/server/tools/registry";

const actor: Actor = { tenantId: "t1", userId: "u1", method: "jwt" };
const fields = { visiblePeople: jest.fn(async () => []) } as unknown as FieldsService;

const bathroom = {
  id: "turn_bath",
  slug: "bathroom",
  kind: "responsibility",
  title: "Bathroom",
  tasks: [
    {
      id: "task_tub",
      title: "Tub",
      instructions: "Scrub the tub.",
      checklist: [],
    },
    {
      id: "task_sink",
      title: "Sink",
      instructions: "",
      checklist: [
        { id: "item_wipe", title: "Wipe the counter" },
        { id: "item_mirror", title: "Clean the mirror" },
      ],
    },
  ],
};

function registry(api: jest.Mock) {
  return createToolRegistry({ actor, child: false, api, fields });
}

describe("responsibility tools", () => {
  it("creates a responsibility with task instructions and a checklist", async () => {
    const api = jest.fn(async () => ({ turn: bathroom }));
    const tools = registry(api);
    const result = await tools.call("responsibility_create", {
      familyId: "fam",
      title: "Bathroom",
      participantPersonIds: ["p1"],
      tasks: [
        { title: "Tub", instructions: "Scrub the tub." },
        { title: "Sink", checklist: ["Wipe the counter", "Clean the mirror"] },
      ],
    });
    expect(result.ok).toBe(true);
    expect(api).toHaveBeenCalledWith("POST", "/families/fam/turns", {
      title: "Bathroom",
      participantPersonIds: ["p1"],
      kind: "responsibility",
      tasks: [
        { title: "Tub", instructions: "Scrub the tub.", checklist: [] },
        { title: "Sink", instructions: "", checklist: ["Wipe the counter", "Clean the mirror"] },
      ],
    });
  });

  it("adds instructions to an existing task", async () => {
    const api = jest.fn(async (method: string) => (method === "GET" ? { turn: bathroom } : { turn: bathroom }));
    const tools = registry(api);
    const result = await tools.call("responsibility_instructions_set", {
      familyId: "fam",
      turnSlug: "bathroom",
      taskTitle: "Tub",
      instructions: "Rinse, then scrub.",
    });
    expect(result.ok).toBe(true);
    expect(api).toHaveBeenCalledWith("PATCH", "/families/fam/turns/bathroom", {
      tasks: [
        { title: "Tub", instructions: "Rinse, then scrub.", checklist: [] },
        { title: "Sink", instructions: "", checklist: ["Wipe the counter", "Clean the mirror"] },
      ],
    });
  });

  it("adds checklist items to a task", async () => {
    const api = jest.fn(async (method: string) => (method === "GET" ? { turn: bathroom } : { turn: bathroom }));
    const tools = registry(api);
    const result = await tools.call("responsibility_checklist_item_add", {
      familyId: "fam",
      turnSlug: "bathroom",
      taskId: "task_sink",
      items: ["Dry the faucet"],
    });
    expect(result.ok).toBe(true);
    expect(api).toHaveBeenCalledWith("PATCH", "/families/fam/turns/bathroom", {
      tasks: [
        { title: "Tub", instructions: "Scrub the tub.", checklist: [] },
        { title: "Sink", instructions: "", checklist: ["Wipe the counter", "Clean the mirror", "Dry the faucet"] },
      ],
    });
  });

  it("checks a task by title and approves it", async () => {
    const api = jest.fn(async (method: string, path: string) => {
      if (method === "GET") {
        return { turn: bathroom };
      }
      return { turn: bathroom, path };
    });
    const tools = registry(api);
    expect((await tools.call("responsibility_task_check", { familyId: "fam", turnSlug: "bathroom", taskTitle: "Tub", personId: "p1", done: true })).ok).toBe(true);
    expect(api).toHaveBeenCalledWith("POST", "/families/fam/turns/bathroom/tasks", { taskId: "task_tub", personId: "p1", done: true, verified: undefined });
    expect((await tools.call("responsibility_task_approve", { familyId: "fam", turnSlug: "bathroom", taskId: "task_sink", personId: "p1" })).ok).toBe(true);
    expect(api).toHaveBeenCalledWith("POST", "/families/fam/turns/bathroom/review", {
      taskId: "task_sink",
      personId: "p1",
      checkedItemIds: ["item_wipe", "item_mirror"],
      approved: true,
    });
  });

  it("lets children check work and withholds create", async () => {
    const tools = createToolRegistry({ actor, child: true, api: jest.fn(async () => ({ turn: bathroom })), fields });
    expect(tools.tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(["responsibility_get", "responsibility_task_check", "responsibility_checklist_check"]));
    expect((await tools.call("responsibility_create", { familyId: "fam", title: "Bathroom", participantPersonIds: ["p1"] })).ok).toBe(false);
  });

  it("refuses a task that has both instructions and a checklist", async () => {
    const tools = registry(jest.fn(async () => ({ turn: bathroom })));
    const result = await tools.call("responsibility_task_add", {
      familyId: "fam",
      turnSlug: "bathroom",
      title: "Tub",
      instructions: "Scrub.",
      checklist: ["Rinse"],
    });
    expect(result).toEqual({ ok: false, error: "A task uses instructions or a checklist, not both" });
  });
});
