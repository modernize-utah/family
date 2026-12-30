import { z } from "zod";
import type { Actor } from "@/server/auth/actor";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import type { InterestsService } from "@/server/interests/interests-service";
import { registerFavoritesTools } from "@/server/mcp/favorites-tools";
import { registerInterestsTools } from "@/server/mcp/interests-tools";
import { registerRecipesTools } from "@/server/mcp/recipes-tools";
import type { RecipesService } from "@/server/recipes/recipes-service";
import { createNotesServer } from "@/server/mcp/create-notes-server";

export function createFamilyServer(
  actor: Actor,
  notes: NotesService,
  fields: FieldsService,
  favorites?: FavoritesService,
  recipes?: RecipesService,
  interests?: InterestsService,
) {
  const server = createNotesServer(actor, notes);

  server.registerTool(
    "profile_get",
    {
      title: "Get a person profile",
      description:
        "Return a family member profile. Custom field values are always tokenized. Secret values are never included.",
      inputSchema: z.object({ personId: z.string() }),
    },
    async ({ personId }) => {
      const profile = await fields.visiblePerson(actor, personId, null, { tokenize: true });
      const payload = {
        person: profile.person,
        customFields: profile.customFields.map((field) => ({
          id: field.id,
          label: field.label,
          visibility: field.visibility,
          secret: field.secret,
          token: field.token,
        })),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(payload) }],
        structuredContent: payload,
      };
    },
  );

  server.registerTool(
    "profile_interpolate",
    {
      title: "Interpolate non-secret field tokens",
      description:
        "Replace custom-field tokens with values the caller is allowed to see. Secret tokens are never interpolated.",
      inputSchema: z.object({ tokens: z.array(z.string()) }),
    },
    async ({ tokens }) => {
      const values = await fields.interpolateTokens(actor, tokens);
      return {
        content: [{ type: "text", text: JSON.stringify({ values }) }],
        structuredContent: { values },
      };
    },
  );

  if (favorites) {
    registerFavoritesTools(server, actor, favorites, fields);
  }
  if (recipes) {
    registerRecipesTools(server, actor, recipes);
  }
  if (interests) {
    registerInterestsTools(server, actor, interests);
  }

  return server;
}

export function createFamilyMcpServer(
  actor: Actor,
  notes: NotesService,
  fields?: FieldsService,
  favorites?: FavoritesService,
  recipes?: RecipesService,
  interests?: InterestsService,
) {
  if (!fields || !actor.userId) {
    return createNotesServer(actor, notes);
  }
  return createFamilyServer(actor, notes, fields, favorites, recipes, interests);
}
