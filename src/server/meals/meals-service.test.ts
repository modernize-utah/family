import type { Actor } from "@/server/auth/actor";
import { createMealsService } from "@/server/meals/meals-service";
import { ForbiddenError, ValidationError } from "@/server/tenancy/errors";
import { findFamilyForUser, getFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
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

jest.mock("../db/family-records", () => ({
  findFamilyForUser: jest.fn(),
  getFamilyForUser: jest.fn(),
  getMembershipForUser: jest.fn(),
  listFamilyMembers: jest.fn(),
}));

jest.mock("../db/meal-records", () => ({
  createMealForUser: jest.fn(),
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
    jest.clearAllMocks();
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
});
