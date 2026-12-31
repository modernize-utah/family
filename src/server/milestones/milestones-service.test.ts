import type { Milestone, MilestoneDraft } from "@/lib/milestones";
import type { Actor } from "@/server/auth/actor";
import * as records from "@/server/db/milestone-records";
import { createMilestonesService } from "@/server/milestones/milestones-service";
import { loadRelationshipIndex, loadViewerPersonId } from "@/server/privacy/graph";
import { buildRelationshipIndex } from "@/server/privacy/visibility";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

jest.mock("@vercel/functions", () => ({ metric: jest.fn() }));
jest.mock("../db/milestone-records");
jest.mock("../db/family-records", () => ({
  findPersonById: async (_user: string, id: string) => ({ id }),
  listFamiliesForPerson: async () => [],
}));
jest.mock("../privacy/graph", () => ({ loadRelationshipIndex: jest.fn(), loadViewerPersonId: jest.fn() }));
jest.mock("../chat/attachment-processing", () => ({
  processMessageAttachment: async (name: string, data: Buffer) => ({
    filename: name,
    mediaType: "application/pdf",
    size: data.length,
    width: null,
    height: null,
    data,
  }),
  messageAttachmentResponse: (file: { data: Buffer }) => new Response(Uint8Array.from(file.data)),
}));

const actor: Actor = { tenantId: "t1", userId: "u1", method: "api-key" };
const db = jest.mocked(records);
const service = createMilestonesService();
let store: Milestone[] = [];
let files: Array<{ id: string; milestoneId: string; personId: string; filename: string; mediaType: string; size: number; width: number | null; height: number | null; data: Buffer }> = [];
let counter = 0;

const draft = (extra: Partial<MilestoneDraft> = {}): MilestoneDraft => ({
  name: extra.name ?? "Baptism",
  type: extra.type ?? "baptism",
  detail: extra.detail ?? "",
  description: extra.description ?? "Joined the church",
  location: extra.location ?? "Chapel",
  date: extra.date ?? "2018-06-02",
  visibility: extra.visibility ?? "immediate",
});

function build(personId: string, next: MilestoneDraft, current?: Milestone): Milestone {
  return {
    id: current?.id ?? `m${(counter += 1)}`,
    personId,
    attachments: current?.attachments ?? [],
    createdAt: "",
    updatedAt: "",
    ...next,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  store = [];
  files = [];
  jest.mocked(loadViewerPersonId).mockResolvedValue("parent");
  jest.mocked(loadRelationshipIndex).mockResolvedValue(
    buildRelationshipIndex("parent", [
      { familyId: "a", personId: "parent", kinship: "father", accessRole: "owner", userId: "u1" },
      { familyId: "a", personId: "child", kinship: "daughter", accessRole: "viewer", userId: "u2" },
      { familyId: "a", personId: "sib", kinship: "son", accessRole: "viewer", userId: "u3" },
    ]),
  );
  db.listMilestones.mockImplementation(async (_u, personId) => store.filter((milestone) => milestone.personId === personId));
  db.findMilestone.mockImplementation(async (_u, id) => store.find((milestone) => milestone.id === id) ?? null);
  db.createMilestone.mockImplementation(async (_u, personId, next) => {
    const milestone = build(personId, next);
    store.push(milestone);
    return milestone;
  });
  db.updateMilestone.mockImplementation(async (_u, personId, id, next) => {
    const current = store.find((milestone) => milestone.id === id && milestone.personId === personId);
    if (!current) {
      return null;
    }
    const saved = build(personId, next, current);
    store = store.map((milestone) => (milestone.id === id ? saved : milestone));
    return saved;
  });
  db.deleteMilestone.mockImplementation(async (_u, personId, id) => {
    const current = store.find((milestone) => milestone.id === id && milestone.personId === personId);
    store = store.filter((milestone) => milestone !== current);
    return Boolean(current);
  });
  db.listAttachmentUsage.mockImplementation(async (_u, milestoneId) => ({
    count: files.filter((file) => file.milestoneId === milestoneId).length,
    bytes: files.filter((file) => file.milestoneId === milestoneId).reduce((sum, file) => sum + file.size, 0),
  }));
  db.createMilestoneAttachment.mockImplementation(async (_u, personId, milestoneId, file) => {
    const saved = { id: `f${files.length + 1}`, milestoneId, personId, ...file };
    files.push(saved);
    const milestone = store.find((item) => item.id === milestoneId);
    milestone?.attachments.push({
      id: saved.id,
      filename: saved.filename,
      mediaType: saved.mediaType,
      size: saved.size,
      width: saved.width,
      height: saved.height,
    });
    return saved;
  });
});

function seed(personId: string, visibility: Milestone["visibility"], extra: Partial<MilestoneDraft> = {}) {
  const milestone = build(personId, draft({ ...extra, visibility, name: extra.name ?? visibility }));
  store.push(milestone);
  return milestone;
}

it("lets a parent manage a child's milestones and hides private ones from a sibling", async () => {
  const created = await service.create(actor, { ...draft(), personId: "child" });
  expect(created.personId).toBe("child");
  expect((await service.list(actor, { personId: "child" })).canEdit).toBe(true);

  jest.mocked(loadViewerPersonId).mockResolvedValue("sib");
  jest.mocked(loadRelationshipIndex).mockResolvedValue(
    buildRelationshipIndex("sib", [
      { familyId: "a", personId: "parent", kinship: "father", accessRole: "owner", userId: "u1" },
      { familyId: "a", personId: "child", kinship: "daughter", accessRole: "viewer", userId: "u2" },
      { familyId: "a", personId: "sib", kinship: "son", accessRole: "viewer", userId: "u3" },
    ]),
  );
  seed("child", "private", { name: "Private blessing" });
  seed("child", "immediate", { name: "Family baptism" });
  const listed = await service.list(actor, { personId: "child" });
  expect(listed.canEdit).toBe(false);
  expect(listed.milestones.map((milestone) => milestone.name)).toEqual(["Baptism", "Family baptism"]);
  await expect(service.update(actor, created.id, { name: "Nope" })).rejects.toThrow(NotFoundError);
});

it("rejects writes for someone who is not the owner or a parent", async () => {
  jest.mocked(loadViewerPersonId).mockResolvedValue("sib");
  jest.mocked(loadRelationshipIndex).mockResolvedValue(
    buildRelationshipIndex("sib", [
      { familyId: "a", personId: "parent", kinship: "father", accessRole: "owner", userId: "u1" },
      { familyId: "a", personId: "child", kinship: "daughter", accessRole: "viewer", userId: "u2" },
      { familyId: "a", personId: "sib", kinship: "son", accessRole: "viewer", userId: "u3" },
    ]),
  );
  await expect(service.create(actor, { ...draft(), personId: "child" })).rejects.toThrow(ForbiddenError);
});

it("enforces attachment counts", async () => {
  const created = await service.create(actor, draft());
  db.listAttachmentUsage.mockResolvedValue({ count: 5, bytes: 0 });
  const file = new File([Buffer.from("%PDF-1.4 test")], "diploma.pdf", { type: "application/pdf" });
  await expect(service.addAttachment(actor, created.id, file)).rejects.toThrow(ValidationError);
});
