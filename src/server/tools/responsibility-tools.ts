import { z } from "zod";
import { RESPONSIBILITY_PRIORITIES, TURN_INTERVALS } from "@/server/turns/constants";
import { ValidationError } from "@/server/tenancy/errors";
import { idParam, type ApiCall, type ToolContext, type ToolDefinition, type ToolInput, type ToolOutput } from "@/server/tools/types";

const str = (description?: string) => (description ? z.string().describe(description) : z.string());
const opt = (description?: string) => str(description).optional();
const flag = (description?: string) => (description ? z.boolean().describe(description) : z.boolean()).optional();
const date = (description = "Date") => z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe(`${description} as YYYY-MM-DD.`);
const int = (description: string) => z.number().int().describe(description);
const list = (description?: string) => (description ? z.array(z.string()).describe(description) : z.array(z.string()));

const familyId = idParam("familyId");
const turnSlug = idParam("turnSlug");
const personId = str("Person ID of the member doing the work, from people_search.");

const taskShape = z.object({
  title: str("Task title."),
  instructions: opt("How to accomplish the task. A task uses instructions or a checklist, not both."),
  checklist: list("Checklist item titles. A task uses a checklist or instructions, not both.").optional(),
});

const responsibilityShape = {
  title: str("Responsibility title."),
  interval: z.enum(TURN_INTERVALS).optional().describe("How often it repeats. Defaults to weekly."),
  whenValue: int(
    "When it is due: daily 0-2 (morning, afternoon, evening), weekly 0-6 (Sunday first), monthly 1-31, yearly 1-12.",
  )
    .nullable()
    .optional(),
  nextDate: date("Next date").nullable().optional(),
  trackIfDone: flag("Whether members mark the work done. Defaults to true."),
  requiresCheck: flag("Whether someone else must check the work."),
  rotate: flag("Whether participants take turns. Defaults to true."),
  participantPersonIds: list("Person IDs of the members responsible, in rotation order."),
  tasks: z.array(taskShape).optional().describe("Tasks for this responsibility. Each task may include instructions or a checklist."),
  deadline: opt("Goal date for a one-time responsibility, YYYY-MM-DD or ISO timestamp.").nullable(),
  timeZone: opt("IANA time zone, such as America/Denver."),
  priority: z.enum(RESPONSIBILITY_PRIORITIES).optional(),
  tags: list("Tags.").optional(),
  reminderBeforeMinutes: int("Minutes before the due time to remind.").nullable().optional(),
};

type ChecklistItem = { id: string; title: string; position?: number };
type TaskRecord = { id: string; title: string; instructions?: string; position?: number; checklist?: ChecklistItem[] };
type TurnRecord = ToolOutput & {
  kind?: string;
  slug?: string;
  tasks?: TaskRecord[];
};

const taskLocator = {
  taskId: opt("Task ID, from responsibility_get. Prefer this when you have it."),
  taskTitle: opt("Task title, used when taskId is omitted."),
};

const itemLocator = {
  itemId: opt("Checklist item ID, from responsibility_get. Prefer this when you have it."),
  itemTitle: opt("Checklist item title, used when itemId is omitted."),
};

function omit(input: ToolInput, keys: string[]) {
  return Object.fromEntries(Object.entries(input).filter(([key, value]) => !keys.includes(key) && value !== undefined));
}

function familyPath(id: unknown) {
  return `/families/${encodeURIComponent(String(id))}`;
}

function turnPath(input: ToolInput) {
  return `${familyPath(input.familyId)}/turns/${encodeURIComponent(String(input.turnSlug))}`;
}

function asTurn(result: ToolOutput): TurnRecord {
  const turn = result.turn;
  if (!turn || typeof turn !== "object" || Array.isArray(turn)) {
    throw new ValidationError("Responsibility not found");
  }
  return turn as TurnRecord;
}

function requireResponsibility(turn: TurnRecord) {
  if (turn.kind && turn.kind !== "responsibility") {
    throw new ValidationError("That item is a turn, not a responsibility");
  }
  return turn;
}

function tasksOf(turn: TurnRecord): TaskRecord[] {
  return Array.isArray(turn.tasks) ? turn.tasks : [];
}

function taskPayload(tasks: TaskRecord[]) {
  return tasks.map((task) => ({
    title: task.title,
    instructions: task.instructions ?? "",
    checklist: (task.checklist ?? []).map((item) => item.title),
  }));
}

function findTask(turn: TurnRecord, input: ToolInput): TaskRecord {
  const tasks = tasksOf(turn);
  if (typeof input.taskId === "string" && input.taskId) {
    const task = tasks.find((item) => item.id === input.taskId);
    if (!task) {
      throw new ValidationError("Task not found");
    }
    return task;
  }
  const title = typeof input.taskTitle === "string" ? input.taskTitle.trim().toLowerCase() : "";
  if (!title) {
    throw new ValidationError("Pass taskId or taskTitle");
  }
  const matches = tasks.filter((item) => item.title.trim().toLowerCase() === title);
  if (matches.length === 0) {
    throw new ValidationError("Task not found");
  }
  if (matches.length > 1) {
    throw new ValidationError("Several tasks have that title. Pass taskId.");
  }
  return matches[0];
}

function findChecklistItem(task: TaskRecord, input: ToolInput): ChecklistItem {
  const items = task.checklist ?? [];
  if (typeof input.itemId === "string" && input.itemId) {
    const item = items.find((entry) => entry.id === input.itemId);
    if (!item) {
      throw new ValidationError("Checklist item not found");
    }
    return item;
  }
  const title = typeof input.itemTitle === "string" ? input.itemTitle.trim().toLowerCase() : "";
  if (!title) {
    throw new ValidationError("Pass itemId or itemTitle");
  }
  const matches = items.filter((entry) => entry.title.trim().toLowerCase() === title);
  if (matches.length === 0) {
    throw new ValidationError("Checklist item not found");
  }
  if (matches.length > 1) {
    throw new ValidationError("Several checklist items have that title. Pass itemId.");
  }
  return matches[0];
}

function normalizeTask(task: { title: string; instructions?: string; checklist?: string[] }) {
  const checklist = (task.checklist ?? []).map((item) => item.trim()).filter(Boolean);
  const instructions = (task.instructions ?? "").trim();
  if (checklist.length > 0 && instructions) {
    throw new ValidationError("A task uses instructions or a checklist, not both");
  }
  return { title: task.title.trim(), instructions: checklist.length > 0 ? "" : instructions, checklist };
}

async function loadResponsibility(api: ApiCall, input: ToolInput) {
  return requireResponsibility(asTurn(await api("GET", turnPath(input))));
}

async function saveTasks(api: ApiCall, input: ToolInput, tasks: TaskRecord[]) {
  return api("PATCH", turnPath(input), { tasks: taskPayload(tasks) });
}

function tool(
  name: string,
  title: string,
  risk: ToolDefinition["risk"],
  routes: string[],
  description: string,
  shape: z.ZodRawShape,
  run: (input: ToolInput, context: ToolContext) => Promise<ToolOutput>,
): ToolDefinition {
  return {
    name,
    title,
    group: "turns",
    description,
    risk,
    routes,
    input: z.object(shape),
    run,
  };
}

const F = "/families/:familyId";
const T = `${F}/turns/:turnSlug`;

export const RESPONSIBILITY_TOOLS: ToolDefinition[] = [
  tool(
    "responsibilities_list",
    "List responsibilities",
    "read",
    [`GET ${F}/turns`],
    "List the family's responsibilities, including chores and other assigned work.",
    { familyId },
    async (input, { api }) => api("GET", `${familyPath(input.familyId)}/turns?kind=responsibility`),
  ),
  tool(
    "responsibility_get",
    "Get a responsibility",
    "read",
    [`GET ${T}`],
    "Return one responsibility with its tasks, instructions, checklist items, assignments, and history.",
    { familyId, turnSlug },
    async (input, { api }) => ({ responsibility: await loadResponsibility(api, input) }),
  ),
  tool(
    "responsibility_create",
    "Create a responsibility",
    "write",
    [`POST ${F}/turns`],
    "Create a responsibility. Include tasks with instructions or a checklist. Look up participant person IDs with people_search.",
    { familyId, ...responsibilityShape },
    async (input, { api }) => {
      const tasks = input.tasks;
      return api("POST", `${familyPath(input.familyId)}/turns`, {
        ...omit(input, ["familyId", "tasks"]),
        kind: "responsibility",
        tasks: Array.isArray(tasks) ? tasks.map((task) => normalizeTask(task as { title: string; instructions?: string; checklist?: string[] })) : undefined,
      });
    },
  ),
  tool(
    "responsibility_update",
    "Update a responsibility",
    "write",
    [`PATCH ${T}`, `GET ${T}`],
    "Update a responsibility. Omitted fields stay the same. Sending tasks replaces the whole task list, so include every task to keep, with its instructions or checklist.",
    { familyId, turnSlug, ...z.object(responsibilityShape).partial().shape },
    async (input, { api }) => {
      await loadResponsibility(api, input);
      const tasks = input.tasks;
      return api("PATCH", turnPath(input), {
        ...omit(input, ["familyId", "turnSlug", "tasks"]),
        ...(Array.isArray(tasks)
          ? { tasks: tasks.map((task) => normalizeTask(task as { title: string; instructions?: string; checklist?: string[] })) }
          : {}),
      });
    },
  ),
  tool(
    "responsibility_delete",
    "Delete a responsibility",
    "destroy",
    [`DELETE ${T}`],
    "Permanently delete a responsibility and its tasks.",
    { familyId, turnSlug },
    async (input, { api }) => api("DELETE", turnPath(input)),
  ),
  tool(
    "responsibility_task_add",
    "Add a responsibility task",
    "write",
    [`GET ${T}`, `PATCH ${T}`],
    "Add a task to a responsibility. Include instructions or a checklist, not both.",
    { familyId, turnSlug, title: str("Task title."), instructions: opt("How to accomplish the task."), checklist: list("Checklist item titles.").optional() },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const task = normalizeTask({
        title: String(input.title),
        instructions: typeof input.instructions === "string" ? input.instructions : "",
        checklist: Array.isArray(input.checklist) ? (input.checklist as string[]) : [],
      });
      if (!task.title) {
        throw new ValidationError("Task title is required");
      }
      return saveTasks(api, input, [...tasksOf(turn), { id: "", title: task.title, instructions: task.instructions, checklist: task.checklist.map((title) => ({ id: "", title })) }]);
    },
  ),
  tool(
    "responsibility_task_update",
    "Update a responsibility task",
    "write",
    [`GET ${T}`, `PATCH ${T}`],
    "Change a task's title, instructions, or checklist. Omitted fields stay the same. A task uses instructions or a checklist, not both.",
    {
      familyId,
      turnSlug,
      ...taskLocator,
      title: opt("New task title."),
      instructions: opt("How to accomplish the task. Setting this clears the checklist."),
      checklist: list("Replacement checklist item titles. Setting this clears instructions.").optional(),
    },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const current = findTask(turn, input);
      const nextChecklist =
        input.checklist !== undefined
          ? (input.checklist as string[])
          : input.instructions !== undefined
            ? []
            : (current.checklist ?? []).map((item) => item.title);
      const nextInstructions =
        input.instructions !== undefined
          ? String(input.instructions)
          : input.checklist !== undefined
            ? ""
            : (current.instructions ?? "");
      const next = normalizeTask({
        title: typeof input.title === "string" ? input.title : current.title,
        instructions: nextInstructions,
        checklist: nextChecklist,
      });
      return saveTasks(
        api,
        input,
        tasksOf(turn).map((task) =>
          task.id === current.id ? { ...task, title: next.title, instructions: next.instructions, checklist: next.checklist.map((title) => ({ id: "", title })) } : task,
        ),
      );
    },
  ),
  tool(
    "responsibility_task_delete",
    "Delete a responsibility task",
    "destroy",
    [`GET ${T}`, `PATCH ${T}`],
    "Remove a task from a responsibility.",
    { familyId, turnSlug, ...taskLocator },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const current = findTask(turn, input);
      return saveTasks(
        api,
        input,
        tasksOf(turn).filter((task) => task.id !== current.id),
      );
    },
  ),
  tool(
    "responsibility_instructions_set",
    "Set task instructions",
    "write",
    [`GET ${T}`, `PATCH ${T}`],
    "Set or replace the instructions for a responsibility task. This clears any checklist on that task. Pass an empty string to remove the instructions.",
    { familyId, turnSlug, ...taskLocator, instructions: str("How to accomplish the task. An empty string removes the instructions.") },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const current = findTask(turn, input);
      const instructions = String(input.instructions ?? "").trim();
      return saveTasks(
        api,
        input,
        tasksOf(turn).map((task) => (task.id === current.id ? { ...task, instructions, checklist: [] } : task)),
      );
    },
  ),
  tool(
    "responsibility_checklist_set",
    "Set a task checklist",
    "write",
    [`GET ${T}`, `PATCH ${T}`],
    "Replace a task's checklist items. This clears any instructions on that task. Pass an empty list to remove the checklist.",
    { familyId, turnSlug, ...taskLocator, checklist: list("Checklist item titles, in order.") },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const current = findTask(turn, input);
      const checklist = ((input.checklist as string[]) ?? []).map((item) => item.trim()).filter(Boolean);
      return saveTasks(
        api,
        input,
        tasksOf(turn).map((task) =>
          task.id === current.id ? { ...task, instructions: "", checklist: checklist.map((title) => ({ id: "", title })) } : task,
        ),
      );
    },
  ),
  tool(
    "responsibility_checklist_item_add",
    "Add checklist items",
    "write",
    [`GET ${T}`, `PATCH ${T}`],
    "Add one or more checklist items to a responsibility task. This clears any instructions on that task.",
    { familyId, turnSlug, ...taskLocator, items: list("Checklist item titles to add.").min(1) },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const current = findTask(turn, input);
      const added = ((input.items as string[]) ?? []).map((item) => item.trim()).filter(Boolean);
      if (added.length === 0) {
        throw new ValidationError("Add at least one checklist item");
      }
      const checklist = [...(current.checklist ?? []).map((item) => item.title), ...added];
      return saveTasks(
        api,
        input,
        tasksOf(turn).map((task) =>
          task.id === current.id ? { ...task, instructions: "", checklist: checklist.map((title) => ({ id: "", title })) } : task,
        ),
      );
    },
  ),
  tool(
    "responsibility_checklist_item_delete",
    "Delete a checklist item",
    "destroy",
    [`GET ${T}`, `PATCH ${T}`],
    "Remove one checklist item from a responsibility task.",
    { familyId, turnSlug, ...taskLocator, ...itemLocator },
    async (input, { api }) => {
      const turn = await loadResponsibility(api, input);
      const current = findTask(turn, input);
      const item = findChecklistItem(current, input);
      return saveTasks(
        api,
        input,
        tasksOf(turn).map((task) =>
          task.id === current.id ? { ...task, checklist: (task.checklist ?? []).filter((entry) => entry.id !== item.id) } : task,
        ),
      );
    },
  ),
  tool(
    "responsibility_complete",
    "Record responsibility completion",
    "write",
    [`POST ${T}/completions`],
    "Record whether a participant finished a responsibility.",
    {
      familyId,
      turnSlug,
      personId,
      done: z.boolean().describe("True when the work is done."),
      completedOn: date("Completion date").nullable().optional(),
      checkedByPersonId: opt("Person who checked the work.").nullable(),
      verified: flag("True when someone else is checking the work."),
    },
    async (input, { api }) => {
      return api("POST", `${turnPath(input)}/completions`, omit(input, ["familyId", "turnSlug"]));
    },
  ),
  tool(
    "responsibility_task_check",
    "Check a responsibility task",
    "write",
    [`POST ${T}/tasks`, `GET ${T}`],
    "Check or uncheck a responsibility task. Pass taskId or taskTitle. A checklist task can be marked done only after every item is checked.",
    {
      familyId,
      turnSlug,
      ...taskLocator,
      personId,
      done: z.boolean().describe("True to mark the task done."),
      verified: flag("True when someone else is checking the work."),
    },
    async (input, { api }) => {
      const taskId = typeof input.taskId === "string" && input.taskId ? input.taskId : findTask(await loadResponsibility(api, input), input).id;
      return api("POST", `${turnPath(input)}/tasks`, { taskId, personId: input.personId, done: input.done, verified: input.verified });
    },
  ),
  tool(
    "responsibility_checklist_check",
    "Check a checklist item",
    "write",
    [`POST ${T}/checklist`, `GET ${T}`],
    "Check or uncheck a checklist item on a responsibility task. Pass itemId, or taskId/taskTitle with itemTitle.",
    {
      familyId,
      turnSlug,
      ...taskLocator,
      ...itemLocator,
      personId,
      done: z.boolean().describe("True to mark the item done."),
    },
    async (input, { api }) => {
      let itemId = typeof input.itemId === "string" ? input.itemId : "";
      if (!itemId) {
        const turn = await loadResponsibility(api, input);
        const task = input.taskId || input.taskTitle ? findTask(turn, input) : tasksOf(turn).find((entry) => (entry.checklist ?? []).some((item) => item.title.trim().toLowerCase() === String(input.itemTitle ?? "").trim().toLowerCase()));
        if (!task) {
          throw new ValidationError("Checklist item not found");
        }
        itemId = findChecklistItem(task, input).id;
      }
      return api("POST", `${turnPath(input)}/checklist`, { itemId, personId: input.personId, done: input.done });
    },
  ),
  tool(
    "responsibility_task_approve",
    "Approve a responsibility task",
    "confirm",
    [`POST ${T}/review`, `GET ${T}`],
    "Approve a responsibility task, or send it back. Someone other than the person who did the work must do this. When approving a checklist task, every item must be checked.",
    {
      familyId,
      turnSlug,
      ...taskLocator,
      personId,
      approved: flag("True to approve. False to send the task back. Defaults to true."),
      checkedItemIds: list("Checklist item IDs that passed review. Omit to use every item on the task when approving.").optional(),
    },
    async (input, { api }) => {
      const approved = input.approved !== false;
      let taskId = typeof input.taskId === "string" ? input.taskId : "";
      let checkedItemIds = Array.isArray(input.checkedItemIds) ? (input.checkedItemIds as string[]) : undefined;
      if (!taskId || (approved && !checkedItemIds)) {
        const task = findTask(await loadResponsibility(api, input), input);
        taskId = task.id;
        if (approved && !checkedItemIds) {
          checkedItemIds = (task.checklist ?? []).map((item) => item.id);
        }
      }
      return api("POST", `${turnPath(input)}/review`, {
        taskId,
        personId: input.personId,
        checkedItemIds: checkedItemIds ?? [],
        approved,
      });
    },
  ),
  tool(
    "responsibility_next",
    "Advance a responsibility",
    "write",
    [`POST ${T}/next`],
    "Advance a rotating responsibility to the next participant.",
    { familyId, turnSlug },
    async (input, { api }) => api("POST", `${turnPath(input)}/next`),
  ),
  tool(
    "responsibility_skip",
    "Skip a responsibility participant",
    "write",
    [`POST ${T}/skip`],
    "Skip a participant on a rotating responsibility.",
    { familyId, turnSlug, personId: str("Person ID of the participant to skip.") },
    async (input, { api }) => api("POST", `${turnPath(input)}/skip`, { personId: input.personId }),
  ),
  tool(
    "responsibility_goto",
    "Give a responsibility to someone",
    "write",
    [`POST ${T}/goto`],
    "Give the current turn of a rotating responsibility to a participant.",
    { familyId, turnSlug, personId: str("Person ID of the participant who should do it now.") },
    async (input, { api }) => api("POST", `${turnPath(input)}/goto`, { personId: input.personId }),
  ),
  tool(
    "responsibility_comment",
    "Comment on a responsibility",
    "confirm",
    [`POST ${T}/comments`],
    "Comment on a responsibility.",
    { familyId, turnSlug, body: str("Comment text."), notifyEmail: flag("Email family members about the comment.") },
    async (input, { api }) => api("POST", `${turnPath(input)}/comments`, { body: input.body, notifyEmail: input.notifyEmail }),
  ),
];
