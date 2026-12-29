import type { Actor } from "@/server/auth/actor";
import { createMealsService } from "@/server/meals/meals-service";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";
import { getDefaultFamilyForUser, findFamilyForUser, getFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import {
  createMealForUser,
  createMealRuleSetForUser,
  currentMealPerson,
  getMealForUser,
  getMealRuleSetForUser,
  listMealRuleSetGrantsForUser,
  listMealRuleSetsForUser,
  updateMealForUser,
  updateMealRuleSetForUser,
  upsertMealPlanForUser,
} from "@/server/db/meal-records";
import * as records from "@/server/db/meal-records";
import { loadVisibleRecipeTitles } from "@/server/recipes/access";

import { pushMealRequest } from "@/server/push/events";

jest.mock("../push/events", () => ({ pushMealRequest: jest.fn() }));
jest.mock("../recipes/access", () => ({ loadVisibleRecipeTitles: jest.fn() }));

jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(),
  getFamilyForUser: jest.fn(),
  getDefaultFamilyForUser: jest.fn(),
  getMembershipForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
}));

jest.mock("../db/meal-records", () => ({
  createMealForUser: jest.fn(),
  createMealPrepItemForUser: jest.fn(),
  createMealRequestForUser: jest.fn(),
  deleteMealPrepItemForUser: jest.fn(),
  findMealRequestForUser: jest.fn(),
  getMealPrepItemForUser: jest.fn(),
  listActiveMealRequestsForUser: jest.fn(),
  listMealPrepItemsForUser: jest.fn(),
  listOpenMealRequestsForPerson: jest.fn(),
  updateMealPrepItemForUser: jest.fn(),
  updateOpenMealRequestForUser: jest.fn(),
  createMealRuleSetForUser: jest.fn(),
  currentMealPerson: jest.fn(),
  deleteMealForUser: jest.fn(),
  deleteMealPlanForUser: jest.fn(),
  deleteMealRuleSetForUser: jest.fn(),
  getMealForUser: jest.fn(),
  getMealRuleSetForUser: jest.fn(),
  grantMealRuleSetForUser: jest.fn(),
  listMealPlansForUser: jest.fn(),
  listMealRuleSetGrantsForUser: jest.fn(),
  listMealRuleSetsForUser: jest.fn(),
  listMealsForUser: jest.fn(),
  revokeMealRuleSetGrantForUser: jest.fn(),
  updateMealForUser: jest.fn(),
  updateMealRuleSetForUser: jest.fn(),
  upsertMealPlanForUser: jest.fn(),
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

const weekday = {
  id: "mrset_weekday",
  familyId: "family_1",
  name: "Weekday",
  isDefault: true,
  daysOfWeek: [1, 2, 3, 4, 5],
  requiresPermission: false,
  birthdayOnly: false,
  instructions: "Include a protein and a vegetable.\nNo dessert.",
};

const pendingMeal = {
  id: "meal_tacos",
  familyId: "family_1",
  name: "Tacos",
  status: "pending" as const,
  ruleSetId: "mrset_weekday",
  createdByPersonId: "person_child",
  createdByName: "Kid",
  acceptedByPersonId: null,
  acceptedAt: null,
  items: [
    { id: "i1", mealId: "meal_tacos", name: "Beef" },
    { id: "i2", mealId: "meal_tacos", name: "Lettuce" },
  ],
  createdAt: "2026-12-28T00:00:00.000Z",
  updatedAt: "2026-12-28T00:00:00.000Z",
};

function membership(kinship: string, personId: string) {
  return {
    id: `mem_${personId}`,
    familyId: "family_1",
    personId,
    kinship,
    accessRole: "viewer",
    invitedByUserId: null,
    pendingInvite: false,
    person: { id: personId, birthDate: null },
  };
}

describe("meals service", () => {
  const service = createMealsService();

  beforeEach(() => {
    jest.resetAllMocks();
    (records.listMealPlansForUser as jest.Mock).mockResolvedValue([]);
    (records.listMealPrepItemsForUser as jest.Mock).mockResolvedValue([]);
    (records.listActiveMealRequestsForUser as jest.Mock).mockResolvedValue([]);
    (records.listOpenMealRequestsForPerson as jest.Mock).mockResolvedValue([]);
    (records.findMealRequestForUser as jest.Mock).mockResolvedValue(null);
    (records.updateOpenMealRequestForUser as jest.Mock).mockResolvedValue(true);
    (findFamilyForUser as jest.Mock).mockResolvedValue(family);
    (getFamilyForUser as jest.Mock).mockResolvedValue(family);
    (listMealRuleSetsForUser as jest.Mock).mockResolvedValue([weekday]);
    (listFamilyMembers as jest.Mock).mockResolvedValue([]);
    (listMealRuleSetGrantsForUser as jest.Mock).mockResolvedValue([]);
  });

  it("does not let a child accept a suggestion", async () => {
    (getMembershipForUser as jest.Mock).mockResolvedValue(membership("daughter", "person_child"));
    (currentMealPerson as jest.Mock).mockResolvedValue({ id: "person_child" });
    await expect(service.acceptMeal(actor, "family_1", "meal_tacos")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets a parent accept a pending meal into the catalog", async () => {
    (getMembershipForUser as jest.Mock).mockResolvedValue(membership("mother", "person_mom"));
    (currentMealPerson as jest.Mock).mockResolvedValue({ id: "person_mom" });
    (getMealForUser as jest.Mock).mockResolvedValue(pendingMeal);
    (updateMealForUser as jest.Mock).mockResolvedValue({ ...pendingMeal, status: "accepted" });
    await expect(service.acceptMeal(actor, "family_1", "meal_tacos")).resolves.toMatchObject({ status: "accepted" });
    expect(updateMealForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      "meal_tacos",
      expect.objectContaining({ status: "accepted", acceptedByPersonId: "person_mom" }),
    );
  });

  it("plans any catalog meal under an available rule set", async () => {
    (getMembershipForUser as jest.Mock).mockResolvedValue(membership("mother", "person_mom"));
    (getMealForUser as jest.Mock).mockResolvedValue({
      ...pendingMeal,
      status: "accepted",
      items: [{ id: "i1", mealId: "meal_tacos", name: "Cake" }],
    });
    const plan = { date: "2026-12-28", slot: "dinner", mealId: "meal_tacos", ruleSetId: "mrset_weekday" };
    await service.setPlan(actor, "family_1", plan);
    expect(upsertMealPlanForUser).toHaveBeenCalledWith("user_1", "family_1", expect.objectContaining(plan));

    await expect(service.setPlan(actor, "family_1", { ...plan, date: "2026-12-27" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("saves plain text instructions and keeps them when an update omits them", async () => {
    (getMembershipForUser as jest.Mock).mockResolvedValue(membership("mother", "person_mom"));
    await service.createRuleSet(actor, "family_1", { name: "Weekend", instructions: "  Have fun.\nNo soda.  " });
    expect(createMealRuleSetForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ instructions: "Have fun.\nNo soda." }),
    );

    (getMealRuleSetForUser as jest.Mock).mockResolvedValue(weekday);
    (updateMealRuleSetForUser as jest.Mock).mockResolvedValue(weekday);
    await service.updateRuleSet(actor, "family_1", weekday.id, { name: "School nights" });
    expect(updateMealRuleSetForUser).toHaveBeenLastCalledWith(
      "user_1",
      "family_1",
      weekday.id,
      expect.objectContaining({ instructions: weekday.instructions }),
    );
    await service.updateRuleSet(actor, "family_1", weekday.id, { name: "Weekday", instructions: "" });
    expect(updateMealRuleSetForUser).toHaveBeenLastCalledWith(
      "user_1",
      "family_1",
      weekday.id,
      expect.objectContaining({ instructions: "" }),
    );
    await expect(
      service.createRuleSet(actor, "family_1", { name: "Long", instructions: "a".repeat(4001) }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("creates a member suggestion as pending under the default rule set", async () => {
    (getMembershipForUser as jest.Mock).mockResolvedValue(membership("son", "person_child"));
    (currentMealPerson as jest.Mock).mockResolvedValue({ id: "person_child" });
    (createMealForUser as jest.Mock).mockImplementation(async (_userId, _familyId, input) => ({
      ...pendingMeal,
      ...input,
    }));
    await service.createMeal(actor, "family_1", {
      name: "Tacos",
      items: pendingMeal.items,
      submit: true,
    });
    expect(createMealForUser).toHaveBeenCalledWith(
      "user_1",
      "family_1",
      expect.objectContaining({ status: "pending", ruleSetId: "mrset_weekday" }),
    );
  });

  function signIn(kinship: "mother" | "son") {
    const personId = kinship === "mother" ? "person_mom" : "person_child";
    (getMembershipForUser as jest.Mock).mockResolvedValue(membership(kinship, personId));
    (currentMealPerson as jest.Mock).mockResolvedValue({ id: personId });
  }
  const mock = (fn: unknown) => fn as jest.Mock;

  describe("prep items", () => {
    const calendar = { createEvent: jest.fn(), updateEvent: jest.fn(), deleteEvent: jest.fn() };
    const withCalendar = createMealsService({ calendar });
    const input = { date: "2026-12-29", kind: "prep", title: "Thaw beef", dueDate: "2026-12-28", time: "20:00", timeZone: "America/Denver" };
    const stored = { ...input, id: "mprep_1", familyId: "family_1", calendarEventId: "event_1", createdByPersonId: "person_mom" };

    beforeEach(() => {
      signIn("mother");
      calendar.createEvent.mockResolvedValue({ id: "event_1" });
      mock(records.getMealPrepItemForUser).mockResolvedValue(stored);
      mock(records.updateMealPrepItemForUser).mockResolvedValue(stored);
    });

    it("creates a 30 minute calendar event and links it", async () => {
      await withCalendar.createPrepItem(actor, "family_1", { ...input, addToCalendar: true, destination: "family" });
      expect(calendar.createEvent).toHaveBeenCalledWith(
        actor,
        "family_1",
        expect.objectContaining({
          title: "Thaw beef",
          startsAt: "2026-12-29T03:00:00.000Z",
          endsAt: "2026-12-29T03:30:00.000Z",
          destination: "family",
        }),
      );
      expect(records.createMealPrepItemForUser).toHaveBeenCalledWith(
        "user_1",
        "family_1",
        expect.objectContaining({ date: "2026-12-29", dueDate: "2026-12-28", calendarEventId: "event_1" }),
      );
    });

    it("saves untimed items and refuses to put them on the calendar", async () => {
      await withCalendar.createPrepItem(actor, "family_1", { date: "2026-12-29", kind: "need", title: "Tortillas" });
      expect(records.createMealPrepItemForUser).toHaveBeenCalledWith(
        "user_1",
        "family_1",
        expect.objectContaining({ dueDate: "2026-12-29", time: null, calendarEventId: null }),
      );
      await expect(
        withCalendar.createPrepItem(actor, "family_1", { ...input, time: null, addToCalendar: true }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(calendar.createEvent).not.toHaveBeenCalled();
    });

    it("keeps the linked event in sync", async () => {
      await withCalendar.updatePrepItem(actor, "family_1", "mprep_1", { ...input, time: "21:00" });
      expect(calendar.updateEvent).toHaveBeenCalledWith(
        actor,
        "family_1",
        "event_1",
        expect.objectContaining({ startsAt: "2026-12-29T04:00:00.000Z" }),
      );
      await withCalendar.updatePrepItem(actor, "family_1", "mprep_1", { ...input, addToCalendar: false });
      expect(calendar.deleteEvent).toHaveBeenCalledTimes(1);
      await withCalendar.deletePrepItem(actor, "family_1", "mprep_1");
      expect(calendar.deleteEvent).toHaveBeenCalledTimes(2);
      expect(records.deleteMealPrepItemForUser).toHaveBeenCalledWith("user_1", "family_1", "mprep_1");
    });

    it("does not let a child manage prep items", async () => {
      signIn("son");
      await expect(withCalendar.createPrepItem(actor, "family_1", input)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(withCalendar.deletePrepItem(actor, "family_1", "mprep_1")).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("suggestion requests", () => {
    const request = {
      id: "mreq_1",
      familyId: "family_1",
      requestedByPersonId: "person_mom",
      requestedOfPersonId: "person_child",
      date: "2026-12-29",
      status: "open",
      mealId: null,
    };
    const fulfilled = { ...request, status: "fulfilled", mealId: "meal_tacos" };

    beforeEach(() => {
      mock(listFamilyMembers).mockResolvedValue([membership("mother", "person_mom"), membership("son", "person_child")]);
    });

    it("only lets a parent request from another member", async () => {
      signIn("son");
      await expect(service.createRequest(actor, "family_1", { personId: "person_mom" })).rejects.toBeInstanceOf(ForbiddenError);
      signIn("mother");
      await expect(service.createRequest(actor, "family_1", { personId: "person_mom" })).rejects.toBeInstanceOf(ValidationError);
      mock(records.createMealRequestForUser).mockResolvedValueOnce(request);
      await service.createRequest(actor, "family_1", { personId: "person_child", date: "2026-12-29", note: " Pick one " });
      expect(pushMealRequest).toHaveBeenCalledWith(request);
      expect(records.createMealRequestForUser).toHaveBeenCalledWith("user_1", "family_1", {
        requestedByPersonId: "person_mom",
        requestedOfPersonId: "person_child",
        date: "2026-12-29",
        note: "Pick one",
      });
    });

    it("closes the request when the member submits a suggestion", async () => {
      signIn("son");
      mock(getDefaultFamilyForUser).mockResolvedValue(family);
      mock(records.listOpenMealRequestsForPerson).mockResolvedValue([request]);
      await expect(service.listMyRequests(actor)).resolves.toEqual([request]);
      mock(records.findMealRequestForUser).mockResolvedValue(request);
      mock(createMealForUser).mockResolvedValue(pendingMeal);
      await service.createMeal(actor, "family_1", { name: "Tacos", items: pendingMeal.items, submit: true, requestId: "mreq_1" });
      expect(records.updateOpenMealRequestForUser).toHaveBeenCalledWith("user_1", "family_1", "mreq_1", {
        status: "fulfilled",
        mealId: "meal_tacos",
      });
    });

    it("lets the member decline and a parent cancel", async () => {
      mock(records.findMealRequestForUser).mockResolvedValue(request);
      signIn("son");
      await expect(service.cancelRequest(actor, "family_1", "mreq_1")).rejects.toBeInstanceOf(ForbiddenError);
      await service.declineRequest(actor, "family_1", "mreq_1");
      signIn("mother");
      await expect(service.declineRequest(actor, "family_1", "mreq_1")).rejects.toBeInstanceOf(ForbiddenError);
      await service.cancelRequest(actor, "family_1", "mreq_1");
      expect(mock(records.updateOpenMealRequestForUser).mock.calls.map((call) => call[3].status)).toEqual(["declined", "cancelled"]);
    });

    it("plans an accepted suggestion only when the requested day is open", async () => {
      signIn("mother");
      mock(getMealForUser).mockResolvedValue(pendingMeal);
      mock(updateMealForUser).mockResolvedValue({ ...pendingMeal, status: "accepted", acceptedByPersonId: "person_mom" });
      mock(records.findMealRequestForUser).mockResolvedValue(fulfilled);
      await service.acceptMeal(actor, "family_1", "meal_tacos");
      expect(upsertMealPlanForUser).toHaveBeenCalledWith(
        "user_1",
        "family_1",
        expect.objectContaining({ date: "2026-12-29", slot: "dinner", mealId: "meal_tacos", ruleSetId: "mrset_weekday" }),
      );
      mock(upsertMealPlanForUser).mockClear();
      mock(records.listMealPlansForUser).mockResolvedValue([{ slot: "dinner" }]);
      await service.acceptMeal(actor, "family_1", "meal_tacos");
      expect(upsertMealPlanForUser).not.toHaveBeenCalled();
    });

    it("returns visible avatars and only the viewer's own requests", async () => {
      signIn("son");
      mock(records.listMealsForUser).mockResolvedValue([{ ...pendingMeal, status: "accepted" }]);
      mock(records.listActiveMealRequestsForUser).mockResolvedValue([request, { ...request, id: "mreq_2", requestedOfPersonId: "other" }]);
      const fields = {
        visibleImages: jest.fn().mockResolvedValue(new Map([["person_child", "https://img/kid.png"]])),
        profileColors: jest.fn().mockResolvedValue(new Map([["person_child", "#2563eb"]])),
      };
      const overview = await createMealsService({ fields }).overview(actor, "family_1", { from: "2026-12-28", to: "2027-01-03" });
      expect(overview.meals[0]?.createdByImage).toBe("https://img/kid.png");
      expect(overview.meals[0]?.createdByColor).toBe("#2563eb");
      expect(overview.requests).toEqual([request]);
    });
  });

  describe("recipe links", () => {
    const linked = { ...pendingMeal, items: [{ id: "i1", mealId: "meal_tacos", name: "Beef", recipeId: "r1" }] };
    const kept = [{ name: "Beef", recipeId: "r1" }];

    beforeEach(() => {
      (getMembershipForUser as jest.Mock).mockResolvedValue(membership("mother", "person_mom"));
      (currentMealPerson as jest.Mock).mockResolvedValue({ id: "person_mom" });
      (getMealForUser as jest.Mock).mockResolvedValue(linked);
      (updateMealForUser as jest.Mock).mockResolvedValue(linked);
      (createMealForUser as jest.Mock).mockResolvedValue(linked);
      (loadVisibleRecipeTitles as jest.Mock).mockResolvedValue(new Map([["r1", "Beef"]]));
    });

    it("saves visible links and rejects others", async () => {
      await service.createMeal(actor, "family_1", { name: "Tacos", items: kept });
      expect(createMealForUser).toHaveBeenCalledWith("user_1", "family_1", expect.objectContaining({ items: kept }));
      await expect(
        service.createMeal(actor, "family_1", { name: "Tacos", items: [{ name: "X", recipeId: "r2" }] }),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("keeps links through accept, reject, submit, and edit", async () => {
      await service.acceptMeal(actor, "family_1", "meal_tacos");
      await service.rejectMeal(actor, "family_1", "meal_tacos");
      await service.submitMeal(actor, "family_1", "meal_tacos");
      await service.updateMeal(actor, "family_1", "meal_tacos", { name: "New" });
      expect(updateMealForUser).toHaveBeenCalledTimes(4);
      for (const call of (updateMealForUser as jest.Mock).mock.calls) {
        expect(call[3].items).toEqual(kept);
      }
    });

    it("hides links to recipes that are no longer shared but keeps them stored", async () => {
      (loadVisibleRecipeTitles as jest.Mock).mockResolvedValue(new Map());
      (records.listMealsForUser as jest.Mock).mockResolvedValue([linked]);
      const overview = await service.overview(actor, "family_1", { from: "2026-12-28", to: "2027-01-03" });
      expect(overview.meals[0]?.items[0]).toEqual({ id: "i1", mealId: "meal_tacos", name: "Beef" });
      await service.updateMeal(actor, "family_1", "meal_tacos", { name: "Tacos", items: [{ name: "Beef" }] });
      expect((updateMealForUser as jest.Mock).mock.calls[0][3].items).toEqual(kept);
    });
  });
});
