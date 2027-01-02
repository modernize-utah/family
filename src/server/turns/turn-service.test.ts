import type { Actor } from "@/server/auth/actor";
import { createTurnService } from "@/server/turns/turn-service";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";

import {
  addTurnEvent,
  createTurnForUser,
  currentTurnPerson,
  getTurnForUser,
  listDueReminderTurns,
  listReadyAlertsForUser,
  listTurnsForUser,
  updateTurnForUser,
  upsertTurnTaskCheck,
  upsertTurnTaskChecklistCheck,
  clearTurnReadyDismissals,
  dismissTurnReadyAlert,
  personContact,
} from "@/server/db/turn-records";
import { findFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import { sendAssignmentReadyEmail } from "@/server/email/assignment-ready-email";
import { emailConfigured } from "@/server/email/send-email";
import { claimTurnReminderPush, listReminderJobTurns } from "@/server/db/turn-records";
import { pushConfigured } from "@/server/push/dispatch";
import { pushReadyAlert, pushReminder } from "@/server/push/events";

jest.mock("../push/dispatch", () => ({ pushConfigured: jest.fn(() => false) }));
jest.mock("../push/events", () => ({ pushReadyAlert: jest.fn(), pushReminder: jest.fn() }));

jest.mock("../db/turn-records", () => ({
  addTurnEvent: jest.fn(),
  createTurnForUser: jest.fn(),
  currentTurnPerson: jest.fn(),
  deleteTurnForUser: jest.fn(),
  getTurnForUser: jest.fn(),
  listTurnsForUser: jest.fn(),
  updateTurnForUser: jest.fn(),
  upsertTurnCompletion: jest.fn(),
  upsertTurnTaskCheck: jest.fn(),
  upsertTurnTaskChecklistCheck: jest.fn(),
  addTurnCommentForUser: jest.fn(),
  getTurnByIdForUser: jest.fn(),
  listDueReminderTurns: jest.fn(),
  listReadyAlertsForUser: jest.fn(),
  listReminderJobTurns: jest.fn(),
  markTurnReminderJobProgress: jest.fn(),
  claimTurnReminderPush: jest.fn(),
  personContact: jest.fn(),
  clearTurnReadyDismissals: jest.fn(),
  dismissTurnReadyAlert: jest.fn(),
}));

jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(),
  getMembershipForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
}));

jest.mock("../email/assignment-comment-email", () => ({
  sendAssignmentCommentEmail: jest.fn(),
}));

jest.mock("../email/assignment-reminder-email", () => ({
  sendAssignmentReminderEmail: jest.fn(),
}));

jest.mock("../email/assignment-ready-email", () => ({
  sendAssignmentReadyEmail: jest.fn(),
}));

jest.mock("../email/send-email", () => ({
  emailConfigured: jest.fn(() => false),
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

const turn = {
  id: "turn_1",
  familyId: "family_1",
  familySlug: "lovelace",
  slug: "family-prayer",
  title: "Family prayer",
  description: "",
  interval: "daily" as const,
  intervalLabel: "",
  weekday: null,
  whenValue: null,
  nextDate: null,
  trackCompletion: false,
  trackIfDone: false,
  requiresCheck: false,
  kind: "turn" as const,
  rotate: true,
  createdByPersonId: "person_ada",
  createdByName: "Ada",
  queuePersonIds: ["person_ada", "person_ben"],
  roundNumber: 1,
  participants: [
    { personId: "person_ada", name: "Ada", position: 0 },
    { personId: "person_ben", name: "Ben", position: 1 },
  ],
  slots: [],
  currentAssignments: [{ slotId: null, slotName: null, personId: "person_ada", personName: "Ada" }],
  completions: [],
  tasks: [],
  taskChecks: [],
  checklistChecks: [],
  comments: [],
  deadline: null,
  timeZone: "UTC",
  priority: "Normal" as const,
  tags: [],
  reminderBeforeMinutes: null,
  reminderFiredAt: null,
  reminderDismissedAt: null,
  reminderEmailedAt: null,
  reminderPushedAt: null,
  reminderActive: false,
  events: [],
  createdAt: "2026-12-27T00:00:00.000Z",
  updatedAt: "2026-12-27T00:00:00.000Z",
};

function membership(accessRole: string, kinship = "mother") {
  return {
    id: "mem_1",
    familyId: "family_1",
    personId: "person_ada",
    kinship,
    accessRole,
    invitedByUserId: null,
    pendingInvite: false,
    person,
  };
}

describe("turn service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(findFamilyForUser).mockResolvedValue(family);
    jest.mocked(currentTurnPerson).mockResolvedValue(person);
    jest.mocked(getMembershipForUser).mockResolvedValue(membership("owner"));
    jest.mocked(listFamilyMembers).mockResolvedValue([
      membership("owner"),
      {
        ...membership("viewer", "son"),
        id: "mem_2",
        personId: "person_ben",
        person: { ...person, id: "person_ben", displayName: "Ben", givenName: "Ben" },
      },
    ]);
    jest.mocked(listTurnsForUser).mockResolvedValue([turn]);
    jest.mocked(getTurnForUser).mockResolvedValue(turn);
    jest.mocked(createTurnForUser).mockResolvedValue(turn);
    jest.mocked(updateTurnForUser).mockResolvedValue(turn);
    jest.mocked(addTurnEvent).mockResolvedValue(undefined);
    jest.mocked(listDueReminderTurns).mockResolvedValue([]);
    jest.mocked(listReadyAlertsForUser).mockResolvedValue([]);
    jest.mocked(upsertTurnTaskCheck).mockResolvedValue(undefined);
    jest.mocked(upsertTurnTaskChecklistCheck).mockResolvedValue(undefined);
    jest.mocked(clearTurnReadyDismissals).mockResolvedValue(undefined);
    jest.mocked(dismissTurnReadyAlert).mockResolvedValue(undefined);
    jest.mocked(emailConfigured).mockReturnValue(false);
    jest.mocked(pushConfigured).mockReturnValue(false);
  });

  it("lets a family member list turns", async () => {
    const service = createTurnService();
    await expect(service.list(actor, "family_1")).resolves.toEqual([turn]);
  });

  it("blocks a viewer from creating a turn", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(membership("viewer"));
    const service = createTurnService();
    await expect(
      service.create(actor, "family_1", {
        title: "Family prayer",
        participantPersonIds: ["person_ada", "person_ben"],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("blocks a child editor from creating a turn", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(membership("editor", "son"));
    const service = createTurnService();
    await expect(
      service.create(actor, "family_1", {
        title: "Family prayer",
        participantPersonIds: ["person_ada"],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets an editor create a turn", async () => {
    const service = createTurnService();
    await expect(
      service.create(actor, "family_1", {
        title: "Family prayer",
        interval: "daily",
        participantPersonIds: ["person_ada", "person_ben"],
      }),
    ).resolves.toEqual(turn);
    expect(createTurnForUser).toHaveBeenCalled();
  });

  it("creates a non-rotating responsibility that tracks completion", async () => {
    const service = createTurnService();
    await service.create(actor, "family_1", {
      title: "Dishes",
      kind: "responsibility",
      rotate: false,
      participantPersonIds: ["person_ada", "person_ben"],
      taskTitles: ["Wash", "Dry"],
    });
    expect(createTurnForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({
        kind: "responsibility",
        rotate: false,
        trackCompletion: true,
        trackIfDone: true,
        slotNames: [],
        tasks: [
          { title: "Wash", instructions: "", checklist: [] },
          { title: "Dry", instructions: "", checklist: [] },
        ],
      }),
    );
  });

  it("lets a viewer advance a turn", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(membership("viewer"));
    const service = createTurnService();
    await expect(service.next(actor, "family_1", "family-prayer")).resolves.toEqual(turn);
    expect(updateTurnForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "turn_1",
      expect.objectContaining({ queuePersonIds: ["person_ben"] }),
    );
  });

  it("rejects skip for someone who is not the current holder", async () => {
    const service = createTurnService();
    await expect(service.skip(actor, "family_1", "family-prayer", "person_ben")).rejects.toBeInstanceOf(ValidationError);
  });

  it("lets a viewer go to a selected person on a simple turn", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(membership("viewer"));
    const service = createTurnService();
    await expect(service.goto(actor, "family_1", "family-prayer", "person_ben")).resolves.toEqual(turn);
    expect(updateTurnForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "turn_1",
      expect.objectContaining({ queuePersonIds: ["person_ben"] }),
    );
  });

  it("rejects go to on a responsibility", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      slug: "chores",
      tasks: [{ id: "task_1", title: "Toilet", instructions: "", position: 0, checklist: [] }],
    });
    const service = createTurnService();
    await expect(service.goto(actor, "family_1", "chores", "person_ben")).rejects.toThrow(
      "Go To is not allowed on this type",
    );
  });

  it("rejects go to on a slotted turn", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      slots: [{ id: "slot_1", name: "Toilet", position: 0 }],
      currentAssignments: [{ slotId: "slot_1", slotName: "Toilet", personId: "person_ada", personName: "Ada" }],
    });
    const service = createTurnService();
    await expect(service.goto(actor, "family_1", "family-prayer", "person_ben")).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects skip on a slotted turn", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      slots: [{ id: "slot_1", name: "Toilet", position: 0 }],
      currentAssignments: [{ slotId: "slot_1", slotName: "Toilet", personId: "person_ada", personName: "Ada" }],
    });
    const service = createTurnService();
    await expect(service.skip(actor, "family_1", "family-prayer", "person_ada")).rejects.toBeInstanceOf(ValidationError);
  });

  it("starts the next interval without rotating when rotate is off", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      rotate: false,
      trackCompletion: true,
      trackIfDone: true,
      slots: [{ id: "slot_1", name: "Toilet", position: 0 }],
      currentAssignments: [{ slotId: "slot_1", slotName: "Toilet", personId: "person_ada", personName: "Ada" }],
    });
    const service = createTurnService();
    await expect(service.next(actor, "family_1", "family-prayer")).resolves.toMatchObject({
      kind: "responsibility",
      rotate: false,
    });
    expect(updateTurnForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "turn_1",
      expect.objectContaining({ roundNumber: 2 }),
    );
  });

  it("rejects skip when a responsibility does not rotate", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      rotate: false,
    });
    const service = createTurnService();
    await expect(service.skip(actor, "family_1", "family-prayer", "person_ada")).rejects.toBeInstanceOf(ValidationError);
  });

  it("rotates each participant to the next task on the following interval", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      interval: "weekly",
      rotate: true,
      queuePersonIds: ["person_ada", "person_ben", "person_cara", "person_dee"],
      participants: [
        { personId: "person_ada", name: "Ada", position: 0 },
        { personId: "person_ben", name: "Ben", position: 1 },
        { personId: "person_cara", name: "Cara", position: 2 },
        { personId: "person_dee", name: "Dee", position: 3 },
      ],
      tasks: [
        { id: "task_1", title: "Sink and Mirror", instructions: "", position: 0, checklist: [] },
        { id: "task_2", title: "Toilet", instructions: "", position: 1, checklist: [] },
        { id: "task_3", title: "Floor", instructions: "", position: 2, checklist: [] },
        { id: "task_4", title: "Tub", instructions: "", position: 3, checklist: [] },
      ],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Sink and Mirror", personId: "person_ada", personName: "Ada" },
        { slotId: null, slotName: null, taskId: "task_2", taskTitle: "Toilet", personId: "person_ben", personName: "Ben" },
        { slotId: null, slotName: null, taskId: "task_3", taskTitle: "Floor", personId: "person_cara", personName: "Cara" },
        { slotId: null, slotName: null, taskId: "task_4", taskTitle: "Tub", personId: "person_dee", personName: "Dee" },
      ],
    });
    const service = createTurnService();
    await service.next(actor, "family_1", "family-prayer");
    expect(updateTurnForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "turn_1",
      expect.objectContaining({
        queuePersonIds: ["person_dee", "person_ada", "person_ben", "person_cara"],
        roundNumber: 2,
      }),
    );
  });

  it("lets the responsible person check off a task", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: false,
      tasks: [{ id: "task_1", title: "Toilet", instructions: "", position: 0, checklist: [] }],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Toilet", personId: "person_ada", personName: "Ada" },
      ],
    });
    const service = createTurnService();
    await expect(
      service.checkTask(actor, "family_1", "family-prayer", {
        taskId: "task_1",
        personId: "person_ada",
        done: true,
      }),
    ).resolves.toMatchObject({ id: "turn_1" });
  });

  it("rejects checking a task assigned to someone else", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: false,
      tasks: [
        { id: "task_1", title: "Toilet", instructions: "", position: 0, checklist: [] },
        { id: "task_2", title: "Tub", instructions: "", position: 1, checklist: [] },
      ],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Toilet", personId: "person_ada", personName: "Ada" },
        { slotId: null, slotName: null, taskId: "task_2", taskTitle: "Tub", personId: "person_ben", personName: "Ben" },
      ],
    });
    const service = createTurnService();
    await expect(
      service.checkTask(actor, "family_1", "family-prayer", {
        taskId: "task_2",
        personId: "person_ada",
        done: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("lets a parent mark a member task done before the member checks the checklist", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: false,
      tasks: [
        {
          id: "task_1",
          title: "Bathroom",
          instructions: "",
          position: 0,
          checklist: [{ id: "item_1", title: "Tub", position: 0 }],
        },
      ],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Bathroom", personId: "person_ben", personName: "Ben" },
      ],
    });
    const service = createTurnService();
    await expect(
      service.checkTask(actor, "family_1", "family-prayer", {
        taskId: "task_1",
        personId: "person_ben",
        done: true,
      }),
    ).resolves.toMatchObject({ id: "turn_1" });
    expect(upsertTurnTaskChecklistCheck).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ itemId: "item_1", personId: "person_ben", done: true, checkedByPersonId: "person_ada" }),
    );
    expect(upsertTurnTaskCheck).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ taskId: "task_1", personId: "person_ben", done: true }),
    );
  });

  it("lets a parent approve a checklist task the member has not checked", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: true,
      tasks: [
        {
          id: "task_1",
          title: "Toilet",
          instructions: "",
          position: 0,
          checklist: [
            { id: "item_1", title: "Flush", position: 0 },
            { id: "item_2", title: "Wipe", position: 1 },
          ],
        },
      ],
      checklistChecks: [],
      taskChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Toilet", personId: "person_ben", personName: "Ben" },
      ],
    });
    const service = createTurnService();
    await service.reviewTask(actor, "family_1", "family-prayer", {
      taskId: "task_1",
      personId: "person_ben",
      checkedItemIds: ["item_1", "item_2"],
      approved: true,
    });
    expect(upsertTurnTaskChecklistCheck).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ itemId: "item_1", personId: "person_ben", done: true }),
    );
    expect(upsertTurnTaskChecklistCheck).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ itemId: "item_2", personId: "person_ben", done: true }),
    );
    expect(upsertTurnTaskCheck).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ taskId: "task_1", personId: "person_ben", done: true, verified: true }),
    );
  });

  it("rejects marking a checklist task done before every item is checked", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: false,
      tasks: [
        {
          id: "task_1",
          title: "Bathroom",
          instructions: "",
          position: 0,
          checklist: [{ id: "item_1", title: "Tub", position: 0 }],
        },
      ],
      checklistChecks: [],
      currentAssignments: [{ slotId: null, slotName: null, personId: "person_ada", personName: "Ada" }],
    });
    const service = createTurnService();
    await expect(
      service.checkTask(actor, "family_1", "family-prayer", {
        taskId: "task_1",
        personId: "person_ada",
        done: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("unchecks the assignee items a checker left unchecked", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: true,
      tasks: [
        {
          id: "task_1",
          title: "Toilet",
          instructions: "",
          position: 0,
          checklist: [
            { id: "item_1", title: "Flush", position: 0 },
            { id: "item_2", title: "Wipe", position: 1 },
          ],
        },
      ],
      checklistChecks: [
        {
          id: "check_1",
          taskId: "task_1",
          itemId: "item_1",
          roundNumber: 1,
          personId: "person_ben",
          done: true,
          checkedAt: null,
          checkedByPersonId: "person_ben",
          checkedByName: "Ben",
        },
        {
          id: "check_2",
          taskId: "task_1",
          itemId: "item_2",
          roundNumber: 1,
          personId: "person_ben",
          done: true,
          checkedAt: null,
          checkedByPersonId: "person_ben",
          checkedByName: "Ben",
        },
      ],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Toilet", personId: "person_ben", personName: "Ben" },
      ],
    });
    const service = createTurnService();
    await service.reviewTask(actor, "family_1", "family-prayer", {
      taskId: "task_1",
      personId: "person_ben",
      checkedItemIds: ["item_1"],
      approved: false,
    });
    expect(upsertTurnTaskChecklistCheck).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ itemId: "item_2", personId: "person_ben", done: false }),
    );
    expect(upsertTurnTaskChecklistCheck).not.toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ itemId: "item_1", done: false }),
    );
  });

  it("emails other parents when a task is marked ready for check", async () => {
    jest.mocked(emailConfigured).mockReturnValue(true);
    jest.mocked(currentTurnPerson).mockResolvedValue({
      ...person,
      id: "person_ben",
      displayName: "Ben",
      givenName: "Ben",
    });
    jest.mocked(getMembershipForUser).mockResolvedValue({
      ...membership("viewer", "son"),
      personId: "person_ben",
    });
    jest.mocked(listFamilyMembers).mockResolvedValue([
      {
        ...membership("owner", "mother"),
        person: { ...person, email: "ada@example.com" },
      },
      {
        ...membership("editor", "father"),
        id: "mem_3",
        personId: "person_charles",
        person: { ...person, id: "person_charles", displayName: "Charles", givenName: "Charles", email: "charles@example.com" },
      },
      {
        ...membership("viewer", "son"),
        id: "mem_2",
        personId: "person_ben",
        person: { ...person, id: "person_ben", displayName: "Ben", givenName: "Ben", email: "ben@example.com" },
      },
    ]);
    jest.mocked(personContact).mockImplementation(async (_userId, personId) => {
      if (personId === "person_ada") {
        return { name: "Ada", email: "ada@example.com" };
      }
      if (personId === "person_charles") {
        return { name: "Charles", email: "charles@example.com" };
      }
      return { name: "Ben", email: "ben@example.com" };
    });
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      slug: "chores",
      title: "Kid's Hallway",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: true,
      tasks: [{ id: "task_1", title: "Tub", instructions: "", position: 0, checklist: [] }],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Tub", personId: "person_ben", personName: "Ben" },
      ],
    });
    const service = createTurnService();
    await service.checkTask(actor, "family_1", "chores", {
      taskId: "task_1",
      personId: "person_ben",
      done: true,
    });
    expect(clearTurnReadyDismissals).toHaveBeenCalledWith("user_1", "family_1", {
      turnId: "turn_1",
      taskId: "task_1",
      personId: "person_ben",
      roundNumber: 1,
    });
    expect(sendAssignmentReadyEmail).toHaveBeenCalledTimes(2);
    expect(sendAssignmentReadyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ada@example.com",
        assigneeName: "Ben",
        assignmentTitle: "Kid's Hallway",
        taskTitle: "Tub",
      }),
    );
    expect(sendAssignmentReadyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "charles@example.com",
        assigneeName: "Ben",
        taskTitle: "Tub",
      }),
    );
  });

  it("pushes ready-for-check alerts to parents without email", async () => {
    jest.mocked(listFamilyMembers).mockResolvedValue([
      membership("owner"),
      { ...membership("editor", "father"), id: "mem_3", personId: "person_charles" },
      { ...membership("viewer", "son"), id: "mem_2", personId: "person_ben" },
    ]);
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: true,
      tasks: [{ id: "task_1", title: "Tub", instructions: "", position: 0, checklist: [] }],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Tub", personId: "person_ben", personName: "Ben" },
      ],
    });
    await createTurnService().checkTask(actor, "family_1", "family-prayer", {
      taskId: "task_1",
      personId: "person_ben",
      done: true,
    });
    expect(pushReadyAlert).toHaveBeenCalledWith(
      expect.objectContaining({ recipientIds: ["person_charles"], assigneeName: "Ben", taskTitle: "Tub" }),
    );
  });

  it("pushes a due reminder only for the caller that claims it", async () => {
    jest.mocked(pushConfigured).mockReturnValue(true);
    const due = {
      ...turn,
      kind: "responsibility" as const,
      reminderActive: true,
      currentAssignments: [
        { slotId: null, slotName: null, taskId: null, taskTitle: null, personId: "person_ada", personName: "Ada" },
      ],
    };
    jest.mocked(listReminderJobTurns).mockResolvedValue([
      { ...due, assignees: [{ personId: "person_ada", name: "Ada", email: null }] },
    ]);
    jest.mocked(listDueReminderTurns).mockResolvedValue([due]);
    jest.mocked(claimTurnReminderPush).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const service = createTurnService();
    await Promise.all([service.fireDueReminders(), service.fireDueReminders(actor)]);
    expect(listReminderJobTurns).toHaveBeenCalledWith({ includeUnpushed: true });
    expect(pushReminder).toHaveBeenCalledTimes(1);
    expect(pushReminder).toHaveBeenCalledWith(expect.objectContaining({ id: "turn_1" }), ["person_ada"]);

    jest.mocked(claimTurnReminderPush).mockClear();
    jest.mocked(listDueReminderTurns).mockResolvedValue([{ ...due, reminderPushedAt: "2026-12-29T00:00:00.000Z" } as never]);
    await service.fireDueReminders(actor);
    expect(claimTurnReminderPush).not.toHaveBeenCalled();
  });

  it("does not email parents when undoing ready for check", async () => {
    jest.mocked(emailConfigured).mockReturnValue(true);
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: true,
      tasks: [{ id: "task_1", title: "Tub", instructions: "", position: 0, checklist: [] }],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Tub", personId: "person_ada", personName: "Ada" },
      ],
    });
    const service = createTurnService();
    await service.checkTask(actor, "family_1", "family-prayer", {
      taskId: "task_1",
      personId: "person_ada",
      done: false,
    });
    expect(sendAssignmentReadyEmail).not.toHaveBeenCalled();
    expect(clearTurnReadyDismissals).not.toHaveBeenCalled();
  });

  it("lets a parent dismiss a ready-for-check alert", async () => {
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      slug: "chores",
      requiresCheck: true,
    });
    const service = createTurnService();
    await expect(
      service.dismissReadyAlert(actor, "family_1", "chores", { taskId: "task_1", personId: "person_ben" }),
    ).resolves.toEqual([]);
    expect(dismissTurnReadyAlert).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({
        turnId: "turn_1",
        taskId: "task_1",
        personId: "person_ben",
        dismissedByPersonId: "person_ada",
      }),
    );
  });

  it("rejects a viewer checking someone else's task", async () => {
    jest.mocked(getMembershipForUser).mockResolvedValue(membership("viewer"));
    jest.mocked(getTurnForUser).mockResolvedValue({
      ...turn,
      kind: "responsibility",
      trackCompletion: true,
      trackIfDone: true,
      requiresCheck: false,
      tasks: [{ id: "task_1", title: "Toilet", instructions: "", position: 0, checklist: [] }],
      checklistChecks: [],
      currentAssignments: [
        { slotId: null, slotName: null, taskId: "task_1", taskTitle: "Toilet", personId: "person_ben", personName: "Ben" },
      ],
    });
    const service = createTurnService();
    await expect(
      service.checkTask(actor, "family_1", "family-prayer", {
        taskId: "task_1",
        personId: "person_ben",
        done: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
