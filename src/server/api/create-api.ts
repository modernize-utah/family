import { Hono } from "hono";
import { z } from "zod";
import { apiError } from "@/server/api/errors";
import { ATTACHMENTS_PER_MESSAGE } from "@/lib/agent-attachments";
import { registerMessageAttachmentRoutes } from "@/server/api/message-attachment-routes";
import { registerDashboardRoutes } from "@/server/api/dashboard-routes";
import { registerPaletteRoutes } from "@/server/api/palette-routes";
import type { PaletteService } from "@/server/palette/palette-service";
import type { DashboardService } from "@/server/dashboard/dashboard-service";
import type { WeatherService } from "@/server/dashboard/weather-service";
import { registerFavoritesRoutes } from "@/server/api/favorites-routes";
import { registerMemberInfoRoutes } from "@/server/api/member-info-routes";
import type { MemberInfoService } from "@/server/member-info/member-info-service";
import { registerInterestsRoutes } from "@/server/api/interests-routes";
import { registerNotesRoutes } from "@/server/api/notes-routes";
import { registerGamesRoutes } from "@/server/api/games-routes";
import type { GamesService } from "@/server/games/games-service";
import type { KnowMeService } from "@/server/games/know-me-service";
import type { FitwordService } from "@/server/games/fitword-service";
import type { YahtzeeService } from "@/server/games/yahtzee-service";
import { registerMilestonesRoutes } from "@/server/api/milestones-routes";
import { registerContactsRoutes } from "@/server/api/contacts-routes";
import { registerExtendedFamilyRoutes } from "@/server/api/extended-family-routes";
import { registerPedigreeRoutes } from "@/server/api/pedigree-routes";
import type { PedigreeService } from "@/server/pedigree/pedigree-service";
import { registerContactTransferRoutes } from "@/server/api/contact-transfer-routes";
import type { ContactTransferService } from "@/server/contacts-transfer/service";
import type { ExtendedFamilyService } from "@/server/extended-family/extended-family-service";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import type { InterestsService } from "@/server/interests/interests-service";
import type { MilestonesService } from "@/server/milestones/milestones-service";
import type { ContactsService } from "@/server/contacts/contacts-service";
import { registerRecipesRoutes } from "@/server/api/recipes-routes";
import type { RecipesService } from "@/server/recipes/recipes-service";
import type { Actor } from "@/server/auth/actor";
import { isProxying } from "@/server/auth/actor";
import { cookieMutationAllowed } from "@/server/auth/origin";
import { actingPersonCookie } from "@/server/auth/proxy-cookie";
import type { ChatService } from "@/server/chat/chat-service";
import type { FamilyService } from "@/server/family/family-service";
import type { ProxyService } from "@/server/family/proxy-service";
import type { NotesService } from "@/server/notes/notes-service";
import type { ProfileService } from "@/server/profile/profile-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import type { TurnService } from "@/server/turns/turn-service";
import type { CalendarService } from "@/server/calendar/calendar-service";
import { planCalendarExport } from "@/server/calendar/export";
import type { TasksService } from "@/server/tasks/tasks-service";
import type { CanvasService } from "@/server/canvas/canvas-service";
import type { MealsService } from "@/server/meals/meals-service";
import { unlockCookie } from "@/server/privacy/unlock";

type ApiEnv = {
  Variables: {
    actor: Actor;
  };
};

const profileInput = z.object({
  givenName: z.string().optional(),
  middleName: z.string().optional(),
  familyName: z.string().optional(),
  suffix: z.string().optional(),
  maidenName: z.string().optional(),
  preferredName: z.string().optional(),
  familyTitle: z.string().optional(),
  profileColor: z.string().nullable().optional(),
  displayName: z.string().optional(),
  bio: z.string().optional(),
  birthDate: z.string().nullable().optional(),
  sex: z.string().nullable().optional(),
  phone: z.string().optional(),
  altEmail: z.string().optional(),
  slug: z.string().optional(),
  image: z.string().nullable().optional(),
});

const familyInput = z.object({
  name: z.string(),
  description: z.string().optional(),
  slug: z.string().optional(),
});

const familyPatch = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  slug: z.string().optional(),
});

const mealRuleSetInput = z.object({
  name: z.string(),
  isDefault: z.boolean().optional(),
  daysOfWeek: z.array(z.number().int()).optional(),
  requiresPermission: z.boolean().optional(),
  birthdayOnly: z.boolean().optional(),
  instructions: z.string().optional(),
});

const mealInput = z.object({
  name: z.string(),
  ruleSetId: z.string().nullable().optional(),
  items: z.array(z.object({ name: z.string(), recipeId: z.string().max(200).nullable().optional() })).optional(),
  submit: z.boolean().optional(),
  requestId: z.string().nullable().optional(),
});

const mealPrepItemInput = z.object({
  date: z.string(),
  kind: z.string(),
  title: z.string(),
  dueDate: z.string().optional(),
  time: z.string().nullable().optional(),
  timeZone: z.string().optional(),
  addToCalendar: z.boolean().optional(),
  destination: z.enum(["personal", "family"]).optional(),
});

const mealRequestInput = z.object({
  personId: z.string(),
  date: z.string().nullable().optional(),
  note: z.string().optional(),
});

const mealPlanInput = z.object({
  date: z.string(),
  slot: z.string(),
  mealId: z.string(),
  ruleSetId: z.string().nullable().optional(),
});

const mealGrantInput = z.object({
  date: z.string(),
});

const memberInput = z.object({
  givenName: z.string(),
  middleName: z.string().optional(),
  familyName: z.string().default(""),
  suffix: z.string().optional(),
  maidenName: z.string().optional(),
  email: z.string().nullable().optional(),
  altEmail: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  kinship: z.string(),
  accessRole: z.string().optional(),
  birthDate: z.string().nullable().optional(),
  sex: z.string().nullable().optional(),
  slug: z.string().optional(),
  username: z.string().nullable().optional(),
  password: z.string().nullable().optional(),
  allowOauth: z.boolean().optional(),
});

const childAccountInput = z.object({
  username: z.string().optional(),
  password: z.string(),
  email: z.string().nullable().optional(),
  allowOauth: z.boolean().optional(),
});

const childPasswordInput = z.object({
  password: z.string(),
});

const childSignInInput = z.object({
  username: z.string().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().optional(),
});

const memberPatch = z.object({
  kinship: z.string().optional(),
  accessRole: z.string().optional(),
  givenName: z.string().optional(),
  middleName: z.string().optional(),
  familyName: z.string().optional(),
  suffix: z.string().optional(),
  maidenName: z.string().optional(),
  preferredName: z.string().optional(),
  familyTitle: z.string().optional(),
  slug: z.string().optional(),
  altEmail: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  birthDate: z.string().nullable().optional(),
  sex: z.string().nullable().optional(),
});

const messageInput = z.object({
  body: z.string().default(""),
  attachmentIds: z.array(z.string().min(1).max(64)).max(ATTACHMENTS_PER_MESSAGE).optional(),
});

const dmInput = z.object({
  personId: z.string(),
});

const threadInput = z.object({
  personIds: z.array(z.string()).min(1),
});

const connectionInviteInput = z.object({
  email: z.string().optional(),
  familySlug: z.string().optional(),
  relationship: z.string(),
});

const startOwnFamilyInput = z.object({
  name: z.string(),
  description: z.string().optional(),
  slug: z.string().optional(),
});

const turnTaskInput = z.object({
  title: z.string(),
  instructions: z.string().optional(),
  checklist: z.array(z.string()).optional(),
});

const turnInput = z.object({
  title: z.string(),
  description: z.string().optional(),
  interval: z.string().optional(),
  intervalLabel: z.string().optional(),
  weekday: z.number().int().nullable().optional(),
  whenValue: z.number().int().nullable().optional(),
  nextDate: z.string().nullable().optional(),
  trackCompletion: z.boolean().optional(),
  trackIfDone: z.boolean().optional(),
  requiresCheck: z.boolean().optional(),
  kind: z.enum(["turn", "responsibility"]).optional(),
  rotate: z.boolean().optional(),
  participantPersonIds: z.array(z.string()),
  slotNames: z.array(z.string()).optional(),
  taskTitles: z.array(z.string()).optional(),
  tasks: z.array(turnTaskInput).optional(),
  deadline: z.string().nullable().optional(),
  timeZone: z.string().optional(),
  priority: z.string().optional(),
  tags: z.array(z.string()).optional(),
  reminderBeforeMinutes: z.number().int().nullable().optional(),
});

const turnPatch = turnInput.omit({ kind: true }).partial();

const turnSkipInput = z.object({
  personId: z.string(),
});

const turnGotoInput = z.object({
  personId: z.string(),
});

const turnCompletionInput = z.object({
  slotId: z.string().nullable().optional(),
  personId: z.string(),
  done: z.boolean(),
  completedOn: z.string().nullable().optional(),
  checkedByPersonId: z.string().nullable().optional(),
  verified: z.boolean().optional(),
});

const turnTaskCheckInput = z.object({
  taskId: z.string(),
  personId: z.string(),
  done: z.boolean(),
  verified: z.boolean().optional(),
});

const turnTaskChecklistCheckInput = z.object({
  itemId: z.string(),
  personId: z.string(),
  done: z.boolean(),
});

const turnReadyAlertDismissInput = z.object({
  taskId: z.string().nullable().optional(),
  personId: z.string(),
});

const turnTaskReviewInput = z.object({
  taskId: z.string(),
  personId: z.string(),
  checkedItemIds: z.array(z.string()),
  approved: z.boolean(),
});

const turnCommentInput = z.object({
  body: z.string(),
  notifyEmail: z.boolean().optional(),
});

const proxyInput = z.object({
  personId: z.string(),
  pincode: z.string(),
});

async function readJson(c: { req: { json: () => Promise<unknown> } }) {
  return c.req.json().catch(() => null);
}

function handleError(error: unknown) {
  const mapped = apiError(error);
  if (mapped) {
    return mapped;
  }
  throw error;
}

export function createApi(deps: {
  authenticate: (request: Request) => Promise<Actor | null>;
  notes: NotesService;
  games?: GamesService;
  knowMe?: KnowMeService;
  fitword?: FitwordService;
  yahtzee?: YahtzeeService;
  profiles?: ProfileService;
  families?: FamilyService;
  chat?: ChatService;
  proxy?: ProxyService;
  fields?: FieldsService;
  favorites?: FavoritesService;
  interests?: InterestsService;
  milestones?: MilestonesService;
  memberInfo?: MemberInfoService;
  contacts?: ContactsService;
  extendedFamily?: ExtendedFamilyService;
  pedigree?: PedigreeService;
  contactTransfer?: ContactTransferService;
  recipes?: RecipesService;
  turns?: TurnService;
  calendar?: CalendarService;
  canvas?: CanvasService;
  tasks?: TasksService;
  meals?: MealsService;
  dashboard?: DashboardService;
  palette?: PaletteService;
  weather?: WeatherService;
  issueToken?: (actor: Actor) => Promise<{ token: string; tokenType: string; expiresIn: number }>;
  listKeys?: (actor: Actor) => Promise<unknown>;
  createKey?: (actor: Actor, name: string) => Promise<unknown>;
}) {
  const app = new Hono<ApiEnv>().basePath("/api/v1");

  app.onError((error, c) => {
    const mapped = apiError(error);
    if (mapped) {
      return c.json(mapped.body, mapped.status);
    }
    console.error(error);
    return c.json({ error: "The server could not finish that request" }, 500);
  });

  app.use("*", async (c, next) => {
    const actor = await deps.authenticate(c.req.raw);
    if (!actor) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (actor.method === "session" && !cookieMutationAllowed(c.req.raw)) {
      return c.json({ error: "forbidden" }, 403);
    }
    c.set("actor", actor);
    await next();
  });

  registerNotesRoutes(app, deps.notes);
  registerGamesRoutes(app, deps.games, deps.knowMe, deps.fitword, deps.yahtzee);

  app.get("/me", async (c) => {
    if (!deps.profiles) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      const actor = c.get("actor");
      const me = await deps.profiles.me(actor);
      const proxy = deps.proxy ? await deps.proxy.state(actor) : { active: false, actingPerson: null, targets: [] };
      const isAppAdmin = deps.canvas ? await deps.canvas.isAppAdmin(actor) : false;
      return c.json({ ...me, proxy, isAppAdmin });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/proxy", async (c) => {
    if (!deps.proxy) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ proxy: await deps.proxy.state(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/proxy", async (c) => {
    if (!deps.proxy) {
      return c.json({ error: "not found" }, 404);
    }
    const actor = c.get("actor");
    if (actor.method !== "session") {
      return c.json({ error: "forbidden" }, 403);
    }
    const parsed = proxyInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const child = await deps.proxy.start(actor, parsed.data.personId, {
        pincode: parsed.data.pincode,
      });
      c.header("Set-Cookie", actingPersonCookie(child.id));
      return c.json({ proxy: { active: true, actingPerson: child } });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/proxy", async (c) => {
    if (!deps.proxy) {
      return c.json({ error: "not found" }, 404);
    }
    if (c.get("actor").method !== "session") {
      return c.json({ error: "forbidden" }, 403);
    }
    c.header("Set-Cookie", actingPersonCookie(null));
    return c.json({ proxy: { active: false, actingPerson: null } });
  });

  app.get("/profile", async (c) => {
    if (!deps.profiles) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ profile: await deps.profiles.get(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/profile", async (c) => {
    if (!deps.profiles) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = profileInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ profile: await deps.profiles.update(c.get("actor"), parsed.data) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/profile/avatar", async (c) => {
    if (!deps.profiles) {
      return c.json({ error: "not found" }, 404);
    }
    const body = await c.req.parseBody().catch(() => null);
    const file = body && typeof body === "object" ? body.file : null;
    if (!(file instanceof File)) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ profile: await deps.profiles.uploadAvatar(c.get("actor"), file) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/profile/avatar", async (c) => {
    if (!deps.profiles) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ profile: await deps.profiles.deleteAvatar(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/profile/complete", async (c) => {
    if (!deps.profiles) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = profileInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ profile: await deps.profiles.complete(c.get("actor"), parsed.data) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ families: await deps.families.list(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/default", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ family: await deps.families.getDefault(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = familyInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ family: await deps.families.create(c.get("actor"), parsed.data) }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/start-own", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = startOwnFamilyInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ family: await deps.families.startOwnFamily(c.get("actor"), parsed.data) }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/default", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ family: await deps.families.setDefault(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ family: await deps.families.get(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = familyPatch.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        family: await deps.families.update(c.get("actor"), c.req.param("familyId"), parsed.data),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.families.remove(c.get("actor"), c.req.param("familyId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/members", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ members: await deps.families.listMembers(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/members", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = memberInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(
        { member: await deps.families.addMember(c.get("actor"), c.req.param("familyId"), parsed.data) },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/members/:personId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        member: await deps.families.getMember(c.get("actor"), c.req.param("familyId"), c.req.param("personId")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/members/:personId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = memberPatch.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        member: await deps.families.updateMember(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("personId"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/members/:personId/account", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = childAccountInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(
        {
          member: await deps.families.createChildAccount(
            c.get("actor"),
            c.req.param("familyId"),
            c.req.param("personId"),
            parsed.data,
          ),
        },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/families/:familyId/members/:personId/password", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = childPasswordInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        member: await deps.families.setChildPassword(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("personId"),
          parsed.data.password,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/members/:personId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.families.removeMember(c.get("actor"), c.req.param("familyId"), c.req.param("personId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/invites", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ invites: await deps.families.listInvites(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/members/:personId/invite", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.families.resendInvite(c.get("actor"), c.req.param("familyId"), c.req.param("personId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/invites/:inviteId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.families.revokeInvite(c.get("actor"), c.req.param("familyId"), c.req.param("inviteId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/messages/people", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ people: await deps.families.listMessageablePeople(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/connections", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        connections: await deps.families.listConnections(c.get("actor"), c.req.param("familyId")),
        invites: await deps.families.listConnectionInvites(c.get("actor"), c.req.param("familyId")).catch(() => []),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/connections", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = connectionInviteInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(
        { connection: await deps.families.inviteConnection(c.get("actor"), c.req.param("familyId"), parsed.data) },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/connections/:connectionId/accept", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ connection: await deps.families.acceptConnection(c.get("actor"), c.req.param("connectionId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/connections/:connectionId/decline", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.families.declineConnection(c.get("actor"), c.req.param("connectionId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/tree", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    const depth = Number(c.req.query("depth") ?? "1");
    try {
      return c.json({
        tree: await deps.families.tree(c.get("actor"), c.req.param("familyId"), Number.isFinite(depth) ? depth : 1),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/people/:personId", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(
        await deps.families.getPerson(c.get("actor"), c.req.param("personId"), c.req.raw.headers.get("cookie")),
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/people/:personId/families", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ families: await deps.families.listPersonFamilies(c.get("actor"), c.req.param("personId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/people/:personId/relationships", async (c) => {
    if (!deps.families) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        relationships: await deps.families.listPersonRelationships(c.get("actor"), c.req.param("personId")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/conversations", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        conversations: await deps.chat.list(c.get("actor")),
        unreadCount: await deps.chat.unreadCount(c.get("actor")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/conversations", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = threadInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ conversation: await deps.chat.openThread(c.get("actor"), parsed.data.personIds) }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/conversations/dm", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = dmInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ conversation: await deps.chat.openDm(c.get("actor"), parsed.data.personId) }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/conversations/:conversationId", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ conversation: await deps.chat.get(c.get("actor"), c.req.param("conversationId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/conversations/:conversationId/messages", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ messages: await deps.chat.listMessages(c.get("actor"), c.req.param("conversationId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/conversations/:conversationId/messages", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = messageInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(
        { message: await deps.chat.send(c.get("actor"), c.req.param("conversationId"), parsed.data.body, parsed.data.attachmentIds) },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/conversations/:conversationId/read", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.chat.markRead(c.get("actor"), c.req.param("conversationId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  registerMessageAttachmentRoutes(app, deps.chat);
  registerFavoritesRoutes(app, deps.favorites);
  registerInterestsRoutes(app, deps.interests);
  registerMilestonesRoutes(app, deps.milestones);
  registerMemberInfoRoutes(app, deps.memberInfo);
  registerContactsRoutes(app, deps.contacts);
  registerExtendedFamilyRoutes(app, deps.extendedFamily);
  registerPedigreeRoutes(app, deps.pedigree);
  registerContactTransferRoutes(app, deps.contactTransfer);
  registerRecipesRoutes(app, deps.recipes);
  registerDashboardRoutes(app, deps.dashboard, deps.weather);
  registerPaletteRoutes(app, deps.palette);

  app.get("/profile/fields", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.fields.listOwnFields(c.get("actor"), c.req.raw.headers.get("cookie")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/profile/visibility", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as Record<string, string> | null;
    if (!body) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ visibilities: await deps.fields.saveVisibility(c.get("actor"), body) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/profile/fields", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      label?: string;
      value?: string;
      valueKind?: string;
      visibility?: string;
      secret?: boolean;
      copyToFamilyMembers?: boolean;
    } | null;
    if (!body?.label) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const field = await deps.fields.createOwnField(c.get("actor"), {
        label: body.label,
        value: body.value ?? "",
        valueKind: body.valueKind,
        visibility: body.visibility,
        secret: body.secret,
        copyToFamilyMembers: body.copyToFamilyMembers,
      });
      return c.json(
        {
          field: {
            id: field.id,
            label: field.label,
            valueKind: field.valueKind,
            visibility: field.visibility,
            secret: field.secret,
            inherited: Boolean(field.templateId),
          },
        },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/profile/fields/:fieldId", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      label?: string;
      value?: string;
      valueKind?: string;
      visibility?: string;
      secret?: boolean;
    } | null;
    if (!body) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const field = await deps.fields.updateOwnField(
        c.get("actor"),
        c.req.param("fieldId"),
        body,
        c.req.raw.headers.get("cookie"),
      );
      return c.json({
        field: field
          ? {
              id: field.id,
              label: field.label,
              valueKind: field.valueKind,
              visibility: field.visibility,
              secret: field.secret,
              inherited: Boolean(field.templateId),
            }
          : null,
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/profile/fields/:fieldId", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.fields.deleteOwnField(c.get("actor"), c.req.param("fieldId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/field-templates", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ templates: await deps.fields.listFamilyTemplates(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/field-templates", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      label?: string;
      valueKind?: string;
      visibility?: string;
      secret?: boolean;
    } | null;
    if (!body?.label) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(
        {
          template: await deps.fields.createFamilyTemplate(c.get("actor"), c.req.param("familyId"), {
            label: body.label,
            valueKind: body.valueKind,
            visibility: body.visibility,
            secret: body.secret,
          }),
        },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/field-templates/:templateId", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      label?: string;
      valueKind?: string;
      visibility?: string;
      secret?: boolean;
    } | null;
    if (!body) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        template: await deps.fields.updateFamilyTemplate(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("templateId"),
          body,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/field-templates/:templateId", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.fields.deleteFamilyTemplate(c.get("actor"), c.req.param("familyId"), c.req.param("templateId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/settings/pin", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.fields.pinStatus(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/settings/pincode", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.fields.pincodeStatus(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/settings/child-sign-in", async (c) => {
    try {
      const { readChildSignIn } = await import("@/server/auth/child-sign-in");
      return c.json(await readChildSignIn(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/settings/child-sign-in", async (c) => {
    const parsed = childSignInInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const { updateChildSignIn } = await import("@/server/auth/child-sign-in");
      return c.json(await updateChildSignIn(c.get("actor"), parsed.data));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/settings/pincode", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { pincode?: string; currentPincode?: string } | null;
    if (!body?.pincode) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(await deps.fields.setPincode(c.get("actor"), body.pincode, body.currentPincode));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/settings/pin", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { pin?: string; currentPin?: string } | null;
    if (!body?.pin) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(await deps.fields.setPin(c.get("actor"), body.pin, body.currentPin));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/secrets/unlock", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { pin?: string } | null;
    try {
      const grant = await deps.fields.unlock(c.get("actor"), body ?? {});
      c.header("Set-Cookie", unlockCookie(grant));
      return c.json({ unlocked: true });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/secrets/resolve", async (c) => {
    if (!deps.fields) {
      return c.json({ error: "not found" }, 404);
    }
    if (c.get("actor").method !== "session") {
      return c.json({ error: "forbidden" }, 403);
    }
    const parsed = z.object({ tokens: z.array(z.string().max(300)).max(100) }).safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const resolved = await deps.fields.resolveTokens(c.get("actor"), parsed.data.tokens, c.req.raw.headers.get("cookie"));
      c.header("Cache-Control", "no-store");
      return c.json(resolved);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/secrets/lock", async (c) => {
    c.header("Set-Cookie", unlockCookie(null));
    return c.json({ unlocked: false });
  });

  app.get("/responsibilities/reminders", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ responsibilities: await deps.turns.listReminders(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/responsibilities/ready-alerts", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ alerts: await deps.turns.listReadyAlerts(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });


  app.get("/families/:familyId/turns", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        turns: await deps.turns.list(c.get("actor"), c.req.param("familyId"), c.req.query("kind")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const turn = await deps.turns.create(c.get("actor"), c.req.param("familyId"), parsed.data);
      return c.json({ turn }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/turns/:turnSlug", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        turn: await deps.turns.get(c.get("actor"), c.req.param("familyId"), c.req.param("turnSlug")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/turns/:turnSlug", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnPatch.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.update(c.get("actor"), c.req.param("familyId"), c.req.param("turnSlug"), parsed.data),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/turns/:turnSlug", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.turns.remove(c.get("actor"), c.req.param("familyId"), c.req.param("turnSlug"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/next", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        turn: await deps.turns.next(c.get("actor"), c.req.param("familyId"), c.req.param("turnSlug")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/skip", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnSkipInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.skip(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data.personId,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/goto", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnGotoInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.goto(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data.personId,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/completions", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnCompletionInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.complete(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/tasks", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnTaskCheckInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.checkTask(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/checklist", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnTaskChecklistCheckInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.checkChecklistItem(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/review", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnTaskReviewInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        turn: await deps.turns.reviewTask(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/comments", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnCommentInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const comment = await deps.turns.addComment(
        c.get("actor"),
        c.req.param("familyId"),
        c.req.param("turnSlug"),
        parsed.data,
      );
      return c.json({ comment }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/ready-alerts/dismiss", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = turnReadyAlertDismissInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        alerts: await deps.turns.dismissReadyAlert(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("turnSlug"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/turns/:turnSlug/reminder/dismiss", async (c) => {
    if (!deps.turns) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        turn: await deps.turns.dismissReminder(c.get("actor"), c.req.param("familyId"), c.req.param("turnSlug")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/conversation", async (c) => {
    if (!deps.chat) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ conversation: await deps.chat.familyConversation(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/integrations/google-calendar", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.calendar.status(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/integrations/google-calendar/connect", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      const started = await deps.calendar.startConnect(c.get("actor"));
      c.header("Set-Cookie", started.cookie);
      return c.redirect(started.url);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/google-calendar/disconnect", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.calendar.disconnect(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/integrations/google-calendar/calendars", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { calendarIds?: unknown } | null;
    if (!body || !Array.isArray(body.calendarIds) || body.calendarIds.some((id) => typeof id !== "string")) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(await deps.calendar.selectPersonalCalendars(c.get("actor"), body.calendarIds as string[]));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/integrations/google-calendar/family-calendar", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { calendarId?: string } | null;
    if (!body?.calendarId) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(await deps.calendar.setFamilyCalendar(c.get("actor"), body.calendarId));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/calendar/events", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      const events = await deps.calendar.listEvents(c.get("actor"), c.req.param("familyId"));
      const canvasEvents = deps.canvas
        ? await deps.canvas.listVisibleCalendarEvents(c.get("actor"), c.req.param("familyId"))
        : [];
      return c.json({ events: [...events, ...canvasEvents] });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/calendar/export", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      const build = planCalendarExport(c.req.query());
      const events = await deps.calendar.listEvents(c.get("actor"), c.req.param("familyId"));
      const canvasEvents = deps.canvas
        ? await deps.canvas.listVisibleCalendarEvents(c.get("actor"), c.req.param("familyId"))
        : [];
      const file = build([...events, ...canvasEvents]);
      return c.body(file.ics, 200, {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "private, no-store",
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/calendar/events", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      title?: string;
      description?: string;
      location?: string;
      startsAt?: string;
      endsAt?: string;
      allDay?: boolean;
      timeZone?: string;
      destination?: "personal" | "family";
    } | null;
    if (!body?.title || !body.startsAt || !body.endsAt || !body.destination) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const event = await deps.calendar.createEvent(c.get("actor"), c.req.param("familyId"), {
        title: body.title,
        description: body.description,
        location: body.location,
        startsAt: body.startsAt,
        endsAt: body.endsAt,
        allDay: body.allDay,
        timeZone: body.timeZone,
        destination: body.destination,
      });
      return c.json({ event }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/calendar/events/:eventId", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      title?: string;
      description?: string;
      location?: string;
      startsAt?: string;
      endsAt?: string;
      allDay?: boolean;
      timeZone?: string;
      destination?: "personal" | "family";
    } | null;
    if (!body?.title || !body.startsAt || !body.endsAt) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const event = await deps.calendar.updateEvent(c.get("actor"), c.req.param("familyId"), c.req.param("eventId"), {
        title: body.title,
        description: body.description,
        location: body.location,
        startsAt: body.startsAt,
        endsAt: body.endsAt,
        allDay: body.allDay,
        timeZone: body.timeZone,
        destination: body.destination ?? "personal",
      });
      return c.json({ event });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/calendar/events/:eventId", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.calendar.deleteEvent(c.get("actor"), c.req.param("familyId"), c.req.param("eventId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/calendar/sync", async (c) => {
    if (!deps.calendar) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      const result = await deps.calendar.syncNow(c.get("actor"), c.req.param("familyId"));
      if (deps.canvas) {
        await deps.canvas.syncNow(c.get("actor"), c.req.param("familyId")).catch(() => undefined);
      }
      return c.json(result);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/integrations/google-tasks", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.tasks.status(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/integrations/google-tasks/connect", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      const started = await deps.tasks.startConnect(c.get("actor"));
      c.header("Set-Cookie", started.cookie);
      return c.redirect(started.url);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/google-tasks/disconnect", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.tasks.disconnect(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/tasks/lists", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ lists: await deps.tasks.listFamilyLists(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/tasks/lists", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { title?: string } | null;
    if (!body?.title) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const list = await deps.tasks.createList(c.get("actor"), c.req.param("familyId"), { title: body.title });
      return c.json({ list }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/tasks/lists/:listId", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { title?: string } | null;
    if (!body?.title) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const list = await deps.tasks.updateList(c.get("actor"), c.req.param("familyId"), c.req.param("listId"), {
        title: body.title,
      });
      return c.json({ list });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/tasks/lists/:listId", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.tasks.deleteList(c.get("actor"), c.req.param("familyId"), c.req.param("listId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/tasks/lists/:listId/tasks", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      title?: string;
      notes?: string;
      due?: string | null;
      completed?: boolean;
    } | null;
    if (!body?.title) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const task = await deps.tasks.createTask(c.get("actor"), c.req.param("familyId"), c.req.param("listId"), {
        title: body.title,
        notes: body.notes,
        due: body.due,
        completed: body.completed,
      });
      return c.json({ task }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/tasks/:taskId", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      title?: string;
      notes?: string;
      due?: string | null;
      completed?: boolean;
    } | null;
    if (!body) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const task = await deps.tasks.updateTask(c.get("actor"), c.req.param("familyId"), c.req.param("taskId"), {
        title: body.title ?? "",
        notes: body.notes,
        due: body.due,
        completed: body.completed,
      });
      return c.json({ task });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/tasks/:taskId", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.tasks.deleteTask(c.get("actor"), c.req.param("familyId"), c.req.param("taskId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/tasks/sync", async (c) => {
    if (!deps.tasks) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.tasks.syncNow(c.get("actor"), c.req.param("familyId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/tokens", async (c) => {
    const actor = c.get("actor");
    if (actor.method !== "session" || !deps.issueToken || (isProxying(actor) && !actor.actingUserId)) {
      return c.json({ error: "forbidden" }, 403);
    }
    try {
      return c.json(await deps.issueToken(actor));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/keys", async (c) => {
    const actor = c.get("actor");
    if (actor.method !== "session" || !deps.listKeys || (isProxying(actor) && !actor.actingUserId)) {
      return c.json({ error: "forbidden" }, 403);
    }
    return c.json({ keys: await deps.listKeys(actor) });
  });

  app.post("/keys", async (c) => {
    const actor = c.get("actor");
    if (actor.method !== "session" || !deps.createKey || (isProxying(actor) && !actor.actingUserId)) {
      return c.json({ error: "forbidden" }, 403);
    }
    const body = (await readJson(c)) as { name?: string } | null;
    const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : "external";
    return c.json(await deps.createKey(actor, name), 201);
  });

  app.get("/integrations/canvas", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.canvas.status(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/canvas/connect", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { canvasUrl?: string } | null;
    if (!body?.canvasUrl) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const started = await deps.canvas.startConnect(c.get("actor"), body.canvasUrl);
      if (started.mode === "oauth") {
        c.header("Set-Cookie", started.cookie);
      }
      return c.json(started.mode === "oauth" ? { mode: started.mode, url: started.url, host: started.host } : started);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/canvas/token", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { canvasUrl?: string; accessToken?: string } | null;
    if (!body?.canvasUrl || !body.accessToken) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(await deps.canvas.connectToken(c.get("actor"), body.canvasUrl, body.accessToken));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/canvas/disconnect", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.canvas.disconnect(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/canvas/calendar", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as { feedUrl?: string } | null;
    if (!body?.feedUrl) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(await deps.canvas.connectCalendar(c.get("actor"), body.feedUrl));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/integrations/canvas/calendar/disconnect", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.canvas.disconnectCalendar(c.get("actor")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/school/items", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.canvas.listSchoolItems(c.get("actor"), c.req.param("familyId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/school/sync", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.canvas.syncNow(c.get("actor"), c.req.param("familyId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/admin/canvas-hosts", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ hosts: await deps.canvas.listHosts(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/admin/canvas-hosts", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      canvasUrl?: string;
      displayName?: string;
      clientId?: string;
      clientSecret?: string;
      enabled?: boolean;
    } | null;
    if (!body?.canvasUrl || !body.clientId || !body.clientSecret) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json(
        {
          host: await deps.canvas.saveHost(c.get("actor"), {
            canvasUrl: body.canvasUrl,
            displayName: body.displayName,
            clientId: body.clientId,
            clientSecret: body.clientSecret,
            enabled: body.enabled,
          }),
        },
        201,
      );
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/admin/canvas-hosts/:hostId", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    const body = (await readJson(c)) as {
      canvasUrl?: string;
      displayName?: string;
      clientId?: string;
      clientSecret?: string;
      enabled?: boolean;
    } | null;
    if (!body?.canvasUrl || !body.clientId) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        host: await deps.canvas.saveHost(c.get("actor"), {
          id: c.req.param("hostId"),
          canvasUrl: body.canvasUrl,
          displayName: body.displayName,
          clientId: body.clientId,
          clientSecret: body.clientSecret,
          enabled: body.enabled,
        }),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/admin/canvas-hosts/:hostId", async (c) => {
    if (!deps.canvas) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json(await deps.canvas.removeHost(c.get("actor"), c.req.param("hostId")));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/meals", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const from = c.req.query("from") ?? "";
    const to = c.req.query("to") ?? "";
    try {
      return c.json(await deps.meals.overview(c.get("actor"), c.req.param("familyId"), { from, to }));
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/families/:familyId/meals/rule-sets", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ ruleSets: await deps.meals.listRuleSets(c.get("actor"), c.req.param("familyId")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/rule-sets", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealRuleSetInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const ruleSet = await deps.meals.createRuleSet(c.get("actor"), c.req.param("familyId"), parsed.data);
      return c.json({ ruleSet }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/meals/rule-sets/:ruleSetId", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealRuleSetInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        ruleSet: await deps.meals.updateRuleSet(
          c.get("actor"),
          c.req.param("familyId"),
          c.req.param("ruleSetId"),
          parsed.data,
        ),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/meals/rule-sets/:ruleSetId", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.meals.deleteRuleSet(c.get("actor"), c.req.param("familyId"), c.req.param("ruleSetId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/rule-sets/:ruleSetId/grants", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealGrantInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const grant = await deps.meals.grantRuleSet(
        c.get("actor"),
        c.req.param("familyId"),
        c.req.param("ruleSetId"),
        parsed.data.date,
      );
      return c.json({ grant }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/meals/rule-sets/:ruleSetId/grants", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const date = c.req.query("date") ?? "";
    try {
      await deps.meals.revokeGrant(c.get("actor"), c.req.param("familyId"), c.req.param("ruleSetId"), date);
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const meal = await deps.meals.createMeal(c.get("actor"), c.req.param("familyId"), parsed.data);
      return c.json({ meal }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.put("/families/:familyId/meals/plans", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealPlanInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({ plan: await deps.meals.setPlan(c.get("actor"), c.req.param("familyId"), parsed.data) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/meals/plans", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.meals.clearPlan(
        c.get("actor"),
        c.req.param("familyId"),
        c.req.query("date") ?? "",
        c.req.query("slot") ?? "",
      );
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.get("/meals/requests", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({ requests: await deps.meals.listMyRequests(c.get("actor")) });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/prep-items", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealPrepItemInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const item = await deps.meals.createPrepItem(c.get("actor"), c.req.param("familyId"), parsed.data);
      return c.json({ item }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/meals/prep-items/:itemId", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealPrepItemInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const item = await deps.meals.updatePrepItem(c.get("actor"), c.req.param("familyId"), c.req.param("itemId"), parsed.data);
      return c.json({ item });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/meals/prep-items/:itemId", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.meals.deletePrepItem(c.get("actor"), c.req.param("familyId"), c.req.param("itemId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/requests", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealRequestInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      const request = await deps.meals.createRequest(c.get("actor"), c.req.param("familyId"), parsed.data);
      return c.json({ request }, 201);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/requests/:requestId/decline", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.meals.declineRequest(c.get("actor"), c.req.param("familyId"), c.req.param("requestId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/requests/:requestId/cancel", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.meals.cancelRequest(c.get("actor"), c.req.param("familyId"), c.req.param("requestId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.patch("/families/:familyId/meals/:mealId", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    const parsed = mealInput.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: "invalid request" }, 400);
    }
    try {
      return c.json({
        meal: await deps.meals.updateMeal(c.get("actor"), c.req.param("familyId"), c.req.param("mealId"), parsed.data),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.delete("/families/:familyId/meals/:mealId", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      await deps.meals.deleteMeal(c.get("actor"), c.req.param("familyId"), c.req.param("mealId"));
      return c.body(null, 204);
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/:mealId/submit", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        meal: await deps.meals.submitMeal(c.get("actor"), c.req.param("familyId"), c.req.param("mealId")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/:mealId/accept", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        meal: await deps.meals.acceptMeal(c.get("actor"), c.req.param("familyId"), c.req.param("mealId")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  app.post("/families/:familyId/meals/:mealId/reject", async (c) => {
    if (!deps.meals) {
      return c.json({ error: "not found" }, 404);
    }
    try {
      return c.json({
        meal: await deps.meals.rejectMeal(c.get("actor"), c.req.param("familyId"), c.req.param("mealId")),
      });
    } catch (error) {
      const mapped = handleError(error);
      return c.json(mapped.body, mapped.status);
    }
  });

  return app;
}
