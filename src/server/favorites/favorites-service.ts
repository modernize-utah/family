import {
  FavoriteInputError,
  favoriteMatches,
  normalizeFavorite,
  type Favorite,
  type FavoriteDraft,
  type FavoriteInput,
  type FavoriteItemInput,
  type FavoriteSentiment,
} from "@/lib/favorites";
import type { Actor } from "@/server/auth/actor";
import { findPersonById, listFamiliesForPerson } from "@/server/db/family-records";
import {
  changeFavorite,
  createFavorite,
  deleteFavorite,
  findFavorite,
  listFavorites,
  setFavoriteItemImage,
  setFavoriteRetired,
  type FavoriteChange,
} from "@/server/db/favorite-records";
import { canViewFavorite, listVisibleFavorites } from "@/server/favorites/access";
import { assertUploadSize, decodeBase64Image, processFavoriteImage } from "@/server/favorites/image";
import { downloadImage } from "@/server/favorites/image-download";
import { deleteFavoriteImages, putFavoriteImage } from "@/server/favorites/image-store";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { isAvatarContentType } from "@/server/profile/avatar";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type FavoriteStatus = "active" | "retired" | "all";
export type FavoriteImageSource = { file: File } | { url: string } | { base64: string };

/** `position` is 1-based within the item's list. */
export type FavoriteItemChange = {
  name?: string;
  link?: string | null;
  sentiment?: FavoriteSentiment;
  position?: number;
};

const NOT_FOUND = "Favorite not found";
const ITEM_NOT_FOUND = "Item not found";

async function requireOwner(actor: Actor) {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  const personId = await loadViewerPersonId(actor.userId);
  if (!personId) {
    throw new NotFoundError("Person not found");
  }
  return { userId: actor.userId, personId };
}

function validate(input: FavoriteInput, current?: Favorite): FavoriteDraft {
  let draft: FavoriteDraft;
  try {
    draft = normalizeFavorite(input);
  } catch (error) {
    if (error instanceof FavoriteInputError) {
      throw new ValidationError(error.message);
    }
    throw error;
  }
  const known = new Set(current ? [...current.likes, ...current.dislikes].map((item) => item.id) : []);
  for (const item of [...draft.likes, ...draft.dislikes]) {
    if (item.id && !known.has(item.id)) {
      throw new ValidationError(`Item ${item.id} does not belong to this favorite`);
    }
  }
  return draft;
}

function toInput(item: FavoriteItemInput): FavoriteItemInput {
  return { id: item.id, name: item.name, link: item.link };
}

function lists(current: Favorite) {
  return { like: current.likes.map(toInput), dislike: current.dislikes.map(toInput) };
}

function locate(groups: Record<FavoriteSentiment, FavoriteItemInput[]>, itemId: string) {
  for (const sentiment of ["like", "dislike"] as const) {
    const index = groups[sentiment].findIndex((item) => item.id === itemId);
    if (index >= 0) {
      return { sentiment, index };
    }
  }
  throw new NotFoundError(ITEM_NOT_FOUND);
}

function insert(list: FavoriteItemInput[], item: FavoriteItemInput, position: number | undefined, fallback: number) {
  if (position !== undefined && (!Number.isInteger(position) || position < 1)) {
    throw new ValidationError("Position must be 1 or greater");
  }
  const index = position === undefined ? fallback : Math.min(position - 1, list.length);
  list.splice(index, 0, item);
}

/** An existing item sent without a `link` keeps its current link. */
function keepLinks(items: FavoriteItemInput[] | undefined, current: Favorite, fallback: FavoriteItemInput[]) {
  if (items === undefined) {
    return fallback.map(toInput);
  }
  if (!Array.isArray(items)) {
    return items;
  }
  const links = new Map([...current.likes, ...current.dislikes].map((item) => [item.id, item.link]));
  return items.map((item) =>
    item && item.id && item.link === undefined ? { ...item, link: links.get(item.id) ?? null } : item,
  );
}

async function finish(change: FavoriteChange | null, missing = NOT_FOUND): Promise<Favorite> {
  if (!change) {
    throw new NotFoundError(missing);
  }
  await deleteFavoriteImages(change.removedImages);
  return change.favorite;
}

async function apply(actor: Actor, favoriteId: string, change: (current: Favorite) => FavoriteInput) {
  const { userId, personId } = await requireOwner(actor);
  return finish(await changeFavorite(userId, personId, favoriteId, (current) => validate(change(current), current)));
}

async function readSource(source: FavoriteImageSource): Promise<Buffer> {
  if ("url" in source) {
    return downloadImage(source.url);
  }
  if ("base64" in source) {
    return decodeBase64Image(source.base64);
  }
  if (!isAvatarContentType(source.file.type)) {
    throw new ValidationError("Image must be a JPEG, PNG, or WebP image");
  }
  assertUploadSize(source.file.size);
  return Buffer.from(await source.file.arrayBuffer());
}

export function createFavoritesService() {
  return {
    async list(actor: Actor, options: { personId?: string; status?: FavoriteStatus; query?: string } = {}) {
      const { userId, personId: ownId } = await requireOwner(actor);
      const personId = options.personId || ownId;
      let favorites: Favorite[];
      if (personId === ownId) {
        favorites = await listFavorites(userId, ownId);
      } else {
        const index = await loadRelationshipIndex(userId);
        const person = await findPersonById(userId, personId);
        if (
          !person ||
          (!index.extended.has(person.id) &&
            !index.parentedChildren.has(person.id) &&
            (await listFamiliesForPerson(userId, person.id)).length === 0)
        ) {
          throw new NotFoundError("Person not found");
        }
        favorites = await listVisibleFavorites(userId, person.id, index);
      }
      const status = options.status ?? "all";
      return favorites.filter(
        (favorite) =>
          (status === "all" || (status === "retired") === Boolean(favorite.retiredAt)) &&
          favoriteMatches(favorite, options.query ?? ""),
      );
    },

    async get(actor: Actor, favoriteId: string) {
      const { userId, personId } = await requireOwner(actor);
      const favorite = await findFavorite(userId, favoriteId);
      if (!favorite) {
        throw new NotFoundError(NOT_FOUND);
      }
      if (favorite.personId !== personId && !canViewFavorite(favorite, await loadRelationshipIndex(userId))) {
        throw new NotFoundError(NOT_FOUND);
      }
      return favorite;
    },

    async create(actor: Actor, input: FavoriteInput) {
      const { userId, personId } = await requireOwner(actor);
      return createFavorite(userId, personId, validate(input));
    },

    async update(actor: Actor, favoriteId: string, patch: Partial<FavoriteInput>) {
      return apply(actor, favoriteId, (current) => ({
        title: patch.title ?? current.title,
        kind: patch.kind ?? current.kind,
        visibility: patch.visibility ?? current.visibility,
        preference: patch.preference ?? current.preference,
        likes: keepLinks(patch.likes, current, current.likes),
        dislikes: keepLinks(patch.dislikes, current, current.dislikes),
      }));
    },

    async addItem(actor: Actor, favoriteId: string, item: FavoriteItemChange & { name: string }) {
      return apply(actor, favoriteId, (current) => {
        const groups = lists(current);
        const list = groups[item.sentiment ?? "like"];
        insert(list, { name: item.name, link: item.link ?? null }, item.position, list.length);
        return { ...current, likes: groups.like, dislikes: groups.dislike };
      });
    },

    async updateItem(actor: Actor, favoriteId: string, itemId: string, change: FavoriteItemChange) {
      return apply(actor, favoriteId, (current) => {
        const groups = lists(current);
        const { sentiment, index } = locate(groups, itemId);
        const [item] = groups[sentiment].splice(index, 1);
        const target = change.sentiment ?? sentiment;
        insert(
          groups[target],
          { id: item.id, name: change.name ?? item.name, link: change.link === undefined ? item.link : change.link },
          change.position,
          target === sentiment ? index : groups[target].length,
        );
        return { ...current, likes: groups.like, dislikes: groups.dislike };
      });
    },

    async removeItem(actor: Actor, favoriteId: string, itemId: string) {
      return apply(actor, favoriteId, (current) => {
        const groups = lists(current);
        const { sentiment, index } = locate(groups, itemId);
        groups[sentiment].splice(index, 1);
        return { ...current, likes: groups.like, dislikes: groups.dislike };
      });
    },

    async setRetired(actor: Actor, favoriteId: string, retired: boolean) {
      const { userId, personId } = await requireOwner(actor);
      const favorite = await setFavoriteRetired(userId, personId, favoriteId, retired);
      if (!favorite) {
        throw new NotFoundError(NOT_FOUND);
      }
      return favorite;
    },

    async remove(actor: Actor, favoriteId: string) {
      const { userId, personId } = await requireOwner(actor);
      const images = await deleteFavorite(userId, personId, favoriteId);
      if (!images) {
        throw new NotFoundError(NOT_FOUND);
      }
      await deleteFavoriteImages(images);
    },

    async setImage(actor: Actor, favoriteId: string, itemId: string, source: FavoriteImageSource) {
      const { userId, personId } = await requireOwner(actor);
      const favorite = await findFavorite(userId, favoriteId);
      if (!favorite || favorite.personId !== personId) {
        throw new NotFoundError(NOT_FOUND);
      }
      locate(lists(favorite), itemId);
      const url = await putFavoriteImage(personId, await processFavoriteImage(await readSource(source)));
      let change: FavoriteChange | null;
      try {
        change = await setFavoriteItemImage(userId, personId, favoriteId, itemId, url);
      } catch (error) {
        await deleteFavoriteImages([url]);
        throw error;
      }
      if (!change) {
        await deleteFavoriteImages([url]);
      }
      return finish(change, ITEM_NOT_FOUND);
    },

    async removeImage(actor: Actor, favoriteId: string, itemId: string) {
      const { userId, personId } = await requireOwner(actor);
      return finish(await setFavoriteItemImage(userId, personId, favoriteId, itemId, null), ITEM_NOT_FOUND);
    },
  };
}

export type FavoritesService = ReturnType<typeof createFavoritesService>;
