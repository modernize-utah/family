import { createApi } from "@/server/api/create-api";
import { runWithActingContext } from "@/server/auth/acting-context";
import {
  authenticateProduction,
  createSessionKey,
  getTurnService,
  getCalendarService,
  getCanvasService,
  getMealsService,
  getTasksService,
  getChatService,
  getFamilyService,
  getFieldsService,
  getFavoritesService,
  getNotesService,
  getProfileService,
  getProxyService,
  issueSessionToken,
  listSessionKeys,
} from "@/server/composition";

async function handle(request: Request) {
  const actor = await authenticateProduction(request);
  if (actor === "unavailable") {
    return Response.json({ error: "database is not configured" }, { status: 503 });
  }

  const app = createApi({
    authenticate: async () => actor,
    notes: getNotesService(),
    profiles: getProfileService(),
    families: getFamilyService(),
    chat: getChatService(),
    proxy: getProxyService(),
    fields: getFieldsService(),
    favorites: getFavoritesService(),
    turns: getTurnService(),
    calendar: getCalendarService(),
    canvas: getCanvasService(),
    tasks: getTasksService(),
    meals: getMealsService(),
    issueToken: issueSessionToken,
    listKeys: listSessionKeys,
    createKey: createSessionKey,
  });
  if (!actor) {
    return app.fetch(request);
  }
  return runWithActingContext(actor, () => app.fetch(request));
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
