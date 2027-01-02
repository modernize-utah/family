import { householdName } from "@/lib/person-name";
import type { Actor } from "@/server/auth/actor";
import { pushConfigured } from "@/server/push/dispatch";
import { pushReadyAlert, pushReminder } from "@/server/push/events";
import {
  addTurnCommentForUser,
  claimTurnReminderPush,
  addTurnEvent,
  clearTurnReadyDismissals,
  createTurnForUser,
  currentTurnPerson,
  deleteTurnForUser,
  dismissTurnReadyAlert,
  getTurnByIdForUser,
  getTurnForUser,
  listDueReminderTurns,
  listReadyAlertsForUser,
  listReminderJobTurns,
  listTurnsForUser,
  markTurnReminderJobProgress,
  personContact,
  updateTurnForUser,
  upsertTurnCompletion,
  upsertTurnTaskCheck,
  upsertTurnTaskChecklistCheck,
} from "@/server/db/turn-records";
import { findFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import { sendAssignmentCommentEmail } from "@/server/email/assignment-comment-email";
import { sendAssignmentReadyEmail } from "@/server/email/assignment-ready-email";
import { sendAssignmentReminderEmail } from "@/server/email/assignment-reminder-email";
import { emailConfigured } from "@/server/email/send-email";
import { canManageFamilyMembers, PARENT_KINSHIPS } from "@/server/family/constants";
import { isIanaTimeZone, zonedLocalToUtc } from "@/lib/assignment-schedule";
import { followingOccurrenceDate, nextMatchingDate, responsibilityDueAt } from "@/lib/responsibility-schedule";
import {
  isDailyWhen,
  isMonthDay,
  isResponsibilityPriority,
  isTurnInterval,
  isTurnKind,
  isWeekday,
  isYearMonth,
  type ResponsibilityPriority,
  type TurnInterval,
  type TurnKind,
} from "@/server/turns/constants";
import {
  advanceQueue,
  advanceTaskQueue,
  completeQueue,
  gotoQueue,
  resetQueue,
  sameIdList,
  skipQueue,
  uniqueHolderIds,
} from "@/server/turns/rotation";
import type {
  ReadyAlert,
  Turn,
  TurnComment,
  TurnCompletionInput,
  TurnInput,
  TurnPatch,
  TurnTaskCheckInput,
  TurnTaskChecklistCheckInput,
  TurnTaskInput,
  TurnTaskReviewInput,
} from "@/server/turns/types";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type TurnService = ReturnType<typeof createTurnService>;

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

function appUrl(): string {
  return process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

function responsibilityUrl(turn: Turn): string {
  return `${appUrl()}/responsibilities/${turn.slug}`;
}

async function notifyParentsReadyForCheck(input: {
  userId: string;
  familyId: string;
  turn: Turn;
  actorPersonId: string;
  assigneePersonId: string;
  assigneeName: string;
  taskId: string | null;
  taskTitle: string | null;
  members: Array<{ personId: string; kinship: string }>;
}): Promise<void> {
  if (!input.turn.requiresCheck) {
    return;
  }
  await clearTurnReadyDismissals(input.userId, input.familyId, {
    turnId: input.turn.id,
    taskId: input.taskId,
    personId: input.assigneePersonId,
    roundNumber: input.turn.roundNumber,
  });
  const recipients = input.members.filter(
    (member) =>
      PARENT_KINSHIPS.has(member.kinship) &&
      member.personId !== input.actorPersonId &&
      member.personId !== input.assigneePersonId,
  );
  pushReadyAlert({
    turn: input.turn,
    recipientIds: recipients.map((recipient) => recipient.personId),
    assigneePersonId: input.assigneePersonId,
    assigneeName: input.assigneeName,
    taskId: input.taskId,
    taskTitle: input.taskTitle,
  });
  if (!emailConfigured() || recipients.length === 0) {
    return;
  }
  for (const recipient of recipients) {
    const contact = await personContact(input.userId, recipient.personId);
    if (!contact?.email) {
      continue;
    }
    try {
      await sendAssignmentReadyEmail({
        to: contact.email,
        recipientName: contact.name,
        assigneeName: input.assigneeName,
        assignmentTitle: input.turn.title,
        taskTitle: input.taskTitle,
        assignmentUrl: responsibilityUrl(input.turn),
      });
    } catch {
      // Ready for Check is stored even if a parent email cannot be sent.
    }
  }
}

async function resolveFamily(userId: string, familyIdOrSlug: string) {
  const family = await findFamilyForUser(userId, familyIdOrSlug);
  if (!family) {
    throw new NotFoundError("Family not found");
  }
  return family;
}

async function requireMemberPerson(userId: string, familyId: string) {
  const person = await currentTurnPerson(userId);
  if (!person) {
    throw new ForbiddenError("A family member is required");
  }
  const membership = await getMembershipForUser(userId, familyId);
  if (!membership || membership.personId !== person.id) {
    throw new NotFoundError("Family not found");
  }
  const members = await listFamilyMembers(userId, familyId);
  return { person, membership, members };
}

async function requireEditor(userId: string, familyId: string) {
  const result = await requireMemberPerson(userId, familyId);
  if (!canManageFamilyMembers(result.membership)) {
    throw new ForbiddenError("Only a family editor can change turns");
  }
  return result;
}

function canEditItem(turn: Turn, personId: string, membership: { kinship: string; accessRole: string; person?: { username?: string | null } | null }) {
  if (turn.kind === "responsibility") {
    return canManageFamilyMembers(membership) || turn.createdByPersonId === personId;
  }
  return canManageFamilyMembers(membership);
}

function normalizeTitle(value: string | undefined): string {
  const title = (value ?? "").trim();
  if (!title || title.length > 160) {
    throw new ValidationError("Title is required and must be 160 characters or fewer");
  }
  return title;
}

function normalizeDescription(value: string | undefined): string {
  const description = (value ?? "").trim();
  if (description.length > 4000) {
    throw new ValidationError("Description must be 4000 characters or fewer");
  }
  return description;
}

function normalizeInterval(value: string | undefined, kind?: TurnKind): TurnInterval {
  const interval = (value ?? (kind === "responsibility" ? "weekly" : "weekly")).trim() || "weekly";
  if (!isTurnInterval(interval)) {
    throw new ValidationError("Interval must be one time, daily, weekly, monthly, yearly, or other");
  }
  if (kind === "responsibility" && interval === "other") {
    throw new ValidationError("Responsibilities use one time, daily, weekly, monthly, or yearly");
  }
  if (kind === "turn" && interval === "once") {
    throw new ValidationError("Turns need a repeating interval");
  }
  return interval;
}

function normalizeIntervalLabel(interval: TurnInterval, value: string | undefined): string {
  const label = (value ?? "").trim();
  if (interval === "other" && !label) {
    throw new ValidationError("Other intervals need a short label");
  }
  if (label.length > 80) {
    throw new ValidationError("Interval label must be 80 characters or fewer");
  }
  return interval === "other" ? label : "";
}

function normalizeWeekday(value: number | null | undefined): number | null {
  if (value == null) {
    return null;
  }
  if (!isWeekday(value)) {
    throw new ValidationError("Weekday must be Sunday through Saturday");
  }
  return value;
}

function defaultWhen(interval: TurnInterval, timeZone: string): number | null {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  if (interval === "daily") {
    return 0;
  }
  if (interval === "weekly") {
    const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(read("weekday"));
    return weekday >= 0 ? weekday : 0;
  }
  if (interval === "monthly") {
    return Number(read("day")) || 1;
  }
  if (interval === "yearly") {
    return Number(read("month")) || 1;
  }
  return null;
}

function normalizeWhen(interval: TurnInterval, value: number | null | undefined, timeZone = "UTC"): number | null {
  if (interval === "once" || interval === "other") {
    return null;
  }
  if (value == null) {
    return defaultWhen(interval, timeZone);
  }
  if (interval === "daily" && !isDailyWhen(value)) {
    throw new ValidationError("Daily responsibilities happen in the morning, afternoon, or evening");
  }
  if (interval === "weekly" && !isWeekday(value)) {
    throw new ValidationError("Weekly responsibilities need a day of the week");
  }
  if (interval === "monthly" && !isMonthDay(value)) {
    throw new ValidationError("Monthly responsibilities need a day of the month from 1 to 31");
  }
  if (interval === "yearly" && !isYearMonth(value)) {
    throw new ValidationError("Yearly responsibilities need a month of the year");
  }
  return value;
}

function parseDateOnly(value: string | null | undefined): Date | null {
  if (value == null || value === "") {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError("Date must be YYYY-MM-DD");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError("Date must be YYYY-MM-DD");
  }
  return date;
}

function parseDeadline(value: string | null | undefined, timeZone = "UTC"): Date | null {
  if (value == null || value === "") {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return zonedLocalToUtc(year, month, day, 9, 0, timeZone);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError("Goal must be a valid date");
  }
  return date;
}

function normalizeTimeZone(value: string | undefined): string {
  const timeZone = (value ?? "UTC").trim() || "UTC";
  if (!isIanaTimeZone(timeZone)) {
    throw new ValidationError("Time zone must be a valid IANA name");
  }
  return timeZone;
}

function normalizePriority(value: string | undefined): ResponsibilityPriority {
  const priority = (value ?? "Normal").trim() || "Normal";
  if (!isResponsibilityPriority(priority)) {
    throw new ValidationError("Priority must be Urgent, High, Normal, Can Wait, or Low");
  }
  return priority;
}

function normalizeTags(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => tag.trim()).filter(Boolean))].slice(0, 20);
}

function normalizeReminder(value: number | null | undefined): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isInteger(value) || value < 1 || value > 60 * 24 * 30) {
    throw new ValidationError("Reminder must be between 1 minute and 30 days before the goal");
  }
  return value;
}

function normalizeParticipants(personIds: string[] | undefined, memberIds: Set<string>): string[] {
  const unique = [...new Set((personIds ?? []).map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) {
    throw new ValidationError("Choose at least one family member");
  }
  if (unique.some((id) => !memberIds.has(id))) {
    throw new ValidationError("Every participant must be a member of this family");
  }
  return unique;
}

function normalizeSlots(slotNames: string[] | undefined): string[] {
  const names = (slotNames ?? []).map((name) => name.trim()).filter(Boolean);
  if (names.length > 40) {
    throw new ValidationError("A turn can have at most 40 slots");
  }
  if (names.some((name) => name.length > 80)) {
    throw new ValidationError("Slot names must be 80 characters or fewer");
  }
  return names;
}

function normalizeTasks(tasks: TurnTaskInput[] | undefined, taskTitles?: string[]): TurnTaskInput[] {
  const source =
    tasks ??
    (taskTitles ?? []).map((title) => ({
      title,
      instructions: "",
      checklist: [],
    }));
  const normalized = source
    .map((task) => {
      const checklist = (task.checklist ?? []).map((item) => item.trim()).filter(Boolean);
      const instructions = (task.instructions ?? "").trim();
      return {
        title: task.title.trim(),
        instructions: checklist.length > 0 ? "" : instructions,
        checklist,
      };
    })
    .filter((task) => task.title);
  if (normalized.length > 40) {
    throw new ValidationError("A responsibility can have at most 40 tasks");
  }
  if (normalized.some((task) => task.title.length > 160)) {
    throw new ValidationError("Task titles must be 160 characters or fewer");
  }
  if (normalized.some((task) => task.instructions.length > 4000)) {
    throw new ValidationError("Task instructions must be 4000 characters or fewer");
  }
  if (normalized.some((task) => task.checklist.length > 40)) {
    throw new ValidationError("A task checklist can have at most 40 items");
  }
  if (normalized.some((task) => task.checklist.some((item) => item.length > 160))) {
    throw new ValidationError("Checklist items must be 160 characters or fewer");
  }
  return normalized;
}

function tasksFromTurn(turn: Turn): TurnTaskInput[] {
  return turn.tasks.map((task) => ({
    title: task.title,
    instructions: task.instructions,
    checklist: task.checklist.map((item) => item.title),
  }));
}

function sameTasks(left: TurnTaskInput[], right: TurnTaskInput[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function checklistComplete(turn: Turn, taskId: string, personId: string): boolean {
  const task = turn.tasks.find((item) => item.id === taskId);
  if (!task || task.checklist.length === 0) {
    return true;
  }
  return task.checklist.every((item) =>
    turn.checklistChecks.some(
      (check) =>
        check.itemId === item.id && check.roundNumber === turn.roundNumber && check.personId === personId && check.done,
    ),
  );
}

async function markChecklistItemsDone(
  userId: string,
  familyId: string,
  turn: Turn,
  task: Turn["tasks"][number],
  personId: string,
  checkedByPersonId: string,
  itemIds?: Iterable<string>,
): Promise<void> {
  const allowed = itemIds ? new Set(itemIds) : null;
  for (const item of task.checklist) {
    if (allowed && !allowed.has(item.id)) {
      continue;
    }
    await upsertTurnTaskChecklistCheck(userId, familyId, {
      turnId: turn.id,
      taskId: task.id,
      itemId: item.id,
      roundNumber: turn.roundNumber,
      personId,
      done: true,
      checkedByPersonId,
    });
  }
}

function parseDateOnlyValue(value: string | null): Date | null {
  return parseDateOnly(value);
}

function normalizeKind(value: string | undefined, slotNames: string[], taskTitles: string[]): TurnKind {
  if (value == null || value === "") {
    return slotNames.length > 0 || taskTitles.length > 0 ? "responsibility" : "turn";
  }
  if (!isTurnKind(value)) {
    throw new ValidationError("Kind must be turn or responsibility");
  }
  return value;
}

function normalizeRotate(kind: TurnKind, value: boolean | undefined): boolean {
  if (kind === "turn") {
    return true;
  }
  return value !== false;
}

function requireRotation(turn: Turn): void {
  if (!turn.rotate) {
    throw new ValidationError("This item does not rotate");
  }
}

async function loadTurn(userId: string, familyId: string, slugOrId: string): Promise<Turn> {
  const turn = await getTurnForUser(userId, familyId, slugOrId);
  if (!turn) {
    throw new NotFoundError("Turn not found");
  }
  return turn;
}

function currentHolderIdsFor(turn: Turn): string[] {
  return [...new Set(turn.currentAssignments.map((assignment) => assignment.personId))];
}

function assignedToTask(turn: Turn, personId: string, taskId: string): boolean {
  const taskAssignments = turn.currentAssignments.filter((assignment) => assignment.taskId);
  if (taskAssignments.length > 0) {
    return taskAssignments.some((assignment) => assignment.personId === personId && assignment.taskId === taskId);
  }
  return currentHolderIdsFor(turn).includes(personId);
}

function responsibilitySlotCount(turn: Turn): number {
  return turn.kind === "responsibility" ? turn.tasks.length : turn.slots.length;
}

async function maybeEmailReminder(
  turn: Turn,
  contacts: Array<{ name: string; email: string | null }>,
): Promise<void> {
  if (!turn.reminderActive) {
    return;
  }
  const recipients = contacts.filter((contact) => contact.email);
  if (turn.reminderEmailedAt || !emailConfigured() || recipients.length === 0) {
    if (!turn.reminderFiredAt) {
      await markTurnReminderJobProgress(turn.id, { reminderFiredAt: new Date() });
    }
    return;
  }
  let emailed = false;
  for (const contact of recipients) {
    try {
      await sendAssignmentReminderEmail({
        to: contact.email as string,
        assigneeName: contact.name,
        assignmentTitle: turn.title,
        deadlineLabel: turn.deadline
          ? turn.interval === "once"
            ? new Date(turn.deadline).toLocaleDateString()
            : new Date(turn.deadline).toLocaleString()
          : turn.nextDate || "",
        assignmentUrl: responsibilityUrl(turn),
      });
      emailed = true;
    } catch {
      // Keep going so one failed recipient does not block the rest.
    }
  }
  await markTurnReminderJobProgress(turn.id, {
    reminderFiredAt: new Date(),
    ...(emailed ? { reminderEmailedAt: new Date() } : {}),
  });
}

async function maybePushReminder(turn: Turn, recipientIds: string[]): Promise<void> {
  if (!turn.reminderActive || turn.reminderPushedAt || recipientIds.length === 0 || !pushConfigured()) {
    return;
  }
  try {
    if (await claimTurnReminderPush(turn.id)) {
      pushReminder(turn, recipientIds);
    }
  } catch (error) {
    console.error("Reminder push failed", error instanceof Error ? error.name : "unknown error");
  }
}

async function fireDueReminders(actor?: Actor): Promise<number> {
  if (actor?.userId) {
    const due = await listDueReminderTurns(actor.userId);
    for (const turn of due) {
      await maybePushReminder(turn, currentHolderIdsFor(turn));
      const contacts = [];
      for (const personId of currentHolderIdsFor(turn)) {
        const contact = await personContact(actor.userId, personId);
        if (contact) {
          contacts.push(contact);
        }
      }
      await maybeEmailReminder(turn, contacts);
    }
    return due.length;
  }
  const due = await listReminderJobTurns({ includeUnpushed: pushConfigured() });
  for (const turn of due) {
    await maybePushReminder(
      turn,
      turn.assignees.map((assignee) => assignee.personId),
    );
    await maybeEmailReminder(
      turn,
      turn.assignees.map((assignee) => ({ name: assignee.name, email: assignee.email })),
    );
  }
  return due.length;
}

export function createTurnService() {
  return {
    async list(actor: Actor, familyIdOrSlug: string, kind?: string): Promise<Turn[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMemberPerson(userId, family.id);
      if (kind != null && kind !== "" && !isTurnKind(kind)) {
        throw new ValidationError("Kind must be turn or responsibility");
      }
      if (kind === "responsibility") {
        await fireDueReminders(actor);
      }
      return listTurnsForUser(userId, family.id, kind && isTurnKind(kind) ? kind : undefined);
    },

    async get(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMemberPerson(userId, family.id);
      await fireDueReminders(actor);
      return loadTurn(userId, family.id, slugOrId);
    },

    async getById(actor: Actor, slugOrId: string): Promise<Turn> {
      const userId = requireUser(actor);
      await fireDueReminders(actor);
      const turn = await getTurnByIdForUser(userId, slugOrId);
      if (!turn) {
        throw new NotFoundError("Responsibility not found");
      }
      await requireMemberPerson(userId, turn.familyId);
      return turn;
    },

    async create(actor: Actor, familyIdOrSlug: string, input: TurnInput): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const member = await requireMemberPerson(userId, family.id);
      const memberIds = new Set(member.members.map((item) => item.personId));
      const tasks = normalizeTasks(input.tasks, input.taskTitles ?? input.slotNames);
      const slotNames = input.kind === "responsibility" ? [] : normalizeSlots(input.slotNames);
      const kind = normalizeKind(
        input.kind,
        slotNames,
        tasks.map((task) => task.title),
      );
      const interval = normalizeInterval(input.interval, kind);
      if (kind === "turn") {
        await requireEditor(userId, family.id);
      }
      if (kind === "turn" && (slotNames.length > 0 || tasks.length > 0)) {
        throw new ValidationError("Turns do not use slots");
      }
      const timeZone = normalizeTimeZone(input.timeZone);
      const whenValue =
        kind === "responsibility"
          ? normalizeWhen(interval, input.whenValue ?? input.weekday, timeZone)
          : normalizeWeekday(input.weekday);
      const nextDate =
        kind === "responsibility"
          ? interval === "once"
            ? null
            : parseDateOnly(input.nextDate) ??
              parseDateOnlyValue(nextMatchingDate({ interval, whenValue, timeZone }))
          : parseDateOnly(input.nextDate);
      const deadline = kind === "responsibility" && interval === "once" ? parseDeadline(input.deadline, timeZone) : null;
      const reminderBeforeMinutes = kind === "responsibility" ? normalizeReminder(input.reminderBeforeMinutes) : null;
      const dueAt = responsibilityDueAt({
        interval,
        whenValue,
        nextDate: nextDate ? nextDate.toISOString().slice(0, 10) : null,
        deadline,
        timeZone,
      });
      if (reminderBeforeMinutes != null && !dueAt) {
        throw new ValidationError("A reminder needs a goal or a scheduled When");
      }
      const trackIfDone =
        kind === "responsibility" ? input.trackIfDone !== false && input.trackCompletion !== false : Boolean(input.trackCompletion);
      const requiresCheck = kind === "responsibility" ? Boolean(input.requiresCheck) : Boolean(input.trackCompletion);
      const rotate = normalizeRotate(kind, input.rotate);
      return createTurnForUser(userId, family.id, {
        title: normalizeTitle(input.title),
        description: normalizeDescription(input.description),
        interval,
        intervalLabel: normalizeIntervalLabel(interval, input.intervalLabel),
        weekday: interval === "weekly" ? whenValue : normalizeWeekday(input.weekday),
        whenValue,
        nextDate,
        trackCompletion: trackIfDone || requiresCheck,
        trackIfDone,
        requiresCheck,
        kind,
        rotate,
        deadline,
        timeZone,
        priority: kind === "responsibility" ? normalizePriority(input.priority) : "Normal",
        tags: kind === "responsibility" ? normalizeTags(input.tags) : [],
        reminderBeforeMinutes,
        createdByPersonId: member.person.id,
        participantPersonIds: normalizeParticipants(input.participantPersonIds, memberIds),
        slotNames: kind === "responsibility" ? [] : slotNames,
        tasks: kind === "responsibility" ? tasks : [],
      });
    },

    async update(actor: Actor, familyIdOrSlug: string, slugOrId: string, input: TurnPatch): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const member = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (!canEditItem(turn, member.person.id, member.membership)) {
        throw new ForbiddenError(
          turn.kind === "responsibility"
            ? "Only the creator or a family editor can change this responsibility"
            : "Only a family editor can change turns",
        );
      }
      const interval = input.interval !== undefined ? normalizeInterval(input.interval, turn.kind) : turn.interval;
      const memberIds = new Set(member.members.map((item) => item.personId));
      const nextParticipants =
        input.participantPersonIds !== undefined
          ? normalizeParticipants(input.participantPersonIds, memberIds)
          : turn.participants.map((participant) => participant.personId);
      const nextSlots = input.slotNames !== undefined && turn.kind === "turn" ? normalizeSlots(input.slotNames) : turn.slots.map((slot) => slot.name);
      const nextTasks =
        turn.kind === "responsibility"
          ? input.tasks !== undefined
            ? normalizeTasks(input.tasks)
            : input.taskTitles !== undefined
              ? normalizeTasks(undefined, input.taskTitles)
              : input.slotNames !== undefined
                ? normalizeTasks(undefined, input.slotNames)
                : tasksFromTurn(turn)
          : [];
      if (turn.kind === "turn" && nextSlots.length > 0) {
        throw new ValidationError("Turns do not use slots");
      }
      const nextRotate = input.rotate !== undefined ? normalizeRotate(turn.kind, input.rotate) : turn.rotate;
      const participantsChanged = !sameIdList(
        nextParticipants,
        turn.participants.map((participant) => participant.personId),
      );
      const slotsChanged = !sameIdList(
        nextSlots,
        turn.slots.map((slot) => slot.name),
      );
      const tasksChanged = !sameTasks(nextTasks, tasksFromTurn(turn));
      const resetRound = participantsChanged || slotsChanged || tasksChanged;
      const timeZone = input.timeZone !== undefined ? normalizeTimeZone(input.timeZone) : turn.timeZone;
      const whenValue =
        turn.kind === "responsibility"
          ? input.whenValue !== undefined || input.weekday !== undefined || input.interval !== undefined
            ? normalizeWhen(interval, input.whenValue ?? input.weekday ?? turn.whenValue, timeZone)
            : turn.whenValue
          : input.weekday !== undefined
            ? normalizeWeekday(input.weekday)
            : turn.weekday;
      const nextDate =
        turn.kind === "responsibility"
          ? interval === "once"
            ? null
            : input.nextDate !== undefined
              ? parseDateOnly(input.nextDate)
              : parseDateOnly(turn.nextDate) ??
                parseDateOnlyValue(nextMatchingDate({ interval, whenValue, timeZone }))
          : input.nextDate !== undefined
            ? parseDateOnly(input.nextDate)
            : parseDateOnly(turn.nextDate);
      const deadline =
        turn.kind === "responsibility" && interval === "once"
          ? input.deadline !== undefined
            ? parseDeadline(input.deadline, timeZone)
            : parseDeadline(turn.deadline, timeZone)
          : null;
      const reminderBeforeMinutes =
        input.reminderBeforeMinutes !== undefined
          ? normalizeReminder(input.reminderBeforeMinutes)
          : turn.reminderBeforeMinutes;
      const dueAt = responsibilityDueAt({
        interval,
        whenValue,
        nextDate: nextDate ? nextDate.toISOString().slice(0, 10) : turn.nextDate,
        deadline,
        timeZone,
      });
      if (reminderBeforeMinutes != null && !dueAt) {
        throw new ValidationError("A reminder needs a goal or a scheduled When");
      }
      const trackIfDone =
        input.trackIfDone !== undefined
          ? Boolean(input.trackIfDone)
          : input.trackCompletion !== undefined
            ? Boolean(input.trackCompletion)
            : turn.trackIfDone;
      const requiresCheck = input.requiresCheck !== undefined ? Boolean(input.requiresCheck) : turn.requiresCheck;
      const updated = await updateTurnForUser(
        userId,
        family.id,
        turn.id,
        {
          title: input.title !== undefined ? normalizeTitle(input.title) : turn.title,
          description: input.description !== undefined ? normalizeDescription(input.description) : turn.description,
          interval,
          intervalLabel:
            input.interval !== undefined || input.intervalLabel !== undefined
              ? normalizeIntervalLabel(interval, input.intervalLabel ?? turn.intervalLabel)
              : turn.intervalLabel,
          weekday: interval === "weekly" ? whenValue : turn.kind === "turn" ? whenValue : null,
          whenValue,
          nextDate,
          trackCompletion: trackIfDone || requiresCheck,
          trackIfDone,
          requiresCheck,
          rotate: nextRotate,
          deadline: turn.kind === "responsibility" ? deadline : null,
          timeZone,
          priority: input.priority !== undefined ? normalizePriority(input.priority) : turn.priority,
          tags: input.tags !== undefined ? normalizeTags(input.tags) : turn.tags,
          reminderBeforeMinutes: turn.kind === "responsibility" ? reminderBeforeMinutes : null,
          reminderFiredAt: null,
          reminderDismissedAt: null,
          reminderEmailedAt: null,
          reminderPushedAt: null,
          queuePersonIds: resetRound ? resetQueue(nextParticipants) : turn.queuePersonIds,
          roundNumber: resetRound ? turn.roundNumber + 1 : turn.roundNumber,
        },
        {
          participantPersonIds: participantsChanged ? nextParticipants : undefined,
          slotNames: slotsChanged ? nextSlots : undefined,
          tasks: tasksChanged ? nextTasks : undefined,
        },
      );
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      if (resetRound) {
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "reset",
          actorPersonId: member.person.id,
          roundNumber: updated.roundNumber,
          detail: "Participants or tasks changed",
        });
        return loadTurn(userId, family.id, updated.id);
      }
      return updated;
    },

    async remove(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const member = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (!canEditItem(turn, member.person.id, member.membership)) {
        throw new ForbiddenError(
          turn.kind === "responsibility"
            ? "Only the creator or a family editor can change this responsibility"
            : "Only a family editor can change turns",
        );
      }
      const deleted = await deleteTurnForUser(userId, family.id, turn.id);
      if (!deleted) {
        throw new NotFoundError("Turn not found");
      }
    },

    async next(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      const nextDate =
        turn.kind === "responsibility"
          ? parseDateOnly(
              followingOccurrenceDate({
                interval: turn.interval,
                whenValue: turn.whenValue,
                nextDate: turn.nextDate,
                timeZone: turn.timeZone,
              }),
            )
          : parseDateOnly(turn.nextDate);
      if (!turn.rotate) {
        const updated = await updateTurnForUser(userId, family.id, turn.id, {
          roundNumber: turn.roundNumber + 1,
          nextDate,
          reminderFiredAt: null,
          reminderDismissedAt: null,
          reminderEmailedAt: null,
          reminderPushedAt: null,
        });
        if (!updated) {
          throw new NotFoundError("Turn not found");
        }
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "next",
          actorPersonId: person.id,
          roundNumber: turn.roundNumber,
          detail: "Interval complete",
        });
        return loadTurn(userId, family.id, turn.id);
      }
      const participantIds = turn.participants.map((participant) => participant.personId);
      const taskRotation = turn.kind === "responsibility" && turn.tasks.length > 0;
      const advanced = taskRotation
        ? advanceTaskQueue(turn.queuePersonIds, participantIds, turn.tasks.length)
        : advanceQueue(turn.queuePersonIds, participantIds, turn.slots.length);
      const updated = await updateTurnForUser(userId, family.id, turn.id, {
        queuePersonIds: advanced.queuePersonIds,
        roundNumber:
          taskRotation && turn.tasks.length > 1
            ? turn.roundNumber + 1
            : advanced.roundReset
              ? turn.roundNumber + 1
              : turn.roundNumber,
        nextDate,
        reminderFiredAt: null,
        reminderDismissedAt: null,
        reminderEmailedAt: null,
        reminderPushedAt: null,
      });
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "next",
        actorPersonId: person.id,
        roundNumber: turn.roundNumber,
        detail: turn.currentAssignments.map((assignment) => assignment.personName).join(", "),
      });
      if (advanced.roundReset) {
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "reset",
          actorPersonId: person.id,
          roundNumber: updated.roundNumber,
          detail: "Round complete",
        });
      }
      return loadTurn(userId, family.id, turn.id);
    },

    async skip(actor: Actor, familyIdOrSlug: string, slugOrId: string, personId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      requireRotation(turn);
      if (turn.slots.length > 0) {
        throw new ValidationError("Skip is only available when a turn has no slots");
      }
      const slotCount = responsibilitySlotCount(turn);
      const queuePersonIdsForSkip =
        turn.kind === "responsibility" && turn.tasks.length > 0
          ? completeQueue(
              turn.queuePersonIds,
              turn.participants.map((participant) => participant.personId),
            )
          : turn.queuePersonIds;
      const holders = uniqueHolderIds(queuePersonIdsForSkip, slotCount);
      if (!holders.includes(personId)) {
        throw new ValidationError("Skip applies to a current holder");
      }
      const queuePersonIds = skipQueue(queuePersonIdsForSkip, personId, slotCount);
      const updated = await updateTurnForUser(userId, family.id, turn.id, { queuePersonIds });
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "skip",
        actorPersonId: person.id,
        personId,
        roundNumber: turn.roundNumber,
      });
      return loadTurn(userId, family.id, turn.id);
    },

    async goto(actor: Actor, familyIdOrSlug: string, slugOrId: string, personId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      requireRotation(turn);
      if (turn.kind === "responsibility") {
        throw new ValidationError("Go To is not allowed on this type");
      }
      if (turn.slots.length > 0) {
        throw new ValidationError("Go To is only available when a turn has no slots");
      }
      const participantIds = turn.participants.map((participant) => participant.personId);
      if (!participantIds.includes(personId)) {
        throw new ValidationError("Go To applies to a participant");
      }
      const queuePersonIds = gotoQueue(participantIds, personId);
      const updated = await updateTurnForUser(userId, family.id, turn.id, { queuePersonIds });
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "goto",
        actorPersonId: person.id,
        personId,
        roundNumber: turn.roundNumber,
      });
      return loadTurn(userId, family.id, turn.id);
    },

    async complete(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: TurnCompletionInput,
    ): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, members, membership } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (!turn.trackCompletion && !turn.trackIfDone && !turn.requiresCheck) {
        throw new ValidationError("This turn does not track completion");
      }
      const assignment = turn.currentAssignments.find((item) =>
        turn.slots.length === 0 ? item.personId === input.personId : item.slotId === (input.slotId ?? null),
      );
      if (!assignment || assignment.personId !== input.personId) {
        throw new ValidationError("Completion must match a current holder");
      }
      if (!turn.rotate && turn.slots.length === 0) {
        const participantIds = new Set(turn.participants.map((participant) => participant.personId));
        if (!participantIds.has(input.personId)) {
          throw new ValidationError("Completion must match a participant");
        }
      }
      const slotted = turn.slots.length > 0;
      const responsibility = turn.kind === "responsibility";
      if (responsibility && turn.requiresCheck && person.id === assignment.personId && input.verified !== false) {
        throw new ForbiddenError("Someone else must check this responsibility");
      }
      if (
        responsibility &&
        turn.trackIfDone &&
        !turn.requiresCheck &&
        person.id !== assignment.personId &&
        !canManageFamilyMembers(membership)
      ) {
        throw new ForbiddenError("Only the person responsible can mark this done");
      }
      if (slotted && person.id === assignment.personId) {
        throw new ForbiddenError("Someone else must check this responsibility");
      }
      const memberIds = new Set(members.map((member) => member.personId));
      const checkedByPersonId = responsibility || slotted ? person.id : input.checkedByPersonId?.trim() || null;
      if (checkedByPersonId && !memberIds.has(checkedByPersonId)) {
        throw new ValidationError("The checker must be a member of this family");
      }
      const done = Boolean(input.done);
      const now = new Date();
      const checkedAt = (responsibility || slotted) && done ? now : null;
      await upsertTurnCompletion(userId, family.id, {
        turnId: turn.id,
        slotId: slotted ? (input.slotId ?? null) : null,
        roundNumber: turn.roundNumber,
        personId: input.personId,
        done,
        completedOn:
          responsibility || slotted
            ? checkedAt
              ? new Date(`${checkedAt.toISOString().slice(0, 10)}T00:00:00.000Z`)
              : null
            : parseDateOnly(input.completedOn),
        checkedAt,
        checkedByPersonId: done ? checkedByPersonId : null,
        recordedByPersonId: person.id,
      });
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "completion",
        actorPersonId: person.id,
        personId: input.personId,
        roundNumber: turn.roundNumber,
        detail: input.done ? "Done" : "Not done",
      });
      const existing = turn.completions.find(
        (item) =>
          item.roundNumber === turn.roundNumber &&
          item.personId === input.personId &&
          item.slotId === (slotted ? (input.slotId ?? null) : null),
      );
      const wasReady = Boolean(existing?.done && existing.checkedByPersonId === existing.personId);
      if (responsibility && turn.requiresCheck && done && input.verified !== true && !wasReady) {
        await notifyParentsReadyForCheck({
          userId,
          familyId: family.id,
          turn,
          actorPersonId: person.id,
          assigneePersonId: input.personId,
          assigneeName: assignment.personName,
          taskId: null,
          taskTitle: null,
          members,
        });
      }
      return loadTurn(userId, family.id, turn.id);
    },

    async checkTask(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: TurnTaskCheckInput,
    ): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, membership, members } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (turn.kind !== "responsibility") {
        throw new ValidationError("Tasks belong to responsibilities");
      }
      const task = turn.tasks.find((item) => item.id === input.taskId);
      if (!task) {
        throw new ValidationError("Task not found");
      }
      if (!assignedToTask(turn, input.personId, task.id)) {
        throw new ValidationError("Only the person accomplishing this responsibility can check its tasks");
      }
      const editor = canManageFamilyMembers(membership);
      const verifying = Boolean(input.verified);
      const helping = person.id !== input.personId && editor;
      if (verifying) {
        if (!turn.requiresCheck) {
          throw new ValidationError("This responsibility does not require a check");
        }
        if (person.id === input.personId) {
          throw new ForbiddenError("Someone else must check this task");
        }
      } else {
        if (!turn.trackIfDone && turn.requiresCheck) {
          throw new ValidationError("This task is completed when someone else checks it");
        }
        if (person.id !== input.personId && !editor) {
          throw new ForbiddenError("Only the person accomplishing this responsibility can check its tasks");
        }
      }
      const completing = Boolean(input.done) || verifying;
      if (completing && !helping && !verifying && !checklistComplete(turn, task.id, input.personId)) {
        throw new ValidationError("Check off every checklist item before this task can be done");
      }
      if (completing && (helping || verifying) && task.checklist.length > 0) {
        await markChecklistItemsDone(userId, family.id, turn, task, input.personId, person.id);
      }
      await upsertTurnTaskCheck(userId, family.id, {
        turnId: turn.id,
        taskId: task.id,
        roundNumber: turn.roundNumber,
        personId: input.personId,
        done: verifying ? (input.done ? true : undefined) : Boolean(input.done),
        verified: verifying ? Boolean(input.done) : undefined,
        checkedByPersonId: person.id,
      });
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "completion",
        actorPersonId: person.id,
        personId: input.personId,
        roundNumber: turn.roundNumber,
        detail: verifying
          ? input.done
            ? `Checked ${task.title}`
            : `Unchecked ${task.title}`
          : input.done
            ? `Done ${task.title}`
            : `Not done ${task.title}`,
      });
      const existing = turn.taskChecks.find(
        (item) => item.taskId === task.id && item.roundNumber === turn.roundNumber && item.personId === input.personId,
      );
      const wasReady = Boolean(existing?.done && !existing.verified);
      if (!verifying && input.done && turn.requiresCheck && !wasReady) {
        const assignment = turn.currentAssignments.find((item) => item.personId === input.personId && item.taskId === task.id);
        await notifyParentsReadyForCheck({
          userId,
          familyId: family.id,
          turn,
          actorPersonId: person.id,
          assigneePersonId: input.personId,
          assigneeName: assignment?.personName ?? householdName(person),
          taskId: task.id,
          taskTitle: task.title,
          members,
        });
      }
      return loadTurn(userId, family.id, turn.id);
    },

    async checkChecklistItem(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: TurnTaskChecklistCheckInput,
    ): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, membership } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (turn.kind !== "responsibility") {
        throw new ValidationError("Tasks belong to responsibilities");
      }
      const task = turn.tasks.find((item) => item.checklist.some((checklistItem) => checklistItem.id === input.itemId));
      const checklistItem = task?.checklist.find((item) => item.id === input.itemId);
      if (!task || !checklistItem) {
        throw new ValidationError("Checklist item not found");
      }
      if (!assignedToTask(turn, input.personId, task.id)) {
        throw new ValidationError("Only the person accomplishing this responsibility can check its tasks");
      }
      const editor = canManageFamilyMembers(membership);
      if (person.id !== input.personId && !editor) {
        throw new ForbiddenError("Only the person accomplishing this responsibility can check its tasks");
      }
      await upsertTurnTaskChecklistCheck(userId, family.id, {
        turnId: turn.id,
        taskId: task.id,
        itemId: checklistItem.id,
        roundNumber: turn.roundNumber,
        personId: input.personId,
        done: Boolean(input.done),
        checkedByPersonId: person.id,
      });
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "completion",
        actorPersonId: person.id,
        personId: input.personId,
        roundNumber: turn.roundNumber,
        detail: input.done ? `Checked ${checklistItem.title}` : `Unchecked ${checklistItem.title}`,
      });
      return loadTurn(userId, family.id, turn.id);
    },

    async reviewTask(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: TurnTaskReviewInput,
    ): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (turn.kind !== "responsibility") {
        throw new ValidationError("Tasks belong to responsibilities");
      }
      if (!turn.requiresCheck) {
        throw new ValidationError("This responsibility does not require a check");
      }
      const task = turn.tasks.find((item) => item.id === input.taskId);
      if (!task) {
        throw new ValidationError("Task not found");
      }
      if (!assignedToTask(turn, input.personId, task.id)) {
        throw new ValidationError("Only the person accomplishing this responsibility can check its tasks");
      }
      if (person.id === input.personId) {
        throw new ForbiddenError("Someone else must check this task");
      }
      const checkedItemIds = new Set(input.checkedItemIds);
      if (input.approved) {
        if (task.checklist.some((item) => !checkedItemIds.has(item.id))) {
          throw new ValidationError("Check off every checklist item before approving");
        }
        if (task.checklist.length > 0) {
          await markChecklistItemsDone(userId, family.id, turn, task, input.personId, person.id, checkedItemIds);
        }
        await upsertTurnTaskCheck(userId, family.id, {
          turnId: turn.id,
          taskId: task.id,
          roundNumber: turn.roundNumber,
          personId: input.personId,
          done: true,
          verified: true,
          checkedByPersonId: person.id,
        });
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "completion",
          actorPersonId: person.id,
          personId: input.personId,
          roundNumber: turn.roundNumber,
          detail: `Approved ${task.title}`,
        });
        return loadTurn(userId, family.id, turn.id);
      }
      for (const item of task.checklist) {
        if (checkedItemIds.has(item.id)) {
          continue;
        }
        await upsertTurnTaskChecklistCheck(userId, family.id, {
          turnId: turn.id,
          taskId: task.id,
          itemId: item.id,
          roundNumber: turn.roundNumber,
          personId: input.personId,
          done: false,
          checkedByPersonId: person.id,
        });
      }
      await upsertTurnTaskCheck(userId, family.id, {
        turnId: turn.id,
        taskId: task.id,
        roundNumber: turn.roundNumber,
        personId: input.personId,
        done: false,
        verified: false,
        checkedByPersonId: person.id,
      });
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "completion",
        actorPersonId: person.id,
        personId: input.personId,
        roundNumber: turn.roundNumber,
        detail: `Fix issues for ${task.title}`,
      });
      return loadTurn(userId, family.id, turn.id);
    },

    async addComment(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: { body: string; notifyEmail?: boolean },
    ): Promise<TurnComment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (turn.kind !== "responsibility") {
        throw new ValidationError("Comments belong to responsibilities");
      }
      const body = input.body.trim();
      if (!body) {
        throw new ValidationError("Comment is required");
      }
      if (body.length > 4000) {
        throw new ValidationError("Comment must be 4000 characters or fewer");
      }
      const comment = await addTurnCommentForUser(
        userId,
        family.id,
        turn.id,
        person.id,
        body,
        Boolean(input.notifyEmail),
      );
      if (!comment) {
        throw new NotFoundError("Responsibility not found");
      }
      if (input.notifyEmail) {
        const recipients = [
          turn.createdByPersonId,
          ...turn.currentAssignments.map((assignment) => assignment.personId),
        ].filter((personId, index, list) => personId !== person.id && list.indexOf(personId) === index);
        for (const recipientId of recipients) {
          const recipient = await personContact(userId, recipientId);
          if (recipient?.email) {
            try {
              await sendAssignmentCommentEmail({
                to: recipient.email,
                recipientName: recipient.name,
                authorName: comment.authorName,
                assignmentTitle: turn.title,
                comment: body,
                assignmentUrl: responsibilityUrl(turn),
              });
            } catch {
              // Comment is stored even if the optional email cannot be sent.
            }
          }
        }
      }
      return comment;
    },

    async listReminders(actor: Actor): Promise<Turn[]> {
      requireUser(actor);
      await fireDueReminders(actor);
      return listDueReminderTurns(requireUser(actor));
    },

    async listReadyAlerts(actor: Actor): Promise<ReadyAlert[]> {
      return listReadyAlertsForUser(requireUser(actor));
    },

    async dismissReadyAlert(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: { taskId?: string | null; personId: string },
    ): Promise<ReadyAlert[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, membership } = await requireMemberPerson(userId, family.id);
      if (!PARENT_KINSHIPS.has(membership.kinship)) {
        throw new ForbiddenError("Only a parent can dismiss this alert");
      }
      const turn = await loadTurn(userId, family.id, slugOrId);
      await dismissTurnReadyAlert(userId, family.id, {
        turnId: turn.id,
        taskId: input.taskId ?? null,
        personId: input.personId,
        roundNumber: turn.roundNumber,
        dismissedByPersonId: person.id,
      });
      return listReadyAlertsForUser(userId);
    },

    async dismissReminder(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (!currentHolderIdsFor(turn).includes(person.id) && turn.createdByPersonId !== person.id) {
        throw new ForbiddenError("Only the person responsible can dismiss this reminder");
      }
      const updated = await updateTurnForUser(userId, family.id, turn.id, {
        reminderDismissedAt: new Date(),
        reminderFiredAt: turn.reminderFiredAt ? new Date(turn.reminderFiredAt) : new Date(),
      });
      if (!updated) {
        throw new NotFoundError("Responsibility not found");
      }
      return updated;
    },

    fireDueReminders,
  };
}
