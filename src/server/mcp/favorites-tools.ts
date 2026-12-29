import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { FAVORITE_KINDS, FAVORITE_MAX_ITEMS, FAVORITE_SENTIMENTS } from "@/lib/favorites";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import { VISIBILITIES } from "@/server/privacy/constants";
import type { FieldsService } from "@/server/privacy/fields-service";
import { ValidationError } from "@/server/tenancy/errors";

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DESTROY = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const favoriteId = z.string().min(1).describe("ID of the favorite, from favorites_list or favorites_create.");
const itemId = z.string().min(1).describe("ID of an item inside that favorite.");
const title = z.string().describe('Category title, such as "Lego Sets" or "Ice Cream".');
const kind = z.enum(FAVORITE_KINDS).describe("Format of the likes list. A single favorite allows at most one liked item.");
const visibility = z
  .enum(VISIBILITIES)
  .describe("Who can see this favorite: public, immediate family, extended family, or private.");
const preference = z
  .string()
  .describe('General guidance for the category, such as "I prefer fruity and sour more than chocolate".');
const link = z.string().nullable().optional().describe("Web link for the item. Use null to clear it.");
const sentiment = z.enum(FAVORITE_SENTIMENTS).describe("Whether the item is liked or disliked.");
const position = z.number().int().min(1).optional().describe("1-based position in its list. 1 is the top rank.");

const newItems = z.array(z.object({ name: z.string(), link })).max(FAVORITE_MAX_ITEMS);
const editedItems = z
  .array(z.object({ id: z.string().optional().describe("Existing item ID. Include it to keep the item's image."), name: z.string(), link }))
  .max(FAVORITE_MAX_ITEMS);

async function respond(run: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const payload = await run();
    return { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload };
  } catch (error) {
    const mapped = apiError(error);
    if (!mapped) {
      console.error("Favorites MCP tool failed", error);
    }
    return { isError: true, content: [{ type: "text", text: mapped?.body.error ?? "Something went wrong" }] };
  }
}

type Annotations = typeof READ;

export type FavoritesTool = {
  name: string;
  title: string;
  description: string;
  annotations: Annotations;
  input: z.ZodObject;
  run: (input: unknown) => Promise<Record<string, unknown>>;
};

export function registerFavoritesTools(
  server: McpServer,
  actor: Actor,
  favorites: FavoritesService,
  fields: Pick<FieldsService, "visiblePeople">,
) {
  for (const { name, title, description, annotations, input, run } of favoritesTools(actor, favorites, fields)) {
    server.registerTool(name, { title, description, annotations, inputSchema: input }, (args: unknown) =>
      respond(() => run(args)),
    );
  }
}

export function favoritesTools(
  actor: Actor,
  favorites: FavoritesService,
  fields: Pick<FieldsService, "visiblePeople">,
): FavoritesTool[] {
  const tools: FavoritesTool[] = [];
  function tool<S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; annotations: Annotations },
    shape: S,
    run: (input: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
  ) {
    tools.push({ name, ...config, input: z.object(shape), run: (input) => run(input as z.infer<z.ZodObject<S>>) });
  }

  tool(
    "favorites_people",
    { title: "List people", description: "List the caller and their linked family members with the personId used by favorites_list.", annotations: READ },
    {},
    async () => ({ people: await fields.visiblePeople(actor) }),
  );

  tool(
    "favorites_list",
    {
      title: "List favorite things",
      description: "List the favorite things the caller may see for a person. Defaults to the caller's own favorites, active and retired.",
      annotations: READ,
    },
    {
      personId: z.string().optional().describe("Person to look up. Omit for the caller."),
      status: z.enum(["active", "retired", "all"]).optional().describe("Defaults to all."),
      query: z.string().optional().describe("Case-insensitive text to find in titles, items, or preferences."),
    },
    async (input) => ({ favorites: await favorites.list(actor, input) }),
  );

  tool(
    "favorites_get",
    { title: "Get a favorite thing", description: "Return one favorite with its likes, dislikes, links, images, and preference.", annotations: READ },
    { favoriteId },
    async (input) => ({ favorite: await favorites.get(actor, input.favoriteId) }),
  );

  tool(
    "favorites_create",
    {
      title: "Create a favorite thing",
      description:
        "Create a favorite on the caller's profile. Include at least one like, one dislike, or a preference. Attach images afterward with favorites_set_item_image.",
      annotations: WRITE,
    },
    {
      title,
      kind: kind.optional().describe("Format of the likes list. Defaults to unranked."),
      visibility: visibility.optional().describe("Who can see it. Defaults to immediate."),
      preference: preference.optional(),
      likes: newItems.optional().describe("Liked items. For a ranked favorite, the first item is rank 1."),
      dislikes: newItems.optional().describe("Disliked items in this category."),
    },
    async (input) => ({ favorite: await favorites.create(actor, input) }),
  );

  tool(
    "favorites_update",
    {
      title: "Update a favorite thing",
      description:
        "Change only the fields provided. A provided likes or dislikes list replaces that whole list in the given order, and omitted items and their images are deleted. Use favorites_add_item or favorites_update_item for single changes.",
      annotations: DESTROY,
    },
    {
      favoriteId,
      title: title.optional(),
      kind: kind.optional(),
      visibility: visibility.optional(),
      preference: preference.optional(),
      likes: editedItems.optional(),
      dislikes: editedItems.optional(),
    },
    async ({ favoriteId: id, ...patch }) => ({ favorite: await favorites.update(actor, id, patch) }),
  );

  tool(
    "favorites_add_item",
    { title: "Add a favorite item", description: "Add one liked or disliked item. It goes at the end unless a position is given.", annotations: WRITE },
    { favoriteId, name: z.string(), link, sentiment: sentiment.optional().describe("Defaults to like."), position },
    async ({ favoriteId: id, ...item }) => ({ favorite: await favorites.addItem(actor, id, item) }),
  );

  tool(
    "favorites_update_item",
    { title: "Update a favorite item", description: "Rename an item, change its link, move it to another position, or switch it between likes and dislikes.", annotations: WRITE },
    { favoriteId, itemId, name: z.string().optional(), link, sentiment: sentiment.optional(), position },
    async ({ favoriteId: id, itemId: item, ...change }) => ({ favorite: await favorites.updateItem(actor, id, item, change) }),
  );

  tool(
    "favorites_remove_item",
    { title: "Remove a favorite item", description: "Permanently remove one item and its image.", annotations: DESTROY },
    { favoriteId, itemId },
    async (input) => ({ favorite: await favorites.removeItem(actor, input.favoriteId, input.itemId) }),
  );

  tool(
    "favorites_retire",
    { title: "Retire a favorite thing", description: "Mark a favorite as something the caller is no longer into. It is kept and can be restored.", annotations: WRITE },
    { favoriteId },
    async (input) => ({ favorite: await favorites.setRetired(actor, input.favoriteId, true) }),
  );

  tool(
    "favorites_restore",
    { title: "Restore a favorite thing", description: "Make a retired favorite active again.", annotations: WRITE },
    { favoriteId },
    async (input) => ({ favorite: await favorites.setRetired(actor, input.favoriteId, false) }),
  );

  tool(
    "favorites_delete",
    {
      title: "Delete a favorite thing",
      description: "Permanently delete a favorite and all of its items and images. Prefer favorites_retire when the caller has outgrown it.",
      annotations: DESTROY,
    },
    { favoriteId },
    async (input) => {
      await favorites.remove(actor, input.favoriteId);
      return { deleted: true, favoriteId: input.favoriteId };
    },
  );

  tool(
    "favorites_set_item_image",
    {
      title: "Set a favorite item image",
      description: "Attach or replace the image on one item. Provide exactly one of imageUrl or imageBase64. JPEG, PNG, and WebP are supported.",
      annotations: { ...WRITE, openWorldHint: true },
    },
    {
      favoriteId,
      itemId,
      imageUrl: z.string().optional().describe("Public https URL of the image file itself, up to 8 MB."),
      imageBase64: z.string().optional().describe("Base64-encoded image data, up to 2 MB decoded."),
    },
    async (input) => {
      if (Boolean(input.imageUrl) === Boolean(input.imageBase64)) {
        throw new ValidationError("Provide exactly one of imageUrl or imageBase64");
      }
      const source = input.imageUrl ? { url: input.imageUrl } : { base64: input.imageBase64 ?? "" };
      return { favorite: await favorites.setImage(actor, input.favoriteId, input.itemId, source) };
    },
  );

  tool(
    "favorites_remove_item_image",
    { title: "Remove a favorite item image", description: "Remove the image from one item.", annotations: DESTROY },
    { favoriteId, itemId },
    async (input) => ({ favorite: await favorites.removeImage(actor, input.favoriteId, input.itemId) }),
  );
  return tools;
}
