import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Actor } from "@/server/auth/actor";
import type { InterestsService } from "@/server/interests/interests-service";
import { createFamilyMcpServer } from "@/server/mcp/create-family-server";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import { NotFoundError } from "@/server/tenancy/errors";

const actor: Actor = { tenantId: "t1", userId: "u1", method: "api-key" };
const interest = { id: "i1", name: "Reading", kind: "interested", level: 4 };
const service = {
  list: jest.fn(async () => [interest]),
  get: jest.fn(async () => interest),
  create: jest.fn(async () => interest),
  update: jest.fn(async () => interest),
  remove: jest.fn(async () => undefined),
};
const fields = { visiblePeople: jest.fn(async () => [{ personId: "p1", name: "Me", self: true }]) };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rpc(method: string, params: object, caller: Actor = actor): Promise<any> {
  const handler = createMcpHandler(() =>
    createFamilyMcpServer(
      caller,
      {} as NotesService,
      fields as unknown as FieldsService,
      undefined,
      undefined,
      service as unknown as InterestsService,
    ),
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

it("exposes interests tools only to user-bound keys", async () => {
  const { tools } = await rpc("tools/list", {});
  const names = tools.map((tool: { name: string }) => tool.name).filter((name: string) => name.startsWith("interests_"));
  expect(names).toHaveLength(5);
  expect(tools.find((tool: { name: string }) => tool.name === "interests_delete").annotations.destructiveHint).toBe(true);
  const anonymous = await rpc("tools/list", {}, { ...actor, userId: null });
  expect(anonymous.tools.some((tool: { name: string }) => tool.name.startsWith("interests_"))).toBe(false);
});

it("creates interested and not-interested entries through the service", async () => {
  await call("interests_list", { kind: "interested" });
  expect(service.list).toHaveBeenCalledWith(actor, { kind: "interested" });
  await call("interests_create", { kind: "interested", name: "Reading", description: "Fantasy novels", level: 4 });
  expect(service.create).toHaveBeenCalledWith(actor, {
    kind: "interested",
    name: "Reading",
    description: "Fantasy novels",
    level: 4,
  });
  await call("interests_create", { kind: "not_interested", name: "Math", description: "Algebra", level: 5 });
  expect(service.create).toHaveBeenCalledWith(actor, {
    kind: "not_interested",
    name: "Math",
    description: "Algebra",
    level: 5,
  });
  await call("interests_update", { interestId: "i1", level: 5 });
  expect(service.update).toHaveBeenCalledWith(actor, "i1", { level: 5 });
  expect((await call("interests_delete", { interestId: "i1" })).structuredContent).toEqual({ deleted: true, interestId: "i1" });
});

it("returns readable errors", async () => {
  service.get.mockRejectedValueOnce(new NotFoundError("Interest not found"));
  expect(await call("interests_get", { interestId: "x" })).toMatchObject({
    isError: true,
    content: [{ text: "Interest not found" }],
  });
});
