import type { Actor } from "@/server/auth/actor";
import { createAssignmentService } from "@/server/assignments/assignment-service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import {
  addAssignmentCommentForUser,
  addAssignmentStatusEvent,
  createAssignmentForUser,
  currentAssignmentPerson,
  getAssignmentByIdForUser,
  getAssignmentForUser,
  listDueReminderAssignments,
  listReminderJobAssignments,
  markReminderJobProgress,
  personContact,
  updateAssignmentForUser,
} from "@/server/db/assignment-records";
import { findFamilyForUser, listFamilyMembers } from "@/server/db/family-records";
import { sendAssignmentCommentEmail } from "@/server/email/assignment-comment-email";
import { sendAssignmentReminderEmail } from "@/server/email/assignment-reminder-email";

jest.mock("../db/assignment-records", () => ({
  addAssignmentCommentForUser: jest.fn(),
  addAssignmentStatusEvent: jest.fn(),
  createAssignmentForUser: jest.fn(),
  currentAssignmentPerson: jest.fn(),
  getAssignmentByIdForUser: jest.fn(),
  getAssignmentForUser: jest.fn(),
  listAssignmentsForUser: jest.fn(),
  listDueReminderAssignments: jest.fn(),
  listReminderJobAssignments: jest.fn(),
  markReminderJobProgress: jest.fn(),
  personContact: jest.fn(),
  updateAssignmentForUser: jest.fn(),
}));

jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
}));

jest.mock("../email/assignment-comment-email", () => ({
  sendAssignmentCommentEmail: jest.fn(),
}));

jest.mock("../email/assignment-reminder-email", () => ({
  sendAssignmentReminderEmail: jest.fn(),
}));

jest.mock("../email/send-email", () => ({
  emailConfigured: () => true,
}));

const actor: Actor = { tenantId: "tenant_1", userId: "user_1", method: "session" };

const family = {
  id: "family_1",
  name: "Lovelace",
  slug: "lovelace",
  description: "",
  createdByUserId: "user_1",
  createdAt: "2026-12-23T00:00:00.000Z",
  updatedAt: "2026-12-23T00:00:00.000Z",
  default: true,
};

const person = {
  id: "person_ada",
  userId: "user_1",
  email: "ada@example.com",
  username: null,
  slug: "ada",
  altEmail: "",
  givenName: "Ada",
  middleName: "",
  familyName: "Lovelace",
  displayName: "Ada",
  birthDate: null,
  sex: null,
  phone: "",
  living: true,
};

const assignment = {
  id: "asgn_1",
  familyId: "family_1",
  familySlug: "lovelace",
  title: "Take out the trash",
  description: "",
  deadline: "2026-12-30T03:00:00.000Z",
  timeZone: "America/Denver",
  assignedToPersonId: "person_ada",
  assignedByPersonId: "person_ada",
  assignedToName: "Ada",
  assignedByName: "Ada",
  type: "action" as const,
  status: "unseen" as const,
  tags: [],
  priority: "Normal" as const,
  recurring: true,
  recurrenceCadence: "weekly" as const,
  recurrenceWeekday: 2,
  recurrenceTime: "20:00",
  reminderBeforeMinutes: 60,
  reminderFiredAt: null,
  reminderDismissedAt: null,
  reminderEmailedAt: null,
  reminderActive: false,
  createdAt: "2026-12-26T00:00:00.000Z",
  updatedAt: "2026-12-26T00:00:00.000Z",
  comments: [],
  statusEvents: [],
};

describe("assignment service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(findFamilyForUser).mockResolvedValue(family);
    jest.mocked(currentAssignmentPerson).mockResolvedValue(person);
    jest.mocked(listFamilyMembers).mockResolvedValue([
      {
        id: "mem_1",
        familyId: "family_1",
        personId: "person_ada",
        kinship: "mother",
        accessRole: "owner",
        invitedByUserId: null,
        pendingInvite: false,
        person,
      },
      {
        id: "mem_2",
        familyId: "family_1",
        personId: "person_charles",
        kinship: "father",
        accessRole: "editor",
        invitedByUserId: null,
        pendingInvite: false,
        person: { ...person, id: "person_charles", displayName: "Charles", givenName: "Charles" },
      },
    ]);
    jest.mocked(listDueReminderAssignments).mockResolvedValue([]);
    jest.mocked(listReminderJobAssignments).mockResolvedValue([]);
  });

  it("requires a signed-in user", async () => {
    const service = createAssignmentService();
    await expect(service.list({ tenantId: "tenant_1", userId: null, method: "api-key" }, "family_1")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("hides an assignment from someone who is not a party", async () => {
    jest.mocked(getAssignmentForUser).mockResolvedValue({
      ...assignment,
      assignedToPersonId: "person_charles",
      assignedByPersonId: "person_charles",
    });
    const service = createAssignmentService();
    await expect(service.get(actor, "family_1", "asgn_1")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects an assignee who is not in the family", async () => {
    const service = createAssignmentService();
    await expect(
      service.create(actor, "family_1", { title: "Dishes", assignedToPersonId: "person_other" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("acknowledges an unseen assignment when the assignee opens it", async () => {
    jest.mocked(getAssignmentForUser).mockResolvedValueOnce(assignment).mockResolvedValueOnce({
      ...assignment,
      status: "acknowledged",
    });
    const service = createAssignmentService();
    await expect(service.get(actor, "family_1", "asgn_1")).resolves.toMatchObject({ status: "acknowledged" });
    expect(updateAssignmentForUser).toHaveBeenCalledWith("user_1", "family_1", "asgn_1", { status: "acknowledged" });
    expect(addAssignmentStatusEvent).toHaveBeenCalled();
  });

  it("loads an assignment by id for a party", async () => {
    jest.mocked(getAssignmentByIdForUser).mockResolvedValue({ ...assignment, status: "acknowledged" });
    const service = createAssignmentService();
    await expect(service.getById(actor, "asgn_1")).resolves.toMatchObject({ id: "asgn_1" });
  });

  it("rolls a recurring assignment forward after completion", async () => {
    jest
      .mocked(getAssignmentForUser)
      .mockResolvedValueOnce({ ...assignment, status: "acknowledged" })
      .mockResolvedValueOnce({ ...assignment, status: "unseen", deadline: "2027-01-06T03:00:00.000Z" });
    const service = createAssignmentService();
    await service.setStatus(actor, "family_1", "asgn_1", "completed");
    expect(updateAssignmentForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "asgn_1",
      expect.objectContaining({ status: "unseen", reminderDismissedAt: null }),
    );
    expect(addAssignmentStatusEvent).toHaveBeenCalledWith("user_1", "family_1", "asgn_1", "acknowledged", "completed", "person_ada");
    expect(addAssignmentStatusEvent).toHaveBeenCalledWith("user_1", "family_1", "asgn_1", "completed", "unseen", "person_ada");
  });

  it("sets acknowledged when a reminder is dismissed", async () => {
    jest.mocked(getAssignmentForUser).mockResolvedValue({ ...assignment, status: "unseen", reminderActive: true });
    const service = createAssignmentService();
    await service.dismissReminder(actor, "family_1", "asgn_1");
    expect(updateAssignmentForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "asgn_1",
      expect.objectContaining({ status: "acknowledged" }),
    );
  });

  it("emails the other party when a comment asks for it", async () => {
    jest.mocked(getAssignmentForUser).mockResolvedValue({
      ...assignment,
      assignedByPersonId: "person_charles",
      assignedByName: "Charles",
    });
    jest.mocked(addAssignmentCommentForUser).mockResolvedValue({
      id: "asc_1",
      assignmentId: "asgn_1",
      authorPersonId: "person_ada",
      authorName: "Ada",
      body: "On it",
      notifyEmail: true,
      createdAt: "2026-12-26T00:00:00.000Z",
    });
    jest.mocked(personContact).mockResolvedValue({ name: "Charles", email: "charles@example.com" });
    const service = createAssignmentService();
    await service.addComment(actor, "family_1", "asgn_1", { body: "On it", notifyEmail: true });
    expect(sendAssignmentCommentEmail).toHaveBeenCalled();
  });

  it("sends a reminder email once for a due assignment", async () => {
    jest.mocked(listReminderJobAssignments).mockResolvedValue([
      {
        ...assignment,
        reminderActive: true,
        assignedToEmail: "ada@example.com",
      },
    ]);
    const service = createAssignmentService();
    await service.fireDueReminders();
    expect(sendAssignmentReminderEmail).toHaveBeenCalled();
    expect(markReminderJobProgress).toHaveBeenCalledWith(
      "asgn_1",
      expect.objectContaining({ reminderEmailedAt: expect.any(Date) }),
    );
  });

  it("creates an assignment for another family member", async () => {
    jest.mocked(createAssignmentForUser).mockResolvedValue({
      ...assignment,
      assignedToPersonId: "person_charles",
    });
    const service = createAssignmentService();
    await expect(
      service.create(actor, "family_1", {
        title: "Take out the trash",
        assignedToPersonId: "person_charles",
        deadline: "2026-12-30T03:00:00.000Z",
        timeZone: "America/Denver",
        recurring: true,
        recurrenceCadence: "weekly",
        recurrenceWeekday: 2,
        recurrenceTime: "20:00",
      }),
    ).resolves.toMatchObject({ assignedToPersonId: "person_charles" });
  });

  it("creates an assignment without a deadline", async () => {
    jest.mocked(createAssignmentForUser).mockResolvedValue({
      ...assignment,
      deadline: null,
      recurring: false,
      recurrenceCadence: "",
      reminderBeforeMinutes: null,
    });
    const service = createAssignmentService();
    await expect(
      service.create(actor, "family_1", {
        title: "Buy milk",
        assignedToPersonId: "person_ada",
        deadline: null,
      }),
    ).resolves.toMatchObject({ deadline: null });
    expect(createAssignmentForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ title: "Buy milk", deadline: null, reminderBeforeMinutes: null }),
    );
  });

  it("creates a recurring assignment without a deadline", async () => {
    jest.mocked(createAssignmentForUser).mockResolvedValue({
      ...assignment,
      deadline: null,
      reminderBeforeMinutes: null,
    });
    const service = createAssignmentService();
    await expect(
      service.create(actor, "family_1", {
        title: "Take out the trash",
        assignedToPersonId: "person_ada",
        deadline: null,
        timeZone: "America/Denver",
        recurring: true,
        recurrenceCadence: "weekly",
        recurrenceWeekday: 2,
        recurrenceTime: "20:00",
      }),
    ).resolves.toMatchObject({ deadline: null, recurring: true });
    expect(createAssignmentForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({
        deadline: null,
        recurring: true,
        recurrenceCadence: "weekly",
        recurrenceWeekday: 2,
        recurrenceTime: "20:00",
      }),
    );
  });

  it("clears a deadline on update", async () => {
    jest.mocked(getAssignmentForUser).mockResolvedValue({ ...assignment, recurring: false, reminderBeforeMinutes: null });
    jest.mocked(updateAssignmentForUser).mockResolvedValue({
      ...assignment,
      deadline: null,
      recurring: false,
      reminderBeforeMinutes: null,
    });
    const service = createAssignmentService();
    await expect(
      service.update(actor, "family_1", "asgn_1", { deadline: null, reminderBeforeMinutes: null }),
    ).resolves.toMatchObject({ deadline: null });
    expect(updateAssignmentForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "asgn_1",
      expect.objectContaining({ deadline: null, reminderBeforeMinutes: null }),
    );
  });

  it("rolls a recurring assignment forward after completion when it has no deadline", async () => {
    jest
      .mocked(getAssignmentForUser)
      .mockResolvedValueOnce({ ...assignment, status: "acknowledged", deadline: null, reminderBeforeMinutes: null })
      .mockResolvedValueOnce({ ...assignment, status: "unseen", deadline: "2027-01-06T03:00:00.000Z" });
    const service = createAssignmentService();
    await service.setStatus(actor, "family_1", "asgn_1", "completed");
    expect(updateAssignmentForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "asgn_1",
      expect.objectContaining({ status: "unseen", deadline: expect.any(Date) }),
    );
  });
});
