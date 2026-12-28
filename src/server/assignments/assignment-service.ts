import type { Actor } from "@/server/auth/actor";
import {
  addAssignmentCommentForUser,
  addAssignmentStatusEvent,
  createAssignmentForUser,
  currentAssignmentPerson,
  getAssignmentByIdForUser,
  getAssignmentForUser,
  listAssignmentsForUser,
  listDueReminderAssignments,
  listReminderJobAssignments,
  markReminderJobProgress,
  personContact,
  updateAssignmentForUser,
} from "@/server/db/assignment-records";
import { findFamilyForUser, listFamilyMembers } from "@/server/db/family-records";
import { sendAssignmentCommentEmail } from "@/server/email/assignment-comment-email";
import { sendAssignmentReminderEmail } from "@/server/email/assignment-reminder-email";
import { emailConfigured } from "@/server/email/send-email";
import {
  isAssignmentPriority,
  isAssignmentSort,
  isAssignmentStatus,
  isAssignmentType,
  isClosedStatus,
  isRecurrenceCadence,
  PRIORITY_ORDER,
  STATUS_ORDER,
  type AssignmentStatus,
} from "@/server/assignments/constants";
import type {
  Assignment,
  AssignmentComment,
  AssignmentInput,
  AssignmentListQuery,
  AssignmentPatch,
} from "@/server/assignments/types";
import {
  isIanaTimeZone,
  isRecurrenceTime,
  localTimeFromDeadline,
  localWeekdayFromDeadline,
  nextOccurrence,
} from "@/lib/assignment-schedule";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type AssignmentService = ReturnType<typeof createAssignmentService>;

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

function appUrl(): string {
  return process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

function assignmentUrl(assignment: Assignment): string {
  return `${appUrl()}/assignments/${assignment.id}`;
}

function parseDeadline(value: string | null | undefined): Date | null {
  if (value == null || value === "") {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError("Deadline must be a valid date and time");
  }
  return date;
}

function normalizeTags(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => tag.trim()).filter(Boolean))].slice(0, 20);
}

function normalizeTimeZone(value: string | undefined): string {
  const timeZone = (value ?? "UTC").trim() || "UTC";
  if (!isIanaTimeZone(timeZone)) {
    throw new ValidationError("Time zone must be a valid IANA name");
  }
  return timeZone;
}

function normalizeReminder(value: number | null | undefined): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isInteger(value) || value < 1 || value > 60 * 24 * 30) {
    throw new ValidationError("Reminder must be between 1 minute and 30 days before the deadline");
  }
  return value;
}

async function resolveFamily(userId: string, familyIdOrSlug: string) {
  const family = await findFamilyForUser(userId, familyIdOrSlug);
  if (!family) {
    throw new NotFoundError("Family not found");
  }
  return family;
}

async function requireMemberPerson(userId: string, familyId: string) {
  const person = await currentAssignmentPerson(userId);
  if (!person) {
    throw new ForbiddenError("A family member is required");
  }
  const members = await listFamilyMembers(userId, familyId);
  if (!members.some((member) => member.personId === person.id)) {
    throw new NotFoundError("Family not found");
  }
  return { person, members };
}

function isParty(assignment: Assignment, personId: string): boolean {
  return assignment.assignedToPersonId === personId || assignment.assignedByPersonId === personId;
}

function validateRecurrence(input: {
  recurring: boolean;
  deadline: Date | null;
  timeZone: string;
  cadence?: string;
  weekday?: number | null;
  time?: string;
}): {
  recurring: boolean;
  recurrenceCadence: string;
  recurrenceWeekday: number | null;
  recurrenceTime: string;
} {
  if (!input.recurring) {
    return { recurring: false, recurrenceCadence: "", recurrenceWeekday: null, recurrenceTime: "" };
  }
  if (!input.deadline) {
    throw new ValidationError("A recurring assignment needs a deadline");
  }
  const cadence = (input.cadence ?? "").trim();
  if (!isRecurrenceCadence(cadence)) {
    throw new ValidationError("Recurrence must be daily, weekly, or monthly");
  }
  const time = (input.time ?? "").trim() || localTimeFromDeadline(input.deadline, input.timeZone);
  if (!isRecurrenceTime(time)) {
    throw new ValidationError("Recurrence time must use HH:mm");
  }
  let weekday = input.weekday ?? null;
  if (cadence === "weekly") {
    weekday = weekday ?? localWeekdayFromDeadline(input.deadline, input.timeZone);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      throw new ValidationError("Weekly recurrence needs a weekday");
    }
  } else {
    weekday = null;
  }
  return {
    recurring: true,
    recurrenceCadence: cadence,
    recurrenceWeekday: weekday,
    recurrenceTime: time,
  };
}

function sortAssignments(assignments: Assignment[], sort: string | undefined): Assignment[] {
  const key = sort && isAssignmentSort(sort) ? sort : "deadline";
  return [...assignments].sort((left, right) => {
    if (key === "priority") {
      return PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
    }
    if (key === "status") {
      return STATUS_ORDER[left.status] - STATUS_ORDER[right.status];
    }
    if (!left.deadline && !right.deadline) {
      return left.title.localeCompare(right.title);
    }
    if (!left.deadline) {
      return 1;
    }
    if (!right.deadline) {
      return -1;
    }
    return left.deadline.localeCompare(right.deadline);
  });
}

async function changeStatus(
  userId: string,
  familyId: string,
  assignment: Assignment,
  personId: string,
  status: AssignmentStatus,
): Promise<Assignment> {
  if (assignment.status === status) {
    return assignment;
  }
  await updateAssignmentForUser(userId, familyId, assignment.id, { status });
  await addAssignmentStatusEvent(userId, familyId, assignment.id, assignment.status, status, personId);

  if (status === "completed" && assignment.recurring && assignment.deadline && isRecurrenceCadence(assignment.recurrenceCadence)) {
    const next = nextOccurrence({
      deadline: new Date(assignment.deadline),
      cadence: assignment.recurrenceCadence,
      weekday: assignment.recurrenceWeekday,
      time: assignment.recurrenceTime,
      timeZone: assignment.timeZone,
    });
    await updateAssignmentForUser(userId, familyId, assignment.id, {
      deadline: next,
      status: "unseen",
      reminderFiredAt: null,
      reminderDismissedAt: null,
      reminderEmailedAt: null,
    });
    await addAssignmentStatusEvent(userId, familyId, assignment.id, "completed", "unseen", personId);
  }

  const updated = await getAssignmentForUser(userId, familyId, assignment.id);
  if (!updated) {
    throw new NotFoundError("Assignment not found");
  }
  return updated;
}

async function maybeEmailReminder(
  assignment: Assignment,
  contact: { name: string; email: string | null } | null,
): Promise<void> {
  if (!assignment.reminderActive) {
    return;
  }
  if (assignment.reminderEmailedAt || !emailConfigured() || !contact?.email) {
    if (!assignment.reminderFiredAt) {
      await markReminderJobProgress(assignment.id, { reminderFiredAt: new Date() });
    }
    return;
  }
  try {
    await sendAssignmentReminderEmail({
      to: contact.email,
      assigneeName: contact.name,
      assignmentTitle: assignment.title,
      deadlineLabel: assignment.deadline ? new Date(assignment.deadline).toLocaleString() : "",
      assignmentUrl: assignmentUrl(assignment),
    });
    await markReminderJobProgress(assignment.id, {
      reminderFiredAt: new Date(),
      reminderEmailedAt: new Date(),
    });
  } catch {
    await markReminderJobProgress(assignment.id, { reminderFiredAt: new Date() });
  }
}

async function fireDueReminders(actor?: Actor): Promise<number> {
  if (actor?.userId) {
    const due = await listDueReminderAssignments(actor.userId);
    for (const assignment of due) {
      const contact = await personContact(actor.userId, assignment.assignedToPersonId);
      await maybeEmailReminder(assignment, contact);
    }
    return due.length;
  }
  const due = await listReminderJobAssignments();
  for (const assignment of due) {
    await maybeEmailReminder(assignment, {
      name: assignment.assignedToName,
      email: assignment.assignedToEmail,
    });
  }
  return due.length;
}

export function createAssignmentService() {
  return {
    async list(actor: Actor, familyIdOrSlug: string, query: AssignmentListQuery = {}): Promise<Assignment[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      await fireDueReminders(actor);
      const assignments = await listAssignmentsForUser(userId, family.id);
      const box = query.box === "sent" ? "sent" : "mine";
      const filtered = assignments.filter((assignment) => {
        if (box === "mine" && assignment.assignedToPersonId !== person.id) {
          return false;
        }
        if (box === "sent" && assignment.assignedByPersonId !== person.id) {
          return false;
        }
        if (query.status && assignment.status !== query.status) {
          return false;
        }
        if (query.priority && assignment.priority !== query.priority) {
          return false;
        }
        return true;
      });
      return sortAssignments(filtered, query.sort);
    },

    async get(actor: Actor, familyIdOrSlug: string, assignmentId: string): Promise<Assignment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      await fireDueReminders(actor);
      const assignment = await getAssignmentForUser(userId, family.id, assignmentId);
      if (!assignment || !isParty(assignment, person.id)) {
        throw new NotFoundError("Assignment not found");
      }
      if (assignment.assignedToPersonId === person.id && assignment.status === "unseen") {
        return changeStatus(userId, family.id, assignment, person.id, "acknowledged");
      }
      return assignment;
    },

    async getById(actor: Actor, assignmentId: string): Promise<Assignment> {
      const userId = requireUser(actor);
      const person = await currentAssignmentPerson(userId);
      if (!person) {
        throw new ForbiddenError("A family member is required");
      }
      await fireDueReminders(actor);
      const assignment = await getAssignmentByIdForUser(userId, assignmentId);
      if (!assignment || !isParty(assignment, person.id)) {
        throw new NotFoundError("Assignment not found");
      }
      if (assignment.assignedToPersonId === person.id && assignment.status === "unseen") {
        return changeStatus(userId, assignment.familyId, assignment, person.id, "acknowledged");
      }
      return assignment;
    },

    async create(actor: Actor, familyIdOrSlug: string, input: AssignmentInput): Promise<Assignment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, members } = await requireMemberPerson(userId, family.id);
      const title = input.title.trim();
      if (!title || title.length > 160) {
        throw new ValidationError("Title is required and must be 160 characters or fewer");
      }
      const description = (input.description ?? "").trim();
      if (description.length > 4000) {
        throw new ValidationError("Description must be 4000 characters or fewer");
      }
      if (!members.some((member) => member.personId === input.assignedToPersonId)) {
        throw new ValidationError("Assignee must be a member of this family");
      }
      const type = input.type?.trim() || "action";
      if (!isAssignmentType(type)) {
        throw new ValidationError("Type must be reminder, action, question, or other");
      }
      const priority = input.priority?.trim() || "Normal";
      if (!isAssignmentPriority(priority)) {
        throw new ValidationError("Priority must be Urgent, High, Normal, Can Wait, or Low");
      }
      const deadline = parseDeadline(input.deadline);
      const timeZone = normalizeTimeZone(input.timeZone);
      const reminderBeforeMinutes = normalizeReminder(input.reminderBeforeMinutes);
      if (reminderBeforeMinutes != null && !deadline) {
        throw new ValidationError("A reminder needs a deadline");
      }
      const recurrence = validateRecurrence({
        recurring: Boolean(input.recurring),
        deadline,
        timeZone,
        cadence: input.recurrenceCadence,
        weekday: input.recurrenceWeekday,
        time: input.recurrenceTime,
      });
      return createAssignmentForUser(userId, family.id, {
        title,
        description,
        deadline,
        timeZone,
        assignedToPersonId: input.assignedToPersonId,
        assignedByPersonId: person.id,
        type,
        tags: normalizeTags(input.tags),
        priority,
        reminderBeforeMinutes,
        ...recurrence,
      });
    },

    async update(actor: Actor, familyIdOrSlug: string, assignmentId: string, patch: AssignmentPatch): Promise<Assignment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, members } = await requireMemberPerson(userId, family.id);
      const assignment = await getAssignmentForUser(userId, family.id, assignmentId);
      if (!assignment || !isParty(assignment, person.id)) {
        throw new NotFoundError("Assignment not found");
      }
      if (assignment.assignedByPersonId !== person.id) {
        throw new ForbiddenError("Only the assigner can edit this assignment");
      }
      const title = patch.title !== undefined ? patch.title.trim() : assignment.title;
      if (!title || title.length > 160) {
        throw new ValidationError("Title is required and must be 160 characters or fewer");
      }
      const description = patch.description !== undefined ? patch.description.trim() : assignment.description;
      if (description.length > 4000) {
        throw new ValidationError("Description must be 4000 characters or fewer");
      }
      const assignedToPersonId = patch.assignedToPersonId ?? assignment.assignedToPersonId;
      if (!members.some((member) => member.personId === assignedToPersonId)) {
        throw new ValidationError("Assignee must be a member of this family");
      }
      const type = patch.type?.trim() || assignment.type;
      if (!isAssignmentType(type)) {
        throw new ValidationError("Type must be reminder, action, question, or other");
      }
      const priority = patch.priority?.trim() || assignment.priority;
      if (!isAssignmentPriority(priority)) {
        throw new ValidationError("Priority must be Urgent, High, Normal, Can Wait, or Low");
      }
      const deadline = patch.deadline !== undefined ? parseDeadline(patch.deadline) : parseDeadline(assignment.deadline);
      const timeZone = normalizeTimeZone(patch.timeZone ?? assignment.timeZone);
      const reminderBeforeMinutes =
        patch.reminderBeforeMinutes !== undefined
          ? normalizeReminder(patch.reminderBeforeMinutes)
          : assignment.reminderBeforeMinutes;
      if (reminderBeforeMinutes != null && !deadline) {
        throw new ValidationError("A reminder needs a deadline");
      }
      const recurrence = validateRecurrence({
        recurring: patch.recurring ?? assignment.recurring,
        deadline,
        timeZone,
        cadence: patch.recurrenceCadence ?? assignment.recurrenceCadence,
        weekday: patch.recurrenceWeekday !== undefined ? patch.recurrenceWeekday : assignment.recurrenceWeekday,
        time: patch.recurrenceTime ?? assignment.recurrenceTime,
      });
      const updated = await updateAssignmentForUser(userId, family.id, assignment.id, {
        title,
        description,
        deadline,
        timeZone,
        assignedToPersonId,
        type,
        tags: patch.tags !== undefined ? normalizeTags(patch.tags) : assignment.tags,
        priority,
        reminderBeforeMinutes,
        reminderFiredAt: null,
        reminderDismissedAt: null,
        reminderEmailedAt: null,
        ...recurrence,
      });
      if (!updated) {
        throw new NotFoundError("Assignment not found");
      }
      return updated;
    },

    async setStatus(actor: Actor, familyIdOrSlug: string, assignmentId: string, status: string): Promise<Assignment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const assignment = await getAssignmentForUser(userId, family.id, assignmentId);
      if (!assignment || !isParty(assignment, person.id)) {
        throw new NotFoundError("Assignment not found");
      }
      if (!isAssignmentStatus(status)) {
        throw new ValidationError("Status is not valid");
      }
      return changeStatus(userId, family.id, assignment, person.id, status);
    },

    async addComment(
      actor: Actor,
      familyIdOrSlug: string,
      assignmentId: string,
      input: { body: string; notifyEmail?: boolean },
    ): Promise<AssignmentComment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const assignment = await getAssignmentForUser(userId, family.id, assignmentId);
      if (!assignment || !isParty(assignment, person.id)) {
        throw new NotFoundError("Assignment not found");
      }
      const body = input.body.trim();
      if (!body) {
        throw new ValidationError("Comment is required");
      }
      if (body.length > 4000) {
        throw new ValidationError("Comment must be 4000 characters or fewer");
      }
      const comment = await addAssignmentCommentForUser(
        userId,
        family.id,
        assignment.id,
        person.id,
        body,
        Boolean(input.notifyEmail),
      );
      if (!comment) {
        throw new NotFoundError("Assignment not found");
      }
      if (input.notifyEmail) {
        const recipientId =
          person.id === assignment.assignedToPersonId ? assignment.assignedByPersonId : assignment.assignedToPersonId;
        if (recipientId !== person.id) {
          const recipient = await personContact(userId, recipientId);
          if (recipient?.email) {
            try {
              await sendAssignmentCommentEmail({
                to: recipient.email,
                recipientName: recipient.name,
                authorName: comment.authorName,
                assignmentTitle: assignment.title,
                comment: body,
                assignmentUrl: assignmentUrl(assignment),
              });
            } catch {
              // Comment is stored even if the optional email cannot be sent.
            }
          }
        }
      }
      return comment;
    },

    async listReminders(actor: Actor): Promise<Assignment[]> {
      requireUser(actor);
      await fireDueReminders(actor);
      return listDueReminderAssignments(requireUser(actor));
    },

    async dismissReminder(actor: Actor, familyIdOrSlug: string, assignmentId: string): Promise<Assignment> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const assignment = await getAssignmentForUser(userId, family.id, assignmentId);
      if (!assignment || !isParty(assignment, person.id)) {
        throw new NotFoundError("Assignment not found");
      }
      await updateAssignmentForUser(userId, family.id, assignment.id, {
        reminderDismissedAt: new Date(),
        reminderFiredAt: assignment.reminderFiredAt ? new Date(assignment.reminderFiredAt) : new Date(),
      });
      if (!isClosedStatus(assignment.status) && assignment.status !== "acknowledged") {
        return changeStatus(userId, family.id, { ...assignment, reminderDismissedAt: new Date().toISOString() }, person.id, "acknowledged");
      }
      const updated = await getAssignmentForUser(userId, family.id, assignment.id);
      if (!updated) {
        throw new NotFoundError("Assignment not found");
      }
      return updated;
    },

    fireDueReminders,
  };
}
