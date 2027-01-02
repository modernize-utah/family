import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import { runWithActingContext } from "@/server/auth/acting-context";
import {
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
  getInterestsService,
  getMilestonesService,
  getMemberInfoService,
  getContactsService,
  getExtendedFamilyService,
  getPedigreeService,
  getContactTransferService,
  getDashboardService,
  getPaletteService,
  getWeatherService,
  getRecipesService,
  getNotesService,
  getGamesService,
  getKnowMeService,
  getFitwordService,
  getYahtzeeService,
  getProfileService,
  getProxyService,
  issueSessionToken,
  listSessionKeys,
} from "@/server/composition";

/** Builds the API bound to one already-authenticated actor. */
export function createApiForActor(actor: Actor | null) {
  return createApi({
    authenticate: async () => actor,
    notes: getNotesService(),
    games: getGamesService(),
    knowMe: getKnowMeService(),
    fitword: getFitwordService(),
    yahtzee: getYahtzeeService(),
    profiles: getProfileService(),
    families: getFamilyService(),
    chat: getChatService(),
    proxy: getProxyService(),
    fields: getFieldsService(),
    favorites: getFavoritesService(),
    interests: getInterestsService(),
    milestones: getMilestonesService(),
    memberInfo: getMemberInfoService(),
    contacts: getContactsService(),
    extendedFamily: getExtendedFamilyService(),
    pedigree: getPedigreeService(),
    contactTransfer: getContactTransferService(),
    recipes: getRecipesService(),
    turns: getTurnService(),
    calendar: getCalendarService(),
    canvas: getCanvasService(),
    tasks: getTasksService(),
    meals: getMealsService(),
    dashboard: getDashboardService(),
    palette: getPaletteService(),
    weather: getWeatherService(),
    issueToken: issueSessionToken,
    listKeys: listSessionKeys,
    createKey: createSessionKey,
  });
}

export async function fetchApiAs(actor: Actor, request: Request): Promise<Response> {
  const app = createApiForActor(actor);
  return runWithActingContext(actor, () => app.fetch(request));
}
