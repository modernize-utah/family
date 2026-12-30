import type { Interest, InterestDraft } from "@/lib/interests";
import type { Actor } from "@/server/auth/actor";
import * as records from "@/server/db/interest-records";
import { createInterestsService } from "@/server/interests/interests-service";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { buildRelationshipIndex } from "@/server/privacy/visibility";
import { NotFoundError, ValidationError } from "@/server/tenancy/errors";

jest.mock("../db/interest-records");
jest.mock("../db/family-records", () => ({
  findPersonById: async (_user: string, id: string) => ({ id }),
  listFamiliesForPerson: async () => [],
}));
jest.mock("../privacy/graph", () => ({ loadRelationshipIndex: jest.fn(), loadViewerPersonId: jest.fn() }));

const actor: Actor = { tenantId: "t1", userId: "u1", method: "api-key" };
const db = jest.mocked(records);
const service = createInterestsService();
let store: Interest[] = [];
let counter = 0;

function build(personId: string, draft: InterestDraft, current?: Interest): Interest {
  return {
    id: current?.id ?? `i${(counter += 1)}`,
    personId,
    createdAt: "",
    updatedAt: "",
    ...draft,
  };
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
  db.listInterests.mockImplementation(async (_u, p) => store.filter((interest) => interest.personId === p));
  db.findInterest.mockImplementation(async (_u, id) => store.find((interest) => interest.id === id) ?? null);
  db.createInterest.mockImplementation(async (_u, p, draft) => {
    const interest = build(p, draft);
    store.push(interest);
    return interest;
  });
  db.updateInterest.mockImplementation(async (_u, p, id, draft) => {
    const current = store.find((interest) => interest.id === id && interest.personId === p);
    if (!current) {
      return null;
    }
    const saved = build(p, draft, current);
    store = store.map((interest) => (interest.id === id ? saved : interest));
    return saved;
  });
  db.deleteInterest.mockImplementation(async (_u, p, id) => {
    const current = store.find((interest) => interest.id === id && interest.personId === p);
    store = store.filter((interest) => interest !== current);
    return Boolean(current);
  });
});

function seed(personId: string, visibility: Interest["visibility"], extra: Partial<InterestDraft> = {}) {
  const interest = build(personId, {
    kind: extra.kind ?? "interested",
    name: extra.name ?? visibility,
    description: extra.description ?? "",
    level: extra.level ?? 3,
    visibility,
  });
  store.push(interest);
  return interest;
}

it("filters other people's interests by visibility", async () => {
  for (const visibility of ["public", "immediate", "extended", "private"] as const) {
    seed("sib", visibility);
    seed("cousin", visibility);
  }
  expect((await service.list(actor, { personId: "sib" })).map((interest) => interest.name)).toEqual([
    "public",
    "immediate",
    "extended",
  ]);
  expect((await service.list(actor, { personId: "cousin" })).map((interest) => interest.name)).toEqual(["public", "extended"]);
  await expect(service.list(actor, { personId: "stranger" })).rejects.toThrow(NotFoundError);
  const hidden = store.find((interest) => interest.visibility === "private")!;
  await expect(service.get(actor, hidden.id)).rejects.toThrow(NotFoundError);
});

it("creates interested and not-interested entries for the owner", async () => {
  const reading = await service.create(actor, {
    kind: "interested",
    name: "Reading",
    description: "Fantasy novels",
    level: 4,
  });
  const math = await service.create(actor, {
    kind: "not_interested",
    name: "Math",
    description: "Algebra",
    level: 5,
  });
  expect(reading).toMatchObject({ personId: "me", kind: "interested", name: "Reading", level: 4, visibility: "immediate" });
  expect(math).toMatchObject({ kind: "not_interested", name: "Math", level: 5 });
  await expect(service.create(actor, { kind: "interested", name: "reading", level: 2 })).rejects.toThrow(ValidationError);
});

it("only lets the owner change an interest", async () => {
  const other = seed("sib", "public", { name: "Chess" });
  await expect(service.get(actor, other.id)).resolves.toEqual(other);
  await expect(service.update(actor, other.id, { name: "Go" })).rejects.toThrow(NotFoundError);
  await expect(service.remove(actor, other.id)).rejects.toThrow(NotFoundError);
});

it("updates and deletes an owned interest", async () => {
  const created = await service.create(actor, { kind: "interested", name: "Reading", level: 3 });
  const updated = await service.update(actor, created.id, { description: "Le Guin", level: 5 });
  expect(updated).toMatchObject({ name: "Reading", description: "Le Guin", level: 5 });
  await service.remove(actor, created.id);
  expect(await service.list(actor)).toEqual([]);
});
