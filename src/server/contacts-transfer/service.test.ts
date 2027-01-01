import { deflateRawSync } from "node:zlib";
import type { Address } from "@/lib/addresses";
import type { EntryLink, TreeLink } from "@/lib/contacts/types";
import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import type { ContactExtraction } from "@/server/contacts-transfer/extractor";
import { fetchProviderContacts, readContactsOAuthState, startContactsOAuth } from "@/server/contacts-transfer/providers";
import { createContactFormService, createContactTransferService, type TransferDeps } from "@/server/contacts-transfer/service";
import { prepareExtraction } from "@/server/contacts-transfer/sources";
import type * as records from "@/server/db/contact-transfer-records";
import type { ExtendedFamilyContact } from "@/server/extended-family/types";
import type { Family, FamilyMember } from "@/server/family/types";
import type { NotesService } from "@/server/notes/notes-service";
import type { FieldsService } from "@/server/privacy/fields-service";
import type { Person } from "@/server/profile/types";
import { ConflictError } from "@/server/tenancy/errors";
import { apiCaller, createToolRegistry } from "@/server/tools/registry";
import { needsApproval } from "@/server/tools/types";

jest.mock("../db/contact-transfer-records", () => ({}));
jest.mock("../ai/attachment-processing", () => ({
  processImage: async () => Buffer.from("jpeg"),
  readPdf: async (data: Buffer) => (data.toString().includes("scan") ? "" : "Aunt May lives at 1 Elm Street in Lehi, Utah"),
}));

const owner: Actor = { tenantId: "t", userId: "u1", method: "session" };
const editor: Actor = { tenantId: "t", userId: "u2", method: "session" };
const child: Actor = { tenantId: "t", userId: "u3", method: "session" };
const home = { label: "Home", line1: "1 Elm", line2: "", city: "Lehi", region: "UT", postalCode: "84043", country: "USA" };

const person = (id: string, givenName: string, extra: Partial<Person> = {}) =>
  ({ id, userId: null, givenName, middleName: "", familyName: "Ray", preferredName: "", displayName: `${givenName} Ray`, email: null, altEmail: "", phone: "", birthDate: null, sex: null, ...extra }) as Person;
const member = (p: Person, kinship: string, accessRole: string) => ({ id: `m${p.id}`, familyId: "f1", personId: p.id, kinship, accessRole, person: p }) as FamilyMember;
const entry = (p: Person, extra: Partial<ExtendedFamilyContact> = {}) =>
  ({ id: `e${p.id}`, familyId: "f1", personId: p.id, relationship: "other", notes: "", person: p, member: false, otherFamilyId: null, connected: false, relationships: [], addresses: [], ...extra }) as ExtendedFamilyContact;
const address = (id: string, personId: string, line1 = home.line1) => ({ ...home, line1, id, personId, people: [{ personId, name: "" }] }) as Address;

function setup() {
  let n = 0;
  const family = { id: "f1", slug: "rays", name: "Rays" } as Family;
  const members = [
    member(person("p1", "Ada", { userId: "u1", email: "ada@x.com" }), "self", "owner"),
    member(person("p2", "Ben", { userId: "u2", email: "ben@x.com", phone: "555-999-0000" }), "spouse", "editor"),
    member(person("p3", "Cy", { userId: "u3", email: "cy@x.com" }), "child", "editor"),
    member(person("p4", "Di", { phone: "555-444-4444" }), "child", "viewer"),
  ];
  const directory = [
    entry(person("p5", "Eve", { email: "eve@x.com", phone: "555-555-5555" }), { notes: "Private note" }),
    entry(person("p6", "Fay", { userId: "u6", email: "fay@x.com" }), { otherFamilyId: "f2" }),
  ];
  const addresses = [address("a5", "p5"), address("a6", "p6", "6 Hidden Rd")];
  const drafts = new Map<string, records.DraftRecord & { personId: string; locked: boolean }>();
  const links: Array<EntryLink & { tokenHash: string }> = [];
  let submissions: records.SubmissionRecord[] = [];
  const tree: TreeLink[] = [];
  let extractions = 0;
  const now = () => new Date().toISOString();
  const mine = (o: records.DraftOwner, id: string) => (drafts.get(id)?.personId === o.personId ? drafts.get(id)! : null);
  const live = (hash: string) => links.find((l) => l.tokenHash === hash && !l.revokedAt && Date.parse(l.expiresAt) > Date.now() && l.submissionCount < l.maxSubmissions);
  const store: typeof records = {
    createDraftRecord: async (o, source, payloadCipher, expiresAt) => {
      const d = { id: `d${++n}`, source, payloadCipher, results: {}, expiresAt: expiresAt.toISOString(), createdAt: now(), personId: o.personId, locked: false };
      drafts.set(d.id, d);
      return d;
    },
    listDraftRecords: async (o) => [...drafts.values()].filter((d) => d.personId === o.personId).map(({ id, source, createdAt }) => ({ id, source, createdAt })),
    findDraftRecord: async (o, id) => mine(o, id),
    updateDraftPayload: async (o, id, cipher) => void (mine(o, id)!.payloadCipher = cipher),
    deleteDraftRecord: async (o, id) => void (mine(o, id) && drafts.delete(id)),
    lockDraftRecord: async (o, id) => {
      const d = mine(o, id);
      if (!d || d.locked) return null;
      d.locked = true;
      return d;
    },
    saveDraftResults: async (o, id, results, release) => {
      Object.assign(mine(o, id)!, { results: { ...results }, locked: !release });
    },
    cleanupExpiredDrafts: async () => 0,
    claimContactExtraction: async (_u, _f, limit) => ++extractions <= limit,
    listTreeLinks: async () => tree,
    addTreeLinks: async (_u, _f, add) => void tree.push(...add),
    deleteTreeLinksForPerson: async () => undefined,
    listTreeDetachments: async () => [],
    detachTreePerson: async () => undefined,
    attachTreePerson: async () => undefined,
    listEntryLinks: async () => links,
    createEntryLink: async (_o, input) => {
      const l = { ...input, id: `l${++n}`, submissionCount: 0, expiresAt: input.expiresAt.toISOString(), revokedAt: null, createdAt: now() };
      links.push(l);
      return l;
    },
    revokeEntryLink: async (_u, _f, id) => Boolean(links.find((l) => l.id === id && (l.revokedAt = now()))),
    listSubmissions: async () => submissions,
    deleteSubmission: async (_u, _f, id) => {
      const before = submissions.length;
      submissions = submissions.filter((s) => s.id !== id);
      return before > submissions.length;
    },
    entryFormFamily: async (hash) => (live(hash) ? "Rays" : null),
    submitEntry: async (hash, payloadCipher) => {
      const l = live(hash);
      if (!l) return false;
      l.submissionCount++;
      submissions.push({ id: `s${++n}`, linkId: l.id, payloadCipher, createdAt: now() });
      return true;
    },
  };
  const taken = new Set(["outside@x.com"]);
  const find = (id: string) => [...members, ...directory].find((m) => m.personId === id)!.person;
  const extracted = { givenName: "May", middleName: "", familyName: "Ray", preferredName: "", suffix: "", maidenName: "", emails: ["may@x.com"], phones: [], birthDate: "", sex: "Female", relatedTo: "", relationship: "Aunt", relatedThrough: "", notes: "", line1: "", line2: "", city: "", region: "", postalCode: "", country: "" };
  const deps = {
    store,
    extractor: { available: () => true, extract: jest.fn(async (): Promise<ContactExtraction> => ({ people: [extracted] })) },
    fetchContacts: jest.fn(async () => [{ fullName: "Gus Ray" }]),
    findFamily: async () => family,
    defaultFamily: async () => family,
    membership: async (u: string) => members.find((m) => m.person.userId === u) ?? null,
    members: async () => members,
    directory: async () => directory,
    addresses: async (_u: string, _f: string, ids: string[]) => addresses.filter((a) => a.people.some((p) => ids.includes(p.personId))),
    householdLinks: async (): Promise<TreeLink[]> => [{ from: "p1", to: "p4", type: "parent_child" }],
    redact: jest.fn(async (_u: string, people: Person[]) => new Map(people.map((p) => [p.id, { person: { ...p, phone: "" }, relationships: true }]))),
    emailTaken: async (e: string) => taken.has(e),
    addMember: jest.fn(async (_a: Actor, _f: string, input: { givenName: string; email?: string | null }) => {
      if (input.email && taken.has(input.email)) throw new ConflictError("Use Add member");
      const m = member(person(`n${++n}`, input.givenName, { email: input.email ?? null }), "child", "viewer");
      members.push(m);
      return m;
    }),
    sendInvite: jest.fn(async () => undefined),
    createDirectoryPerson: jest.fn<ReturnType<TransferDeps["createDirectoryPerson"]>, Parameters<TransferDeps["createDirectoryPerson"]>>(async (_u, _f, p, e) => {
      const id = `n${++n}`;
      directory.push(entry(person(id, p.givenName, { ...p, email: p.email || e.contactEmail || null } as Partial<Person>), { notes: e.notes, contactEmail: e.contactEmail, deceased: e.deceased }));
      return id;
    }),
    updatePerson: jest.fn(async (_u: string, _f: string, id: string, patch: object) => void Object.assign(find(id), patch)),
    updateEntry: jest.fn(async () => undefined),
    addAddress: jest.fn(async (_u: string, _f: string, id: string, a: typeof home, existing: string | null) => {
      const shared = addresses.find((x) => x.id === existing);
      if (shared) {
        shared.people.push({ personId: id, name: "" });
        return shared.id;
      }
      addresses.push(address(`a${++n}`, id, a.line1));
      return `a${n}`;
    }),
  };
  const service = createContactTransferService(deps as unknown as TransferDeps);
  return { service, form: createContactFormService(store), deps, drafts, links, tree, directory };
}

const add = (key: string, extra: object = {}) => ({ key, action: "add", destination: "directory", ...extra });
const env = { ...process.env };
beforeEach(() => {
  Object.assign(process.env, { AUTH_SECRET: "test", FIELD_ENCRYPTION_KEY: "test-key", AUTH_URL: "http://localhost:3000", GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "gs", MICROSOFT_CLIENT_ID: "m", MICROSOFT_CLIENT_SECRET: "ms", CONTACT_AI_DAILY_LIMIT: "1" });
});
afterEach(() => {
  process.env = { ...env };
  jest.restoreAllMocks();
});

describe("permissions and drafts", () => {
  it("limits import and group export to managers", async () => {
    const { service } = setup();
    expect(await service.status(child, "f1")).toMatchObject({ canManage: false, ai: false, google: false });
    await expect(service.preview(child, "f1", { people: [{ fullName: "X" }] })).rejects.toThrow("owners and editors");
    await expect(service.export(child, "f1", {})).rejects.toThrow("your own");
    await expect(service.export(child, "f1", { people: "p1" })).rejects.toThrow("your own");
    expect((await service.export(child, "f1", { people: "p3" })).content).toContain("cy@x.com");
  });
  it("keeps drafts encrypted, private, and short-lived", async () => {
    const { service, drafts } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Zed Ray" }] });
    expect(drafts.get(d.id)!.payloadCipher).not.toContain("Zed");
    await expect(service.getDraft(editor, "f1", d.id)).rejects.toThrow("expired");
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 25 * 3600_000);
    await expect(service.getDraft(owner, "f1", d.id)).rejects.toThrow("expired");
  });
});

describe("saving", () => {
  it("saves once across retries and shares identical addresses", async () => {
    const { service, deps } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Zed Ray", preferredName: "Z", addresses: [home] }] });
    const first = await service.commit(owner, "f1", d.id, { rows: [add("c1")] });
    const again = await service.commit(owner, "f1", d.id, { rows: [add("c1")] });
    expect(again.results).toEqual(first.results);
    expect(deps.createDirectoryPerson).toHaveBeenCalledTimes(1);
    expect(deps.createDirectoryPerson.mock.calls[0][2].preferredName).toBe("Z");
    expect(deps.addAddress.mock.calls[0][4]).toBe("a5");
  });
  it("saves suffix, maiden name, related to, and related through", async () => {
    const { service, deps } = setup();
    const d = await service.preview(owner, "f1", {
      people: [{ fullName: "Brooke Bromley", suffix: "Jr.", maidenName: "Lee", relationship: "Ben's Niece through Sister", sex: "Female" }],
    });
    expect(d.contacts[0]).toMatchObject({ suffix: "Jr.", maidenName: "Lee", relatedTo: "Ben", relationship: "Niece", relatedThrough: "Sister", sex: "Female" });
    await service.commit(owner, "f1", d.id, { rows: [add("c1")] });
    expect(deps.createDirectoryPerson.mock.calls[0][2]).toMatchObject({ suffix: "Jr.", maidenName: "Lee", sex: "Female" });
    expect(deps.createDirectoryPerson.mock.calls[0][3].relationships).toEqual([{ memberPersonId: "p2", relationship: "Niece", relatedThrough: "Sister" }]);
  });
  it("refuses overlapping saves and oversized batches", async () => {
    const { service, drafts } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Zed" }] });
    await expect(service.commit(owner, "f1", d.id, { rows: Array(26).fill(add("c1")) })).rejects.toThrow("25");
    drafts.get(d.id)!.locked = true;
    await expect(service.commit(owner, "f1", d.id, { rows: [add("c1")] })).rejects.toThrow("already being saved");
  });
  it("fills only empty fields and never changes account holders", async () => {
    const { service, deps } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "E Ray", emails: ["eve@x.com"], phones: ["555-000-0000"], birthDate: "1970-01-01" }, { fullName: "B", emails: ["ben@x.com"] }] });
    expect(d.contacts.map((c) => c.match?.canFill)).toEqual([true, false]);
    const { results } = await service.commit(owner, "f1", d.id, { rows: [add("c1", { action: "fill", matchPersonId: "p5" }), add("c2", { action: "fill", matchPersonId: "p2" })] });
    expect(results.map((r) => r.status)).toEqual(["updated", "failed"]);
    expect(deps.updatePerson).toHaveBeenCalledWith("u1", "f1", "p5", { birthDate: "1970-01-01" });
  });
  it("merges chosen fields into an existing person", async () => {
    const { service, deps } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Eve Ray", phones: ["555-000-0000"] }, { fullName: "Eve Ray" }] });
    expect(d.contacts[0].matches).toEqual([expect.objectContaining({ personId: "p5", reason: "name" })]);
    expect(d.contacts[1].repeatOf).toMatchObject({ key: "c1" });
    expect(d.matchedPeople.p5).toMatchObject({ canMerge: true, directory: true, details: { notes: "Private note", addresses: [home] } });
    const merge = (details: object, matchPersonId = "p5") => service.commit(owner, "f1", d.id, { rows: [add("c1", { action: "merge", matchPersonId, details })] });
    expect((await merge({ phone: "1" }, "p2")).results[0].status).toBe("failed");
    expect((await merge({ email: "ada@x.com" })).results[0].message).toMatch(/already uses/);
    expect(deps.updatePerson).not.toHaveBeenCalled();
    const { results } = await merge({ phone: "555-000-0000", email: "outside@x.com", notes: "Both", relationship: "Aunt", addresses: [home] });
    expect(results[0]).toMatchObject({ status: "updated", merged: true, personId: "p5" });
    expect(deps.updatePerson).toHaveBeenCalledWith("u1", "f1", "p5", { phone: "555-000-0000", email: null });
    expect(deps.updateEntry).toHaveBeenCalledWith("u1", "f1", "ep5", { contactEmail: "outside@x.com", notes: "Both", relationships: [{ memberPersonId: "p1", relationship: "Aunt", relatedThrough: "" }] });
    expect(deps.addAddress).not.toHaveBeenCalled();
    expect((await service.getDraft(owner, "f1", d.id)).contacts[0].match).toBeNull();
  });
  it("links a merged repeat to the entry it was folded into", async () => {
    const { service } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Zed Ray" }, { fullName: "Zed Ray" }] });
    const fold = add("c2", { action: "skip", mergedIntoKey: "c1" });
    expect((await service.commit(owner, "f1", d.id, { rows: [fold] })).results[0].status).toBe("failed");
    const { results } = await service.commit(owner, "f1", d.id, { rows: [add("c1"), fold] });
    expect(results[1]).toMatchObject({ status: "updated", merged: true, personId: results[0].personId });
  });
  it("shows only visible details of matched account holders", async () => {
    const { service } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Ben Ray" }] });
    expect(d.matchedPeople.p2).toMatchObject({ canMerge: false, details: { phone: "" } });
  });
  it("keeps outsiders separate", async () => {
    const { service, deps } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "Out Sider", emails: ["outside@x.com"] }] });
    expect(d.contacts[0].match).toBeNull();
    const blocked = await service.commit(owner, "f1", d.id, { rows: [add("c1", { destination: "child" })] });
    expect(blocked.results[0]).toMatchObject({ status: "failed", message: "Use Add member" });
    await service.commit(owner, "f1", d.id, { rows: [add("c1")] });
    const [, , p, e] = deps.createDirectoryPerson.mock.calls[0];
    expect([p.email, e.contactEmail]).toEqual([null, "outside@x.com"]);
  });
  it("sends invitations only when asked", async () => {
    const { service, deps } = setup();
    const d = await service.preview(owner, "f1", { people: [{ fullName: "A", emails: ["a@x.com"] }, { fullName: "B", emails: ["b@x.com"] }] });
    const { results } = await service.commit(owner, "f1", d.id, { rows: [add("c1", { destination: "son" }), add("c2", { destination: "daughter", sendInvite: true })] });
    expect(deps.addMember).toHaveBeenCalledWith(owner, "f1", expect.objectContaining({ kinship: "son" }), { holdInviteEmail: true, newPersonOnly: true });
    expect(deps.sendInvite).toHaveBeenCalledTimes(1);
    expect(deps.sendInvite).toHaveBeenCalledWith(owner, "f1", results[1].personId);
  });
});

describe("export", () => {
  it("applies visibility and leaves notes out by default", async () => {
    const { service, deps } = setup();
    const { content } = await service.export(owner, "f1", { format: "csv" });
    expect(deps.redact.mock.calls[0][1].map((p) => p.id)).toEqual(["p2", "p3", "p6"]);
    expect(content).toContain("1 Elm");
    expect(content).not.toMatch(/555-999-0000|Hidden Rd|Private note|owner/);
    expect((await service.export(owner, "f1", { format: "csv", notes: "1" })).content).toContain("Private note");
  });
});

function zip(entries: Record<string, string>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of Object.entries(entries)) {
    const data = deflateRawSync(body);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), data);
    centrals.push(central, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

describe("sources", () => {
  it("reads Excel dates and waits for column mapping", async () => {
    const { service } = setup();
    const cell = (r: string, v: string) => `<c r="${r}" t="inlineStr"><is><t>${v}</t></is></c>`;
    const data = zip({
      "xl/workbook.xml": '<workbook><sheets><sheet name="People" r:id="rId1"/></sheets></workbook>',
      "xl/styles.xml": '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
      "xl/worksheets/sheet1.xml": `<row>${cell("A1", "Who")}${cell("B1", "Birthday")}</row><row>${cell("A2", "Ivy Ray")}<c r="B2" s="1"><v>29280</v></c></row>`,
    });
    const d = await service.importFile(owner, "f1", { name: "a.xlsx", data });
    expect(d.sheet).toMatchObject({ sheets: ["People"], mapping: ["", "birthDate"], rowCount: 1 });
    await expect(service.mapSheet(owner, "f1", d.id, { mapping: ["", "birthDate"] })).rejects.toThrow("names");
    const mapped = await service.mapSheet(owner, "f1", d.id, { mapping: ["fullName", "birthDate"] });
    expect(mapped.contacts[0]).toMatchObject({ givenName: "Ivy", birthDate: "1980-02-29" });
  });
  it("stores GEDCOM links and exports them with household links", async () => {
    const { service, deps, tree } = setup();
    const content = "0 HEAD\n0 @1@ INDI\n1 NAME Ada /Ray/\n0 @2@ INDI\n1 NAME Old /Ray/\n1 SEX M\n1 DEAT Y\n0 @F@ FAM\n1 HUSB @2@\n1 CHIL @1@\n0 TRLR";
    const d = await service.preview(owner, "f1", { content });
    const { results } = await service.commit(owner, "f1", d.id, { rows: [add("c2")], rootKey: "c1", rootPersonId: "p1" });
    expect(tree).toEqual([{ from: results[0].personId, to: "p1", type: "parent_child", subtype: "biological" }]);
    expect(deps.createDirectoryPerson.mock.calls[0][3]).toMatchObject({ relationship: "parents", deceased: true, relationships: [{ memberPersonId: "p1", relationship: "Dad" }] });
    expect((await service.export(owner, "f1", { format: "gedcom" })).content.match(/ FAM\r/g)).toHaveLength(2);
  });
  it("extracts with AI within the daily limit", async () => {
    const { service } = setup();
    expect((await service.extract(owner, "f1", { text: "Aunt May" })).contacts[0]).toMatchObject({ givenName: "May", relationship: "Aunt" });
    await expect(service.extract(owner, "f1", { text: "again" })).rejects.toThrow("limit");
  });
  it("sends scans and images to the model as files", async () => {
    const file = (name: string, body: string) => ({ files: [{ name, data: Buffer.from(body) }] });
    expect(await prepareExtraction(file("a.pdf", "text"))).toHaveProperty("text");
    expect(await prepareExtraction(file("a.pdf", "scan"))).toMatchObject({ files: [{ mediaType: "application/pdf" }] });
    expect(await prepareExtraction(file("a.png", "img"))).toMatchObject({ files: [{ mediaType: "image/jpeg" }] });
  });
  it("holds shared free text for approval", async () => {
    const { service, deps } = setup();
    expect((await service.receiveShare(owner, { text: "Call May" })).pendingText).toBe("Call May");
    expect(deps.extractor.extract).not.toHaveBeenCalled();
    const d = await service.receiveShare(owner, { file: { name: "c.vcf", data: Buffer.from("BEGIN:VCARD\nFN:May Ray\nEND:VCARD") } });
    expect(d).toMatchObject({ source: "share", reviewPath: `/families/rays/extensions/import?draft=${d.id}` });
  });
});

describe("providers", () => {
  const input = { userId: "u1", familyId: "f1", familySlug: "rays", section: "members" as const };
  const cookieOf = (c: string) => c.split(";")[0].split("=")[1];
  const fetcher = (bodies: object[]) => jest.fn(async () => Response.json(bodies.shift())) as unknown as jest.MockedFunction<typeof fetch>;

  it("signs state and hides providers when unconfigured or proxying", async () => {
    const { service } = setup();
    const started = await service.startProvider(owner, "f1", "google", "members");
    const url = new URL(started.url);
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/contacts.readonly");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const cookie = cookieOf(started.cookie);
    expect(readContactsOAuthState(`x${cookie}`)).toBeNull();
    const state = readContactsOAuthState(cookie)!;
    await expect(service.finishProvider(editor, "google", state, "code")).rejects.toThrow("mismatch");
    expect(await service.finishProvider(owner, "google", state, "code")).toMatch(/^\/families\/rays\/members\/import\?draft=/);
    expect((await service.status({ ...owner, actingPersonId: "p1" }, "f1")).google).toBe(false);
    delete process.env.MICROSOFT_CLIENT_ID;
    expect((await service.status(owner, "f1")).microsoft).toBe(false);
  });
  it("reads Google contacts across pages", async () => {
    const state = readContactsOAuthState(cookieOf(startContactsOAuth({ ...input, provider: "google" }).cookie))!;
    const f = fetcher([
      { access_token: "tok" },
      { contactGroups: [{ resourceName: "contactGroups/1", name: "Cousins", groupType: "USER_CONTACT_GROUP" }] },
      { connections: [{ names: [{ givenName: "Jo" }], birthdays: [{ date: { year: 1990, month: 1, day: 2 } }], memberships: [{ contactGroupMembership: { contactGroupResourceName: "contactGroups/1" } }] }], nextPageToken: "n" },
      { connections: [{ names: [{ givenName: "Al" }] }] },
    ]);
    const contacts = await fetchProviderContacts(state, "code", f);
    expect(contacts).toHaveLength(2);
    expect(contacts[0]).toMatchObject({ givenName: "Jo", birthDate: "1990-01-02", groups: ["Cousins"] });
  });
  it("reads Microsoft contacts and keeps the token on Graph", async () => {
    const started = startContactsOAuth({ ...input, provider: "microsoft" });
    expect(started.url).toContain("/common/");
    const state = readContactsOAuthState(cookieOf(started.cookie))!;
    const [c] = await fetchProviderContacts(state, "code", fetcher([{ access_token: "t" }, { value: [{ givenName: "Kim", surname: "Lo", categories: ["Red"], birthday: "1604-03-04T11:59:00Z", homeAddress: { street: "1 A" } }] }]));
    expect(c).toMatchObject({ familyName: "Lo", groups: ["Red"], birthDate: "--03-04" });
    await expect(fetchProviderContacts(state, "code", fetcher([{ access_token: "t" }, { "@odata.nextLink": "https://evil.test/" }]))).rejects.toThrow("Unexpected");
  });
});

describe("self-entry", () => {
  const tokenOf = (url: string) => url.split("/").pop()!;
  const body = { givenName: "Lu", email: "lu@x.com" };
  it("queues submissions and clears them on approval", async () => {
    const { service, form, links } = setup();
    const token = tokenOf((await service.createEntryLink(owner, "f1", { maxSubmissions: 1 })).url);
    expect(links[0].tokenHash).not.toContain(token);
    expect(await form.get(token)).toEqual({ familyName: "Rays" });
    await form.submit(token, { ...body, website: "spam" });
    await expect(form.submit(token, { givenName: "Lu" })).rejects.toThrow("email, phone");
    await form.submit(token, body);
    await expect(form.submit(token, body)).rejects.toThrow("closed");
    const d = await service.reviewSubmissions(owner, "f1", []);
    await service.commit(owner, "f1", d.id, { rows: [add("c1")] });
    expect((await service.entryQueue(owner, "f1")).submissions).toHaveLength(0);
  });
  it("closes expired and revoked links", async () => {
    const { service, form } = setup();
    const a = await service.createEntryLink(owner, "f1", { days: 1 });
    const b = await service.createEntryLink(owner, "f1", { days: 5 });
    await service.revokeEntryLink(owner, "f1", b.link.id);
    await expect(form.get(tokenOf(b.url))).rejects.toThrow("closed");
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 86_400_000);
    await expect(form.submit(tokenOf(a.url), body)).rejects.toThrow("closed");
    await expect(form.get("bad")).rejects.toThrow("closed");
  });
});

describe("agent tools", () => {
  const tools = (asChild = false) => {
    const actor: Actor = { ...owner, method: "api-key" };
    const app = createApi({ authenticate: async () => actor, notes: {} as NotesService, contactTransfer: setup().service });
    return createToolRegistry({ actor, child: asChild, api: apiCaller((r) => app.fetch(r)), fields: {} as FieldsService });
  };
  it("previews, confirms in batches, and exports", async () => {
    const t = tools();
    const content = ["Name,Email,City", ...Array.from({ length: 12 }, (_, i) => `P${i} Ray,p${i}@y.com,Lehi`), "Eve Ray,eve@x.com,"].join("\n");
    const preview = await t.call("contacts_import_preview", { familyId: "f1", content });
    if (!preview.ok) throw new Error(preview.error);
    const people = (preview.data.people as Array<{ key: string }>).map(({ key }) => ({ key }));
    const done = await t.call("contacts_import_confirm", { familyId: "f1", importId: preview.data.importId, people, skipIncompleteAddresses: true });
    if (!done.ok) throw new Error(done.error);
    const statuses = (done.data.results as Array<{ status: string }>).map((r) => r.status);
    expect(statuses.filter((s) => s === "added")).toHaveLength(12);
    expect(statuses[12]).toBe("skipped");
    for (const format of ["vcard", "csv", "gedcom"]) {
      expect(await t.call("contacts_export", { familyId: "f1", format, scope: "directory" })).toMatchObject({ ok: true, data: { content: expect.stringContaining("P11") } });
    }
  });
  it("merges and overwrites only listed fields", async () => {
    const t = tools();
    const preview = await t.call("contacts_import_preview", { familyId: "f1", people: [{ fullName: "Eve Ray", phones: ["555-000-0000"] }, { fullName: "Zed Ray" }, { fullName: "Zed Ray" }] });
    if (!preview.ok) throw new Error(preview.error);
    expect((preview.data.people as object[])[2]).toHaveProperty("repeatsInImport.key", "c2");
    const people = [{ key: "c1", action: "merge", overwrite: ["phone"] }, { key: "c2" }, { key: "c3" }];
    const done = await t.call("contacts_import_confirm", { familyId: "f1", importId: preview.data.importId, people });
    if (!done.ok) throw new Error(done.error);
    expect((done.data.results as Array<{ status: string }>).map((r) => r.status)).toEqual(["updated", "added", "skipped"]);
    expect(await t.call("contacts_export", { familyId: "f1", format: "csv", scope: "directory" })).toMatchObject({ data: { content: expect.stringContaining("555-000-0000") } });
  });
  it("needs approval and is hidden from children", () => {
    const confirm = tools().tools.find((x) => x.name === "contacts_import_confirm")!;
    expect(needsApproval(confirm, {}, false)).toBe(true);
    expect(tools(true).tools.some((x) => x.name.startsWith("contacts_"))).toBe(false);
  });
});
