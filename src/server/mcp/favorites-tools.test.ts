import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Actor } from "@/server/auth/actor";
import type { FavoritesService } from "@/server/favorites/favorites-service";
import { createFamilyMcpServer } from "@/server/mcp/create-family-server";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import { NotFoundError } from "@/server/tenancy/errors";

const actor: Actor = { tenantId: "t1", userId: "u1", method: "api-key" };
const favorite = { id: "f1", title: "Candy" };
const service = {
  list: jest.fn(async () => [favorite]),
  get: jest.fn(async () => favorite),
  create: jest.fn(async () => favorite),
  update: jest.fn(async () => favorite),
  addItem: jest.fn(async () => favorite),
  updateItem: jest.fn(async () => favorite),
  removeItem: jest.fn(async () => favorite),
  setRetired: jest.fn(async () => favorite),
  remove: jest.fn(async () => undefined),
  setImage: jest.fn(async () => favorite),
  removeImage: jest.fn(async () => favorite),
};
const fields = { visiblePeople: jest.fn(async () => [{ personId: "p1", name: "Me", self: true }]) };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rpc(method: string, params: object, caller: Actor = actor): Promise<any> {
  const handler = createMcpHandler(() =>
    createFamilyMcpServer(caller, {} as NotesService, fields as unknown as FieldsService, service as unknown as FavoritesService),
  );
  const response = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data:"));
  return JSON.parse(data ? data.slice(5) : body).result;
}

const call = (name: string, args: object = {}) => rpc("tools/call", { name, arguments: args });

beforeEach(() => jest.clearAllMocks());

it("exposes favorites tools only to user-bound keys", async () => {
  const { tools } = await rpc("tools/list", {});
  const names = tools.map((tool: { name: string }) => tool.name).filter((name: string) => name.startsWith("favorites_"));
  expect(names).toHaveLength(13);
  expect(tools.find((tool: { name: string }) => tool.name === "favorites_delete").annotations.destructiveHint).toBe(true);
  const anonymous = await rpc("tools/list", {}, { ...actor, userId: null });
  expect(anonymous.tools.some((tool: { name: string }) => tool.name.startsWith("favorites_"))).toBe(false);
});

it("passes calls through to the service", async () => {
  const ids = { favoriteId: "f1", itemId: "i1" };
  expect((await call("favorites_people")).structuredContent.people).toHaveLength(1);
  await call("favorites_list", { status: "active" });
  expect(service.list).toHaveBeenCalledWith(actor, { status: "active" });
  await call("favorites_create", { title: "Candy", likes: [{ name: "Sprees" }] });
  expect(service.create).toHaveBeenCalledWith(actor, { title: "Candy", likes: [{ name: "Sprees" }] });
  await call("favorites_update", { favoriteId: "f1", title: "Sweets" });
  expect(service.update).toHaveBeenCalledWith(actor, "f1", { title: "Sweets" });
  await call("favorites_update_item", { ...ids, position: 1 });
  expect(service.updateItem).toHaveBeenCalledWith(actor, "f1", "i1", { position: 1 });
  await call("favorites_retire", { favoriteId: "f1" });
  expect(service.setRetired).toHaveBeenCalledWith(actor, "f1", true);
  await call("favorites_set_item_image", { ...ids, imageUrl: "https://example.com/a.png" });
  expect(service.setImage).toHaveBeenCalledWith(actor, "f1", "i1", { url: "https://example.com/a.png" });
  expect((await call("favorites_delete", { favoriteId: "f1" })).structuredContent).toEqual({ deleted: true, favoriteId: "f1" });
});

it("returns readable errors", async () => {
  service.get.mockRejectedValueOnce(new NotFoundError("Favorite not found"));
  expect(await call("favorites_get", { favoriteId: "x" })).toMatchObject({
    isError: true,
    content: [{ text: "Favorite not found" }],
  });
  const both = await call("favorites_set_item_image", { favoriteId: "f1", itemId: "i1" });
  expect(both.isError).toBe(true);
  expect(service.setImage).not.toHaveBeenCalled();
});
