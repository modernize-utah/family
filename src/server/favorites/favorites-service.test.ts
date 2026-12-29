import sharp from "sharp";
import type { Favorite, FavoriteDraft, FavoriteItem } from "@/lib/favorites";
import type { Actor } from "@/server/auth/actor";
import * as records from "@/server/db/favorite-records";
import { createFavoritesService } from "@/server/favorites/favorites-service";
import { downloadImage } from "@/server/favorites/image-download";
import { deleteFavoriteImages, putFavoriteImage } from "@/server/favorites/image-store";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { buildRelationshipIndex } from "@/server/privacy/visibility";
import { NotFoundError, ValidationError } from "@/server/tenancy/errors";

jest.mock("../db/favorite-records");
jest.mock("../db/family-records", () => ({
  findPersonById: async (_user: string, id: string) => ({ id }),
  listFamiliesForPerson: async () => [],
}));
jest.mock("../privacy/graph", () => ({ loadRelationshipIndex: jest.fn(), loadViewerPersonId: jest.fn() }));
jest.mock("./image-store", () => ({ putFavoriteImage: jest.fn(), deleteFavoriteImages: jest.fn() }));
jest.mock("./image-download", () => ({ downloadImage: jest.fn() }));

const actor: Actor = { tenantId: "t1", userId: "u1", method: "api-key" };
const db = jest.mocked(records);
const service = createFavoritesService();
let store: Favorite[] = [];
let counter = 0;

function build(personId: string, draft: FavoriteDraft, current?: Favorite): Favorite {
  const images = new Map([...(current?.likes ?? []), ...(current?.dislikes ?? [])].map((i) => [i.id, i.imageUrl]));
  const items = (list: FavoriteDraft["likes"]): FavoriteItem[] =>
    list.map((i) => ({ id: i.id ?? `i${(counter += 1)}`, name: i.name, link: i.link, imageUrl: (i.id && images.get(i.id)) || null }));
  return {
    id: current?.id ?? `f${(counter += 1)}`,
    personId,
    retiredAt: current?.retiredAt ?? null,
    createdAt: "",
    updatedAt: "",
    ...draft,
    likes: items(draft.likes),
    dislikes: items(draft.dislikes),
  };
}

const owned = (personId: string, id: string) => store.find((f) => f.id === id && f.personId === personId);
const images = (f: Favorite) => [...f.likes, ...f.dislikes].flatMap((i) => (i.imageUrl ? [i.imageUrl] : []));
function save(f: Favorite) {
  store = store.map((entry) => (entry.id === f.id ? f : entry));
  return f;
}

beforeEach(() => {
  jest.resetAllMocks();
  store = [];
  jest.mocked(loadViewerPersonId).mockResolvedValue("me");
  jest.mocked(loadRelationshipIndex).mockResolvedValue(
    buildRelationshipIndex(
      "me",
      [
        { familyId: "a", personId: "me", kinship: "child", accessRole: "viewer", userId: "u1" },
        { familyId: "a", personId: "sib", kinship: "child", accessRole: "viewer", userId: "u2" },
        { familyId: "b", personId: "cousin", kinship: "child", accessRole: "viewer", userId: "u3" },
      ],
      [{ fromFamilyId: "a", toFamilyId: "b" }],
    ),
  );
  jest.mocked(putFavoriteImage).mockResolvedValue("https://img/new");
  db.listFavorites.mockImplementation(async (_u, p) => store.filter((f) => f.personId === p));
  db.findFavorite.mockImplementation(async (_u, id) => store.find((f) => f.id === id) ?? null);
  db.createFavorite.mockImplementation(async (_u, p, draft) => {
    const f = build(p, draft);
    store.push(f);
    return f;
  });
  db.changeFavorite.mockImplementation(async (_u, p, id, change) => {
    const current = owned(p, id);
    if (!current) return null;
    const favorite = save(build(p, change(current), current));
    return { favorite, removedImages: images(current).filter((url) => !images(favorite).includes(url)) };
  });
  db.setFavoriteRetired.mockImplementation(async (_u, p, id, retired) => {
    const current = owned(p, id);
    return current ? save({ ...current, retiredAt: retired ? "2026-12-29T00:00:00Z" : null }) : null;
  });
  db.deleteFavorite.mockImplementation(async (_u, p, id) => {
    const current = owned(p, id);
    store = store.filter((f) => f !== current);
    return current ? images(current) : null;
  });
  db.setFavoriteItemImage.mockImplementation(async (_u, p, id, itemId, url) => {
    const current = owned(p, id);
    const item = current && [...current.likes, ...current.dislikes].find((i) => i.id === itemId);
    if (!current || !item) return null;
    const swap = (list: FavoriteItem[]) => list.map((i) => (i.id === itemId ? { ...i, imageUrl: url } : i));
    return {
      favorite: save({ ...current, likes: swap(current.likes), dislikes: swap(current.dislikes) }),
      removedImages: item.imageUrl ? [item.imageUrl] : [],
    };
  });
});

function seed(personId: string, visibility: Favorite["visibility"]) {
  const f = build(personId, { title: visibility, kind: "unranked", visibility, preference: "x", likes: [{ name: "A", link: null }], dislikes: [] });
  store.push(f);
  return f;
}

const png = () =>
  sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#f00" } })
    .withMetadata({ exif: { IFD0: { Copyright: "secret" } } })
    .jpeg()
    .toBuffer();

it("filters other people's favorites by visibility", async () => {
  for (const v of ["public", "immediate", "extended", "private"] as const) {
    seed("sib", v);
    seed("cousin", v);
  }
  expect((await service.list(actor, { personId: "sib" })).map((f) => f.title)).toEqual(["public", "immediate", "extended"]);
  expect((await service.list(actor, { personId: "cousin" })).map((f) => f.title)).toEqual(["public", "extended"]);
  await expect(service.list(actor, { personId: "stranger" })).rejects.toThrow(NotFoundError);
  const hidden = store.find((f) => f.visibility === "private")!;
  await expect(service.get(actor, hidden.id)).rejects.toThrow(NotFoundError);
});

it("only lets the owner change a favorite", async () => {
  const other = seed("sib", "public");
  const itemId = other.likes[0].id;
  await expect(service.get(actor, other.id)).resolves.toEqual(other);
  await expect(service.update(actor, other.id, { title: "x" })).rejects.toThrow(NotFoundError);
  await expect(service.setRetired(actor, other.id, true)).rejects.toThrow(NotFoundError);
  await expect(service.remove(actor, other.id)).rejects.toThrow(NotFoundError);
  await expect(service.setImage(actor, other.id, itemId, { url: "https://example.com/a.png" })).rejects.toThrow(NotFoundError);
  expect(downloadImage).not.toHaveBeenCalled();
});

it("edits, reorders, and moves items", async () => {
  const f = await service.create(actor, { title: "Ice Cream", kind: "ranked", likes: [{ name: "A", link: "a.com" }, { name: "B" }] });
  const [a, b] = f.likes;
  let next = await service.addItem(actor, f.id, { name: "C", position: 1 });
  expect(next.likes.map((i) => i.name)).toEqual(["C", "A", "B"]);
  next = await service.updateItem(actor, f.id, b.id, { position: 2 });
  expect(next.likes.map((i) => i.name)).toEqual(["C", "B", "A"]);
  next = await service.updateItem(actor, f.id, a.id, { sentiment: "dislike" });
  expect(next.dislikes).toEqual([a]);
  next = await service.update(actor, f.id, { dislikes: [{ id: a.id, name: "A2" }] });
  expect(next.dislikes[0]).toMatchObject({ id: a.id, name: "A2", link: "https://a.com/" });
  await expect(service.update(actor, f.id, { likes: [{ id: "nope", name: "X" }] })).rejects.toThrow(ValidationError);
  await expect(service.create(actor, { title: "X", likes: [{ id: a.id, name: "X" }] })).rejects.toThrow(ValidationError);
  await expect(service.removeItem(actor, f.id, "nope")).rejects.toThrow(NotFoundError);
});

it("retires and filters", async () => {
  const f = await service.create(actor, { title: "Lego", preference: "Technic" });
  await service.setRetired(actor, f.id, true);
  expect(await service.list(actor, { status: "active" })).toHaveLength(0);
  expect(await service.list(actor, { status: "retired", query: "technic" })).toHaveLength(1);
});

it("re-encodes images without metadata and cleans them up", async () => {
  const f = seed("me", "immediate");
  const itemId = f.likes[0].id;
  await service.setImage(actor, f.id, itemId, { base64: (await png()).toString("base64") });
  const meta = await sharp(jest.mocked(putFavoriteImage).mock.calls[0][1]).metadata();
  expect(meta).toMatchObject({ format: "webp", width: 1200, height: 600 });
  expect(meta.exif).toBeUndefined();

  await service.update(actor, f.id, { likes: [{ id: itemId, name: "Renamed" }] });
  expect(deleteFavoriteImages).toHaveBeenLastCalledWith([]);
  await service.removeItem(actor, f.id, itemId);
  expect(deleteFavoriteImages).toHaveBeenLastCalledWith(["https://img/new"]);
});

it("rejects non-images and removes an upload whose item vanished", async () => {
  const f = seed("me", "immediate");
  const itemId = f.likes[0].id;
  await expect(
    service.setImage(actor, f.id, itemId, { base64: Buffer.from("<svg></svg>").toString("base64") }),
  ).rejects.toThrow(ValidationError);
  jest.mocked(downloadImage).mockResolvedValue(await png());
  db.setFavoriteItemImage.mockResolvedValueOnce(null);
  await expect(service.setImage(actor, f.id, itemId, { url: "https://example.com/a.jpg" })).rejects.toThrow(NotFoundError);
  expect(deleteFavoriteImages).toHaveBeenCalledWith(["https://img/new"]);
});
