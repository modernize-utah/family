import {
  isFavoriteKind,
  type Favorite,
  type FavoriteDraft,
  type FavoriteDraftItem,
  type FavoriteItem,
  type FavoriteSentiment,
} from "@/lib/favorites";
import { asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import { isVisibility } from "@/server/privacy/constants";

type Row = Record<string, unknown>;

export type FavoriteChange = { favorite: Favorite; removedImages: string[] };

function mapItem(row: Row): FavoriteItem {
  return {
    id: asString(row.id),
    name: asString(row.name),
    link: asStringOrNull(row.link),
    imageUrl: asStringOrNull(row.imageUrl),
  };
}

function mapFavorite(row: Row, items: Row[]): Favorite {
  const kind = asString(row.kind);
  const visibility = asString(row.visibility);
  const own = items.filter((item) => item.favoriteId === row.id);
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    title: asString(row.title),
    kind: isFavoriteKind(kind) ? kind : "unranked",
    visibility: isVisibility(visibility) ? visibility : "private",
    preference: asString(row.preference),
    retiredAt: asIso(row.retiredAt),
    likes: own.filter((item) => item.sentiment !== "dislike").map(mapItem),
    dislikes: own.filter((item) => item.sentiment === "dislike").map(mapItem),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

async function loadItems(db: ScopedClient, favoriteIds: string[]): Promise<Row[]> {
  if (favoriteIds.length === 0) {
    return [];
  }
  return db.favoriteThingItem.findMany({
    where: { favoriteId: { in: favoriteIds } },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  });
}

async function loadMany(db: ScopedClient, where: Row): Promise<Favorite[]> {
  const rows = await db.favoriteThing.findMany({ where, orderBy: { createdAt: "asc" } });
  const items = await loadItems(
    db,
    rows.map((row) => asString(row.id)),
  );
  return rows.map((row) => mapFavorite(row, items));
}

async function loadOne(db: ScopedClient, where: Row): Promise<Favorite | null> {
  const row = await db.favoriteThing.findFirst({ where });
  return row ? mapFavorite(row, await loadItems(db, [asString(row.id)])) : null;
}

/** Serializes changes to one favorite so concurrent edits cannot interleave. */
async function lockOwned(db: ScopedClient, personId: string, favoriteId: string): Promise<Favorite | null> {
  await db.$queryRaw`SELECT "id" FROM "favorite_things" WHERE "id" = ${favoriteId} AND "person_id" = ${personId} FOR UPDATE`;
  return loadOne(db, { id: favoriteId, personId });
}

function imagesOf(favorite: Favorite): string[] {
  return [...favorite.likes, ...favorite.dislikes].flatMap((item) => (item.imageUrl ? [item.imageUrl] : []));
}

async function writeItems(
  db: ScopedClient,
  favorite: { id: string; personId: string },
  sentiment: FavoriteSentiment,
  items: FavoriteDraftItem[],
) {
  for (const [position, item] of items.entries()) {
    const data = { sentiment, name: item.name, link: item.link, position };
    if (item.id) {
      await db.favoriteThingItem.updateMany({ where: { id: item.id, favoriteId: favorite.id }, data });
    } else {
      await db.favoriteThingItem.create({
        data: { id: createId("fitem"), favoriteId: favorite.id, personId: favorite.personId, ...data },
      });
    }
  }
}

function fieldsOf(draft: FavoriteDraft) {
  return { title: draft.title, kind: draft.kind, visibility: draft.visibility, preference: draft.preference };
}

export async function listFavorites(userId: string, personId: string): Promise<Favorite[]> {
  return withScope({ type: "user", userId }, (db) => loadMany(db, { personId }));
}

export async function listPublicFavorites(slug: string, personId: string): Promise<Favorite[]> {
  return withScope({ type: "public-profile", slug }, (db) => loadMany(db, { personId, visibility: "public" }));
}

export async function findFavorite(userId: string, favoriteId: string): Promise<Favorite | null> {
  return withScope({ type: "user", userId }, (db) => loadOne(db, { id: favoriteId }));
}

export async function createFavorite(userId: string, personId: string, draft: FavoriteDraft): Promise<Favorite> {
  return withScope({ type: "user", userId }, async (db) => {
    const id = createId("fav");
    await db.favoriteThing.create({ data: { id, personId, ...fieldsOf(draft) } });
    await writeItems(db, { id, personId }, "like", draft.likes);
    await writeItems(db, { id, personId }, "dislike", draft.dislikes);
    return (await loadOne(db, { id })) as Favorite;
  });
}

export async function changeFavorite(
  userId: string,
  personId: string,
  favoriteId: string,
  change: (current: Favorite) => FavoriteDraft,
): Promise<FavoriteChange | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await lockOwned(db, personId, favoriteId);
    if (!current) {
      return null;
    }
    const draft = change(current);
    const kept = new Set([...draft.likes, ...draft.dislikes].flatMap((item) => (item.id ? [item.id] : [])));
    const removed = [...current.likes, ...current.dislikes].filter((item) => !kept.has(item.id));
    if (removed.length > 0) {
      await db.favoriteThingItem.deleteMany({
        where: { favoriteId, id: { in: removed.map((item) => item.id) } },
      });
    }
    await db.favoriteThing.updateMany({
      where: { id: favoriteId, personId },
      data: { ...fieldsOf(draft), updatedAt: new Date() },
    });
    await writeItems(db, current, "like", draft.likes);
    await writeItems(db, current, "dislike", draft.dislikes);
    return {
      favorite: (await loadOne(db, { id: favoriteId })) as Favorite,
      removedImages: removed.flatMap((item) => (item.imageUrl ? [item.imageUrl] : [])),
    };
  });
}

export async function setFavoriteRetired(
  userId: string,
  personId: string,
  favoriteId: string,
  retired: boolean,
): Promise<Favorite | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await lockOwned(db, personId, favoriteId);
    if (!current) {
      return null;
    }
    if (Boolean(current.retiredAt) === retired) {
      return current;
    }
    await db.favoriteThing.updateMany({
      where: { id: favoriteId, personId },
      data: { retiredAt: retired ? new Date() : null },
    });
    return loadOne(db, { id: favoriteId });
  });
}

export async function deleteFavorite(userId: string, personId: string, favoriteId: string): Promise<string[] | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await lockOwned(db, personId, favoriteId);
    if (!current) {
      return null;
    }
    await db.favoriteThing.deleteMany({ where: { id: favoriteId, personId } });
    return imagesOf(current);
  });
}

export async function setFavoriteItemImage(
  userId: string,
  personId: string,
  favoriteId: string,
  itemId: string,
  imageUrl: string | null,
): Promise<FavoriteChange | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const current = await lockOwned(db, personId, favoriteId);
    const item = current && [...current.likes, ...current.dislikes].find((entry) => entry.id === itemId);
    if (!item) {
      return null;
    }
    await db.favoriteThingItem.updateMany({ where: { id: itemId, favoriteId }, data: { imageUrl } });
    await db.favoriteThing.updateMany({ where: { id: favoriteId }, data: { updatedAt: new Date() } });
    return {
      favorite: (await loadOne(db, { id: favoriteId })) as Favorite,
      removedImages: item.imageUrl && item.imageUrl !== imageUrl ? [item.imageUrl] : [],
    };
  });
}
