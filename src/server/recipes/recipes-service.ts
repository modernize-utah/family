import {
  RECIPE_SOURCE_IMAGES_MAX,
  RECIPE_URL_MAX,
  RecipeInputError,
  isRecipeVisibility,
  normalizeRecipe,
  recipeMatches,
  type Recipe,
  type RecipeInput,
  type RecipePreview,
  type RecipeRecord,
} from "@/lib/recipes";
import type { Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import { getDefaultFamilyForUser, getMembershipForUser } from "@/server/db/family-records";
import {
  claimRecipeImport,
  createRecipe,
  deleteRecipe,
  findRecipe,
  listRecipes,
  setRecipeImage,
  setRecipeVisibility,
  updateRecipe,
} from "@/server/db/recipe-records";
import type { FamilyMember } from "@/server/family/types";
import { downloadPage, parsePageUrl } from "@/server/favorites/image-download";
import { canEditRecipe, loadRecipeAudience } from "@/server/recipes/access";
import { IMPORT_UNAVAILABLE, toPreviewDraft, type ExtractionInput, type RecipeExtractor } from "@/server/recipes/extraction";
import { catalogExtractor } from "@/server/recipes/extractor";
import { downloadPageImage, processRecipeImage, readRecipeImage, type RecipeImageSource } from "@/server/recipes/image";
import {
  deleteRecipeImages,
  keepTemporaryImages,
  listTemporaryImages,
  putRecipeImage,
  putTemporaryImage,
  readTemporaryImage,
} from "@/server/recipes/image-store";
import { extractPageContent, extractPageImages, looksLikeLogin } from "@/server/recipes/page-content";
import { createUploadId, readSource, readUploadId, signSource, type SignedSource } from "@/server/recipes/source-token";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export const RECIPE_DAILY_IMPORT_LIMIT = 30;
const NOT_FOUND = "Recipe not found";

export type RecipeImportSource =
  | { url: string }
  | { images: RecipeImageSource[] }
  | { photoTokens: string[] }
  | { uploadId: string };

export type RecipeScope = "all" | "family" | "shared";

type Viewer = { userId: string; familyId: string; personId: string; member: FamilyMember };

function importLimit() {
  const configured = Number(process.env.RECIPE_DAILY_IMPORT_LIMIT);
  return Number.isInteger(configured) && configured > 0 ? configured : RECIPE_DAILY_IMPORT_LIMIT;
}

async function findViewer(actor: Actor): Promise<Viewer | null> {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  const family = await getDefaultFamilyForUser(actor.userId);
  const member = family ? await getMembershipForUser(actor.userId, family.id) : null;
  return member ? { userId: actor.userId, familyId: member.familyId, personId: member.personId, member } : null;
}

async function requireViewer(actor: Actor): Promise<Viewer> {
  const viewer = await findViewer(actor);
  if (!viewer) {
    throw new ForbiddenError("Join or create a family to use recipes");
  }
  return viewer;
}

function present(viewer: Viewer, recipe: RecipeRecord): Recipe {
  return { ...recipe, canEdit: canEditRecipe(recipe, viewer.member), shared: recipe.familyId !== viewer.familyId };
}

function validate(input: RecipeInput) {
  try {
    return normalizeRecipe(input);
  } catch (error) {
    if (error instanceof RecipeInputError) {
      throw new ValidationError(error.message);
    }
    throw error;
  }
}

async function load(viewer: Viewer, id: string) {
  const recipe = await findRecipe(viewer.userId, await loadRecipeAudience(viewer.userId, viewer.familyId), id);
  if (!recipe) {
    throw new NotFoundError(NOT_FOUND);
  }
  return recipe;
}

async function loadEditable(actor: Actor, id: string) {
  const viewer = await requireViewer(actor);
  const recipe = await load(viewer, id);
  if (!canEditRecipe(recipe, viewer.member)) {
    throw new ForbiddenError("You cannot change this recipe");
  }
  return { viewer, recipe };
}

function found<T>(value: T | null): T {
  if (value === null) {
    throw new NotFoundError(NOT_FOUND);
  }
  return value;
}

function checkImageCount(count: number) {
  if (count < 1 || count > RECIPE_SOURCE_IMAGES_MAX) {
    throw new ValidationError(`Provide between 1 and ${RECIPE_SOURCE_IMAGES_MAX} photos`);
  }
}

function uploadFolder(viewer: Viewer, uploadId: unknown) {
  return `${viewer.personId}/upload-${readUploadId(viewer, uploadId)}`;
}

function normalizeUrl(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || raw.length > RECIPE_URL_MAX) {
    throw new ValidationError("Enter a valid page URL");
  }
  // People often paste links without a scheme or with an old http one.
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, "https:") : `https://${raw}`;
  const url = parsePageUrl(withScheme);
  url.hash = "";
  return url.toString();
}

async function findPageImage(page: { html: string; url: URL }): Promise<Buffer | null> {
  try {
    return await downloadPageImage(extractPageImages(page.html, page.url));
  } catch {
    return null;
  }
}

/** Whether the caller is a child and whether a parent allows them to use AI. */
export type ImportPolicy = (actor: Actor) => Promise<{ child: boolean; enabled: boolean }>;

export function createRecipesService(
  extractor: RecipeExtractor = catalogExtractor,
  policy: ImportPolicy = async () => ({ child: false, enabled: true }),
) {
  async function requireImport(actor: Actor) {
    const viewer = await requireViewer(actor);
    if (!extractor.available()) {
      throw new ValidationError(IMPORT_UNAVAILABLE);
    }
    const access = await policy(actor);
    if (!access.enabled) {
      throw new ForbiddenError("AI features are turned off for this account. You can still enter the recipe yourself.");
    }
    return { ...viewer, child: access.child };
  }

  async function claimImport(viewer: Viewer) {
    if (!(await claimRecipeImport(viewer.userId, viewer.familyId, importLimit()))) {
      throw new ValidationError("Your family has reached today's recipe import limit. Try again tomorrow or enter the recipe yourself.");
    }
  }

  /** Stages the main photo of a page. The import goes on without one if anything fails. */
  async function stagePageImage(viewer: Viewer & { child: boolean }, data: Buffer | null): Promise<string | null> {
    if (!data) {
      return null;
    }
    try {
      if (viewer.child && !(await extractor.childSafeImage(data))) {
        return null;
      }
      return await putTemporaryImage(viewer.personId, data);
    } catch (error) {
      console.error("Imported recipe photo was skipped", error instanceof Error ? error.message : error);
      return null;
    }
  }

  return {
    async list(actor: Actor, options: { scope?: RecipeScope; query?: string } = {}) {
      const viewer = await findViewer(actor);
      if (!viewer) {
        return { recipes: [] as Recipe[], hasFamily: false, canImport: false };
      }
      const audience = await loadRecipeAudience(viewer.userId, viewer.familyId);
      const scope = options.scope ?? "all";
      const recipes = (await listRecipes(viewer.userId, audience))
        .map((recipe) => present(viewer, recipe))
        .filter(
          (recipe) =>
            (scope === "all" || recipe.shared === (scope === "shared")) && recipeMatches(recipe, options.query ?? ""),
        );
      return { recipes, hasFamily: true, canImport: extractor.available() && (await policy(actor)).enabled };
    },

    async get(actor: Actor, id: string) {
      const viewer = await requireViewer(actor);
      return present(viewer, await load(viewer, id));
    },

    async create(actor: Actor, input: RecipeInput) {
      const viewer = await requireViewer(actor);
      const draft = validate(input);
      const source: Omit<SignedSource, "kind"> = input.sourceToken
        ? readSource(viewer, input.sourceToken, "source")
        : { url: null, images: [] };
      const kept = await keepTemporaryImages(viewer.familyId, source.images);
      let dish: string | undefined;
      if (source.dish && input.skipImportedImage !== true) {
        [dish] = await keepTemporaryImages(viewer.familyId, [source.dish]).catch((error: unknown) => {
          console.error("Imported recipe photo was not kept", error instanceof Error ? error.message : error);
          return [];
        });
      }
      let recipe: RecipeRecord;
      try {
        recipe = await createRecipe(viewer.userId, viewer, draft, {
          sourceUrl: source.url,
          sourceImageUrls: kept,
          ...(dish ? { imageUrl: dish } : {}),
        });
      } catch (error) {
        await deleteRecipeImages(dish ? [...kept, dish] : kept);
        throw error;
      }
      await deleteRecipeImages(source.dish ? [...source.images, source.dish] : source.images);
      return present(viewer, recipe);
    },

    async update(actor: Actor, id: string, input: RecipeInput) {
      const { viewer, recipe } = await loadEditable(actor, id);
      const draft = validate({ ...input, visibility: input.visibility ?? recipe.visibility });
      return present(viewer, found(await updateRecipe(viewer.userId, viewer.familyId, id, draft)));
    },

    async setVisibility(actor: Actor, id: string, visibility: unknown) {
      if (!isRecipeVisibility(visibility)) {
        throw new ValidationError("Choose immediate or extended family");
      }
      const { viewer } = await loadEditable(actor, id);
      return present(viewer, found(await setRecipeVisibility(viewer.userId, viewer.familyId, id, visibility)));
    },

    async remove(actor: Actor, id: string) {
      const { viewer } = await loadEditable(actor, id);
      await deleteRecipeImages(found(await deleteRecipe(viewer.userId, viewer.familyId, id)));
    },

    async setImage(actor: Actor, id: string, source: RecipeImageSource) {
      const { viewer } = await loadEditable(actor, id);
      const url = await putRecipeImage(viewer.familyId, await processRecipeImage(await readRecipeImage(source), "dish"));
      let change: Awaited<ReturnType<typeof setRecipeImage>>;
      try {
        change = await setRecipeImage(viewer.userId, viewer.familyId, id, url);
      } catch (error) {
        await deleteRecipeImages([url]);
        throw error;
      }
      if (!change) {
        await deleteRecipeImages([url]);
        throw new NotFoundError(NOT_FOUND);
      }
      if (change.previous) {
        await deleteRecipeImages([change.previous]);
      }
      return present(viewer, change.recipe);
    },

    async removeImage(actor: Actor, id: string) {
      const { viewer } = await loadEditable(actor, id);
      const change = found(await setRecipeImage(viewer.userId, viewer.familyId, id, null));
      if (change.previous) {
        await deleteRecipeImages([change.previous]);
      }
      return present(viewer, change.recipe);
    },

    /** Holds one photo temporarily so several can be sent without one oversized request. */
    async stagePhoto(actor: Actor, source: RecipeImageSource) {
      const viewer = await requireImport(actor);
      const url = await putTemporaryImage(viewer.personId, await processRecipeImage(await readRecipeImage(source), "source"));
      return { photoToken: signSource(viewer, { kind: "photo", url: null, images: [url] }), url };
    },

    async createUploadLink(actor: Actor) {
      const viewer = await requireImport(actor);
      const { id, expiresAt } = createUploadId(viewer);
      return {
        uploadId: id,
        url: new URL(`/recipes/upload/${id}`, appOrigin()).toString(),
        expiresAt: new Date(expiresAt).toISOString(),
      };
    },

    async listUploadPhotos(actor: Actor, uploadId: string) {
      const viewer = await requireViewer(actor);
      return listTemporaryImages(uploadFolder(viewer, uploadId));
    },

    async addUploadPhoto(actor: Actor, uploadId: string, source: RecipeImageSource) {
      const viewer = await requireViewer(actor);
      const folder = uploadFolder(viewer, uploadId);
      const existing = await listTemporaryImages(folder);
      if (existing.length >= RECIPE_SOURCE_IMAGES_MAX) {
        throw new ValidationError(`You can add up to ${RECIPE_SOURCE_IMAGES_MAX} photos`);
      }
      const url = await putTemporaryImage(folder, await processRecipeImage(await readRecipeImage(source), "source"));
      return [...existing, url];
    },

    async clearUploadPhotos(actor: Actor, uploadId: string) {
      const viewer = await requireViewer(actor);
      await deleteRecipeImages(await listTemporaryImages(uploadFolder(viewer, uploadId)));
    },

    /** Reads a recipe with the model. Nothing about the recipe is saved. */
    async preview(actor: Actor, source: RecipeImportSource): Promise<RecipePreview> {
      const viewer = await requireImport(actor);
      let input: ExtractionInput;
      let sourceUrl: string | null = null;
      let staged: string[] = [];
      let fresh: Buffer[] = [];
      let fetched: { html: string; url: URL } | null = null;

      if ("url" in source) {
        sourceUrl = normalizeUrl(source.url);
        const page = await downloadPage(sourceUrl);
        const content = extractPageContent(page.html);
        if (content.kind === "text" && looksLikeLogin(page.url)) {
          throw new ValidationError("That site requires a login. Try uploading a screenshot of the recipe instead.");
        }
        if (content.kind === "text" && content.content.length < 80) {
          throw new ValidationError("That page had no readable recipe. Try uploading a screenshot of the recipe instead.");
        }
        input = { page: content };
        fetched = page;
      } else if ("images" in source) {
        checkImageCount(source.images.length);
        fresh = await Promise.all(
          source.images.map(async (image) => processRecipeImage(await readRecipeImage(image), "source")),
        );
        input = { images: fresh };
      } else {
        if ("photoTokens" in source) {
          checkImageCount(source.photoTokens.length);
          staged = [...new Set(source.photoTokens.flatMap((token) => readSource(viewer, token, "photo").images))];
        } else {
          staged = (await listTemporaryImages(uploadFolder(viewer, source.uploadId))).slice(0, RECIPE_SOURCE_IMAGES_MAX);
          if (staged.length === 0) {
            throw new ValidationError("No photo has been uploaded yet. Open the upload link and add one first.");
          }
        }
        input = { images: await Promise.all(staged.map((url) => readTemporaryImage(url))) };
      }

      await claimImport(viewer);
      // The photo downloads while the model reads the recipe.
      const pageImage = fetched ? findPageImage(fetched) : null;
      const result = toPreviewDraft(await extractor.extract(input));
      if (viewer.child && !(await extractor.childSafe(JSON.stringify([result.draft, result.warnings])))) {
        throw new ValidationError("That recipe can't be imported. Ask a parent for help.");
      }
      if (fresh.length > 0) {
        staged = await Promise.all(fresh.map((data) => putTemporaryImage(viewer.personId, data)));
      }
      const dish = pageImage ? await stagePageImage(viewer, await pageImage) : null;
      return {
        ...result,
        sourceToken: signSource(viewer, { kind: "source", url: sourceUrl, images: staged, ...(dish ? { dish } : {}) }),
        sourceUrl,
        sourceImageUrls: staged,
        imageUrl: dish,
      };
    },
  };
}

export type RecipesService = ReturnType<typeof createRecipesService>;
