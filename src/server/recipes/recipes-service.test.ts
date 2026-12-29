import sharp from "sharp";
import type { RecipeRecord } from "@/lib/recipes";
import type { Actor } from "@/server/auth/actor";
import * as records from "@/server/db/recipe-records";
import { downloadImage, downloadPage } from "@/server/favorites/image-download";
import { canEditRecipe, connectedFamilyIds } from "@/server/recipes/access";
import type { Extraction } from "@/server/recipes/extraction";
import * as store from "@/server/recipes/image-store";
import { createRecipesService } from "@/server/recipes/recipes-service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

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
jest.mock("./image-store", () => ({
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
const as = (userId: string): Actor => ({ tenantId: "t", userId, method: "session" });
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

describe("access", () => {
  it("walks the connection graph", () => {
    expect(connectedFamilyIds("a", [{ fromFamilyId: "c", toFamilyId: "b" }, { fromFamilyId: "a", toFamilyId: "b" }])).toEqual(["b", "c"]);
  });

  it("lets the creator and meal parents edit", async () => {
    const recipe = await service.create(as("kid"), input);
    expect(canEditRecipe(recipe, members.kid)).toBe(true);
    expect(canEditRecipe(recipe, members.mom)).toBe(true);
    expect(canEditRecipe(recipe, members.sib)).toBe(false);
    expect(canEditRecipe(recipe, members.cousin)).toBe(false);
    await expect(service.update(as("sib"), recipe.id, input)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.update(as("mom"), recipe.id, input)).resolves.toBeTruthy();
  });

  it("shares read-only with connected families only", async () => {
    const { id } = await service.create(as("mom"), input);
    await expect(service.get(as("cousin"), id)).rejects.toBeInstanceOf(NotFoundError);
    await service.setVisibility(as("mom"), id, "extended");
    await expect(service.get(as("cousin"), id)).resolves.toMatchObject({ shared: true, canEdit: false });
    await expect(service.remove(as("cousin"), id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.get(as("stranger"), id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await service.list(as("cousin"), { scope: "family" })).recipes).toHaveLength(0);
  });

  it("handles people without a family and bad input", async () => {
    await expect(service.list(as("nobody"))).resolves.toMatchObject({ hasFamily: false });
    await expect(service.create(as("mom"), { ...input, baseServings: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.create(as("mom"), { ...input, ingredients: [{ name: "x", amount: "lots" }] })).rejects.toThrow("amount");
  });
});

describe("import", () => {
  it("previews a URL without saving, then keeps the source on save", async () => {
    jest.mocked(downloadPage).mockResolvedValue({
      html: `<p>${"1 1/2 cups flour. ".repeat(10)}</p>`,
      url: new URL("https://example.com/pancakes"),
    });
    const preview = await service.preview(as("mom"), { url: "example.com/pancakes" });
    expect(db.createRecipe).not.toHaveBeenCalled();
    const saved = await service.create(as("mom"), { ...input, title: "Edited", sourceToken: preview.sourceToken });
    expect(saved).toMatchObject({ title: "Edited", sourceUrl: "https://example.com/pancakes" });
  });

  it("moves photo sources to permanent storage and binds tokens to the caller", async () => {
    const { photoToken } = await service.stagePhoto(as("mom"), { base64: png });
    await expect(service.create(as("mom"), { ...input, sourceToken: photoToken })).rejects.toThrow("not valid");
    const preview = await service.preview(as("mom"), { photoTokens: [photoToken] });
    await expect(service.create(as("kid"), { ...input, sourceToken: preview.sourceToken })).rejects.toThrow("not valid");
    await expect(service.create(as("mom"), { ...input, sourceToken: `${preview.sourceToken}x` })).rejects.toThrow("not valid");
    const saved = await service.create(as("mom"), { ...input, sourceToken: preview.sourceToken });
    expect(saved.sourceImageUrls).toEqual(["kept:temp"]);
    expect(blobs.deleteRecipeImages).toHaveBeenCalledWith(["temp"]);
  });

  it("supports upload links", async () => {
    const { uploadId } = await service.createUploadLink(as("mom"));
    blobs.listTemporaryImages.mockResolvedValue([]);
    await expect(service.preview(as("mom"), { uploadId })).rejects.toThrow("No photo");
    await expect(service.preview(as("kid"), { uploadId })).rejects.toThrow("not valid");
    blobs.listTemporaryImages.mockResolvedValue(["temp"]);
    await expect(service.preview(as("mom"), { uploadId })).resolves.toMatchObject({ sourceImageUrls: ["temp"] });
  });

  it("applies child AI rules", async () => {
    const off = createRecipesService({ extract, available, childSafe, childSafeImage }, async () => ({ child: true, enabled: false }));
    await expect(off.preview(as("kid"), { images: [{ base64: png }] })).rejects.toBeInstanceOf(ForbiddenError);
    const on = createRecipesService({ extract, available, childSafe, childSafeImage }, async () => ({ child: true, enabled: true }));
    childSafe.mockResolvedValue(false);
    await expect(on.preview(as("kid"), { images: [{ base64: png }] })).rejects.toThrow("parent");
    childSafe.mockResolvedValue(true);
    await expect(on.preview(as("kid"), { images: [{ base64: png }] })).resolves.toBeTruthy();
  });

  it("enforces the daily limit and availability", async () => {
    db.claimRecipeImport.mockResolvedValue(false);
    await expect(service.preview(as("mom"), { images: [{ base64: png }] })).rejects.toThrow("limit");
    available.mockReturnValue(false);
    await expect(service.preview(as("mom"), { images: [{ base64: png }] })).rejects.toThrow("unavailable");
    expect(extract).not.toHaveBeenCalled();
  });
});

describe("photo from an imported page", () => {
  const url = "https://example.com/pancakes";
  const photo = (size: number) => sharp({ create: { width: size, height: size, channels: 3, background: "#c84" } }).jpeg().toBuffer();
  const download = jest.mocked(downloadImage);

  beforeEach(async () => {
    jest.mocked(downloadPage).mockResolvedValue({
      html: `<meta property="og:image" content="/one.jpg"><meta name="twitter:image" content="/two.jpg"><p>${"1 1/2 cups flour. ".repeat(10)}</p>`,
      url: new URL(url),
    });
    download.mockResolvedValue(await photo(300));
    blobs.putTemporaryImage.mockResolvedValue("dish");
  });

  it("stages the photo and keeps it as the dish photo on save", async () => {
    const preview = await service.preview(as("mom"), { url });
    expect(download).toHaveBeenCalledWith("https://example.com/one.jpg");
    expect(preview).toMatchObject({ imageUrl: "dish", sourceImageUrls: [] });
    expect(blobs.keepTemporaryImages).not.toHaveBeenCalled();
    const saved = await service.create(as("mom"), { ...input, sourceToken: preview.sourceToken });
    expect(saved).toMatchObject({ imageUrl: "kept:dish", sourceImageUrls: [], sourceUrl: url });
    expect(blobs.deleteRecipeImages).toHaveBeenCalledWith(["dish"]);
  });

  it("leaves the photo out when asked", async () => {
    const { sourceToken } = await service.preview(as("mom"), { url });
    const saved = await service.create(as("mom"), { ...input, sourceToken, skipImportedImage: true });
    expect(saved).toMatchObject({ imageUrl: null, sourceUrl: url });
    expect(blobs.deleteRecipeImages).toHaveBeenCalledWith(["dish"]);
  });

  it("tries the next photo and carries on without one", async () => {
    download.mockResolvedValueOnce(await photo(20));
    await expect(service.preview(as("mom"), { url })).resolves.toMatchObject({ imageUrl: "dish" });
    expect(download).toHaveBeenLastCalledWith("https://example.com/two.jpg");

    download.mockRejectedValue(new ValidationError("blocked"));
    await expect(service.preview(as("mom"), { url })).resolves.toMatchObject({ imageUrl: null, sourceUrl: url });

    jest.spyOn(console, "error").mockImplementation(() => undefined);
    download.mockResolvedValue(await photo(300));
    const { sourceToken } = await service.preview(as("mom"), { url });
    blobs.keepTemporaryImages.mockImplementation(async (_f, urls) => {
      if (urls.length) throw new ValidationError("expired");
      return [];
    });
    await expect(service.create(as("mom"), { ...input, sourceToken })).resolves.toMatchObject({ imageUrl: null, sourceUrl: url });
    blobs.putTemporaryImage.mockRejectedValue(new ValidationError("Image storage is not configured"));
    await expect(service.preview(as("mom"), { url })).resolves.toMatchObject({ imageUrl: null });
  });

  it("removes the kept photo when saving fails", async () => {
    const { sourceToken } = await service.preview(as("mom"), { url });
    db.createRecipe.mockRejectedValue(new Error("db down"));
    await expect(service.create(as("mom"), { ...input, sourceToken })).rejects.toThrow("db down");
    expect(blobs.deleteRecipeImages).toHaveBeenCalledWith(["kept:dish"]);
  });

  it("shows children only photos that pass screening", async () => {
    const on = createRecipesService({ extract, available, childSafe, childSafeImage }, async () => ({ child: true, enabled: true }));
    childSafe.mockResolvedValue(true);
    childSafeImage.mockResolvedValue(false);
    await expect(on.preview(as("kid"), { url })).resolves.toMatchObject({ imageUrl: null });
    expect(blobs.putTemporaryImage).not.toHaveBeenCalled();
    childSafeImage.mockResolvedValue(true);
    await expect(on.preview(as("kid"), { url })).resolves.toMatchObject({ imageUrl: "dish" });
  });
});

it("repairs common extraction slips", async () => {
  const { toPreviewDraft } = await import("@/server/recipes/extraction");
  const { draft, warnings } = toPreviewDraft({
    ...extraction,
    ingredients: [
      { name: "flour", amount: "100g", unit: "", note: "" },
      { name: "eggs", amount: "2", unit: "large", note: "" },
    ],
  });
  expect(warnings).toEqual([]);
  expect(draft.ingredients).toEqual([
    { name: "flour", amount: "100", unit: "g", note: "" },
    { name: "large eggs", amount: "2", unit: "", note: "" },
  ]);
});
