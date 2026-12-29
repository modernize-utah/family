import sharp from "sharp";
import type { RecipeRecord } from "@/lib/recipes";
import type { Actor } from "@/server/auth/actor";
import * as records from "@/server/db/recipe-records";
import { downloadImage, downloadPage } from "@/server/favorites/image-download";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { createFamilyMcpServer } from "@/server/mcp/create-family-server";
import { createRegistryServer } from "@/server/mcp/registry-server";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import { createToolRegistry } from "@/server/tools/registry";
import type { Extraction } from "@/server/recipes/extraction";
import * as store from "@/server/recipes/image-store";
import { createRecipesService } from "@/server/recipes/recipes-service";

const members: Record<string, { familyId: string; personId: string; kinship: string }> = {
  mom: { familyId: "a", personId: "mom", kinship: "mother" },
  kid: { familyId: "a", personId: "kid", kinship: "child" },
  sib: { familyId: "a", personId: "sib", kinship: "child" },
  cousin: { familyId: "b", personId: "cousin", kinship: "father" },
  stranger: { familyId: "c", personId: "stranger", kinship: "father" },
};

jest.mock("../db/recipe-records");
jest.mock("../db/family-records", () => ({
  getDefaultFamilyForUser: async (user: string) => (members[user] ? { id: members[user].familyId } : null),
  getMembershipForUser: async (user: string) => ({ ...members[user], person: {} }),
}));
jest.mock("../db/connection-records", () => ({
  listAcceptedConnectionsForUser: async () => [{ fromFamilyId: "a", toFamilyId: "b" }],
}));
jest.mock("../recipes/image-store", () => ({
  deleteRecipeImages: jest.fn(),
  keepTemporaryImages: jest.fn(),
  listTemporaryImages: jest.fn(),
  putRecipeImage: jest.fn(),
  putTemporaryImage: jest.fn(),
  readTemporaryImage: jest.fn(),
}));
jest.mock("../favorites/image-download", () => ({
  ...jest.requireActual("../favorites/image-download"),
  downloadPage: jest.fn(),
  downloadImage: jest.fn(),
}));

const db = jest.mocked(records);
const blobs = jest.mocked(store);
const as = (userId: string): Actor => ({ tenantId: "t", userId, method: "api-key" });
const input = { title: "Pancakes", baseServings: 4, ingredients: [{ name: "flour", amount: "1 1/2", unit: "cups" }] };
const extraction: Extraction = {
  isRecipe: true,
  title: "Pancakes",
  servings: 4,
  ingredients: [{ name: "flour", amount: "1 1/2", unit: "cups", note: "" }],
  instructions: ["Mix."],
};
const extract = jest.fn();
const available = jest.fn();
const childSafe = jest.fn();
const childSafeImage = jest.fn();
const service = createRecipesService({ extract, available, childSafe, childSafeImage });
let rows: RecipeRecord[] = [];
let png: string;

const visible = (a: records.RecipeAudience) =>
  rows.filter((r) => r.familyId === a.familyId || (r.visibility === "extended" && a.connectedFamilyIds.includes(r.familyId)));

beforeAll(async () => {
  process.env.AUTH_SECRET = "test-secret";
  png = (await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer()).toString("base64");
});

beforeEach(() => {
  jest.resetAllMocks();
  rows = [];
  extract.mockResolvedValue(extraction);
  available.mockReturnValue(true);
  blobs.keepTemporaryImages.mockImplementation(async (_f, urls) => urls.map((u) => `kept:${u}`));
  blobs.putTemporaryImage.mockResolvedValue("temp");
  blobs.readTemporaryImage.mockResolvedValue(Buffer.from("x"));
  db.claimRecipeImport.mockResolvedValue(true);
  db.listRecipes.mockImplementation(async (_u, a) => visible(a));
  db.findRecipe.mockImplementation(async (_u, a, id) => visible(a).find((r) => r.id === id) ?? null);
  db.createRecipe.mockImplementation(async (_u, owner, draft, source) => {
    const row: RecipeRecord = {
      ...draft,
      ...source,
      id: `r${rows.length}`,
      familyId: owner.familyId,
      familyName: owner.familyId,
      createdByPersonId: owner.personId,
      ingredients: draft.ingredients.map((i, n) => ({ ...i, id: `i${n}` })),
      imageUrl: source.imageUrl ?? null,
      createdAt: "",
      updatedAt: "",
    };
    rows.push(row);
    return row;
  });
  db.setRecipeVisibility.mockImplementation(async (_u, _f, id, visibility) => {
    const row = rows.find((r) => r.id === id)!;
    row.visibility = visibility;
    return row;
  });
  db.updateRecipe.mockImplementation(async (_u, _f, id) => rows.find((r) => r.id === id) ?? null);
});

const fields = {} as FieldsService;
const registry = (actor: Actor, child = false) =>
  createToolRegistry({ actor, child, api: jest.fn(), fields, recipes: service });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rpc(build: () => McpServer, method: string, params: object): Promise<any> {
  const response = await createMcpHandler(build).fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data:"));
  return JSON.parse(data ? data.slice(5) : body).result ?? { isError: true };
}

const servers: Array<[string, (actor: Actor) => McpServer]> = [
  ["registry", (actor) => createRegistryServer(registry(actor), "")],
  ["family", (actor) => createFamilyMcpServer(actor, {} as NotesService, fields, undefined, service)],
];

describe.each(servers)("%s server", (_name, build) => {
  const call = (name: string, args: object = {}) => rpc(() => build(as("mom")), "tools/call", { name, arguments: args });
  const names = async (actor: Actor) =>
    ((await rpc(() => build(actor), "tools/list", {})).tools as Array<{ name: string }>)
      .map((tool) => tool.name)
      .filter((name) => name.startsWith("recipes_"))
      .sort();

  it("exposes recipe tools only to user-bound keys", async () => {
    expect(await names(as("mom"))).toEqual([
      "recipes_create",
      "recipes_get",
      "recipes_import_preview",
      "recipes_list",
      "recipes_photo_upload_link",
    ]);
    expect(await names({ ...as("mom"), userId: null })).toEqual([]);
  });

  it("previews without saving and saves only reviewed edits", async () => {
    jest.mocked(downloadPage).mockResolvedValue({
      html: `<p>${"1 1/2 cups flour. ".repeat(10)}</p>`,
      url: new URL("https://example.com/pancakes"),
    });
    const { structuredContent: preview } = await call("recipes_import_preview", { url: "https://example.com/pancakes" });
    expect(preview).toMatchObject({ saved: false, missing: [], draft: { title: "Pancakes", baseServings: 4 } });
    expect(preview.nextStep).toContain("recipes_create");
    expect(rows).toHaveLength(0);

    const reviewed = { ...preview.draft, title: "Grandma's pancakes", sourceToken: preview.sourceToken };
    expect((await call("recipes_create", reviewed)).isError).toBe(true);
    expect((await call("recipes_create", { ...reviewed, confirmed: false })).isError).toBe(true);
    expect(rows).toHaveLength(0);

    const { structuredContent: saved } = await call("recipes_create", { ...reviewed, confirmed: true });
    expect(saved.recipe).toMatchObject({ title: "Grandma's pancakes", sourceUrl: "https://example.com/pancakes" });

    expect((await call("recipes_list", { query: "grandma" })).structuredContent.recipes).toHaveLength(1);
    const scaled = (await call("recipes_get", { recipeId: saved.recipe.id, servings: 6 })).structuredContent.recipe;
    expect(scaled.ingredients[0]).toMatchObject({ amount: "2 1/4", unit: "cups", display: "2 1/4 cups flour" });
  });

  it("saves the page's photo unless told to skip it", async () => {
    jest.mocked(downloadPage).mockResolvedValue({
      html: `<meta property="og:image" content="/dish.jpg"><p>${"1 1/2 cups flour. ".repeat(10)}</p>`,
      url: new URL("https://example.com/pancakes"),
    });
    jest.mocked(downloadImage).mockResolvedValue(
      await sharp({ create: { width: 300, height: 200, channels: 3, background: "#fff" } }).png().toBuffer(),
    );
    const { structuredContent: preview } = await call("recipes_import_preview", { url: "https://example.com/pancakes" });
    expect(preview.imageUrl).toBe("temp");
    const args = { ...preview.draft, sourceToken: preview.sourceToken, confirmed: true };
    expect((await call("recipes_create", args)).structuredContent.recipe.imageUrl).toBe("kept:temp");
    expect((await call("recipes_create", { ...args, skipImportedImage: true })).structuredContent.recipe.imageUrl).toBeNull();
  });

  it("imports photos sent directly or through an upload link", async () => {
    const direct = (await call("recipes_import_preview", { imagesBase64: [png] })).structuredContent;
    expect(direct.sourceImageUrls).toEqual(["temp"]);

    const link = (await call("recipes_photo_upload_link")).structuredContent;
    expect(link.url).toContain(`/recipes/upload/${link.uploadId}`);
    blobs.listTemporaryImages.mockResolvedValue([]);
    const early = await call("recipes_import_preview", { uploadId: link.uploadId });
    expect(early).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("No photo") }] });
    blobs.listTemporaryImages.mockResolvedValue(["temp"]);
    const later = (await call("recipes_import_preview", { uploadId: link.uploadId })).structuredContent;
    const saved = await call("recipes_create", { ...later.draft, sourceToken: later.sourceToken, confirmed: true });
    expect(saved.structuredContent.recipe.sourceImageUrls).toEqual(["kept:temp"]);

    expect((await call("recipes_import_preview", {})).isError).toBe(true);
  });
});

it("limits children's recipe tools", async () => {
  const child = registry(as("kid"), true);
  expect(child.tools.map((tool) => tool.name).filter((name) => name.startsWith("recipes_")).sort()).toEqual([
    "recipes_create",
    "recipes_get",
    "recipes_list",
  ]);
  await child.call("recipes_create", { ...input, visibility: "extended", confirmed: true });
  expect(rows[0].visibility).toBe("immediate");
});
