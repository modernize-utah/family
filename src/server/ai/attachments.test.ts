import { deflateRawSync } from "node:zlib";
import { convertToModelMessages, type UIMessage } from "ai";
import sharp from "sharp";
import { modelFitsAttachments, modelForAttachments, modelInputs } from "@/lib/agent-attachments";
import { processAttachment } from "@/server/ai/attachment-processing";
import { attachmentPart, convertWithAttachments } from "@/server/ai/attachments";
import { extractDocumentText } from "@/server/ai/document-text";
import { syncAiModels } from "@/server/ai/provider-models";
import { UNAVAILABLE_REPLY, type Moderator } from "@/server/ai/safety";
import { CHAT_ID, chatBody, memoryStore, TEST_ENV, testModel } from "@/server/ai/test-fixtures";
import { startTurn } from "@/server/ai/turn";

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
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** A minimal Word 97 file whose two streams each fill eight sectors. */
function doc(text: string) {
  const word = Buffer.alloc(4096);
  word.writeUInt16LE(0xa5ec, 0);
  word.writeUInt32LE(text.length, 0x4c);
  word.writeUInt32LE(21, 0x1a6);
  word.write(text, 0x800, "latin1");
  const table = Buffer.alloc(4096);
  table[0] = 2;
  table.writeUInt32LE(16, 1);
  table.writeUInt32LE(text.length, 9);
  table.writeUInt32LE((0x800 * 2) | 0x40000000, 15);

  const header = Buffer.alloc(512);
  Buffer.from("d0cf11e0a1b11ae1", "hex").copy(header);
  header.writeUInt16LE(9, 30);
  header.writeUInt32LE(1, 48);
  header.writeUInt32LE(0xfffffffe, 60);
  header.writeUInt32LE(0xfffffffe, 68);
  header.fill(0xff, 80);
  const fat = Buffer.alloc(512, 0xff);
  fat.writeUInt32LE(0xfffffffd, 0);
  fat.writeUInt32LE(0xfffffffe, 4);
  for (const start of [2, 10]) {
    for (let i = 0; i < 8; i++) fat.writeUInt32LE(i === 7 ? 0xfffffffe : start + i + 1, (start + i) * 4);
  }
  const directory = Buffer.alloc(512);
  [["Root Entry", 0xfffffffe, 0], ["WordDocument", 2, 4096], ["0Table", 10, 4096]].forEach(([name, start, size], i) => {
    const at = i * 128;
    directory.writeUInt16LE(directory.write(String(name), at, "utf16le") + 2, at + 64);
    directory.writeUInt32LE(Number(start), at + 116);
    directory.writeUInt32LE(Number(size), at + 120);
  });
  return Buffer.concat([header, fat, directory, word, table]);
}

function pdf(text: string, pages = 1) {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const kids = Array.from({ length: pages }, (_, i) => `${i + 5} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ...Array.from({ length: pages }, () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 3 0 R >> >> >>"),
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

describe("reading documents", () => {
  const read = (extension: string, data: Buffer | string, max = 1000) => extractDocumentText(extension, Buffer.from(data), max);

  it("reads Word, PowerPoint, Excel, and OpenDocument files", () => {
    expect(read("docx", zip({ "word/document.xml": "<w:p><w:r><w:t>Salt &amp; pepper</w:t></w:r></w:p><w:p><w:r><w:t>Stir</w:t></w:r></w:p>" }))).toBe("Salt & pepper\nStir");
    expect(read("doc", doc("Hello\r\x13 HYPERLINK x \x14there\x15\r"))).toBe("Hello\nthere");
    expect(read("pptx", zip({ "ppt/slides/slide2.xml": "<a:p><a:t>Two</a:t></a:p>", "ppt/slides/slide1.xml": "<a:p><a:t>One</a:t></a:p>" }))).toBe("Slide 1\nOne\n\nSlide 2\nTwo");
    expect(
      read("xlsx", zip({
        "xl/workbook.xml": '<workbook><sheets><sheet name="Budget" r:id="rId1"/></sheets></workbook>',
        "xl/sharedStrings.xml": "<sst><si><t>Rent</t></si></sst>",
        "xl/worksheets/sheet1.xml": '<row><c r="A1" t="s"><v>0</v></c><c r="C1"><v>900</v></c></row>',
      })),
    ).toBe("Sheet: Budget\nRent\t\t900");
    expect(read("odt", zip({ "content.xml": '<text:p>Hi<text:s/>there</text:p>' }))).toBe("Hi there");
  });

  it("reads RTF, HTML, and plain text", () => {
    expect(read("rtf", "{\\rtf1{\\fonttbl{\\f0 Arial;}}Caf\\'e9\\par {\\*\\generator x}\\u8364?}")).toBe("Café\n€");
    expect(read("html", "<style>p{}</style><p>One</p><script>x()</script><p>Two</p>")).toBe("One\n\nTwo");
    expect(read("csv", "a,b\r\n1,2")).toBe("a,b\n1,2");
    expect(read("txt", "abcdef", 3)).toMatch(/^abc\n\n\[The rest/);
  });

  it("rejects unreadable and empty files", () => {
    expect(() => read("docx", "nope")).toThrow("couldn't be read");
    expect(() => read("doc", "nope")).toThrow("couldn't be read");
    expect(() => read("txt", Buffer.from([1, 0, 2]))).toThrow("couldn't be read");
    expect(() => read("txt", "   ")).toThrow("No readable text");
  });

  it("normalizes images and checks PDFs", async () => {
    const png = await sharp({ create: { width: 3000, height: 100, channels: 3, background: "#f00" } }).png().toBuffer();
    const image = await processAttachment("../photo.png", png);
    expect(image).toMatchObject({ filename: "photo.png", mediaType: "image/jpeg" });
    expect((await sharp(image.data).metadata()).width).toBe(2000);
    await expect(processAttachment("x.png", Buffer.from("<svg/>"))).rejects.toThrow("couldn't be read");
    expect((await processAttachment("a.pdf", pdf("Picnic"))).text).toBe("Picnic");
    await expect(processAttachment("a.pdf", pdf("x", 51))).rejects.toThrow("up to 50 pages");
    await expect(processAttachment("a.pdf", Buffer.from("nope"))).rejects.toThrow("couldn't be read");
    await expect(processAttachment("a.exe", Buffer.from("MZ"))).rejects.toThrow("isn't supported");
  });
});

describe("choosing a model", () => {
  const m = (id: string, provider: "openai" | "openrouter", readsImages: boolean, readsDocuments: boolean, isDefault = false) => ({ id, provider, readsImages, readsDocuments, isDefault });
  const plain = m("plain", "openrouter", false, false);
  const vision = m("vision", "openrouter", true, false);
  const other = m("other", "openai", true, true);
  const otherDefault = m("otherDefault", "openai", true, true, true);
  const same = m("same", "openrouter", true, true);

  it("keeps a capable model and otherwise prefers the same provider, then a default", () => {
    const all = [plain, vision, other, otherDefault, same];
    expect(modelForAttachments(all, plain, [])).toBe(plain);
    expect(modelForAttachments(all, other, ["image"])).toBe(other);
    expect(modelForAttachments(all, vision, ["text"])).toBe(same);
    expect(modelForAttachments(all.slice(0, 4), plain, ["pdf"])).toBe(otherDefault);
    expect(modelFitsAttachments(all, plain, ["image"])).toBe(false);
  });

  it("falls back when no model reads everything", () => {
    expect(modelForAttachments([plain, vision], plain, ["image"])).toBe(vision);
    expect(modelForAttachments([plain], plain, ["pdf"])).toBe(plain);
    expect(modelForAttachments([plain], plain, ["image"])).toBeNull();
  });

  it("derives what models read", async () => {
    expect(modelInputs("xai", "grok-9", ["text", "image", "pdf"])).toEqual({ readsImages: true, readsDocuments: false });
    expect(modelInputs("openrouter", "v/m", [])).toEqual({ readsImages: false, readsDocuments: false });
    const updateInputs = jest.fn(async () => undefined);
    await syncAiModels({
      list: async () => [testModel({ inputModalities: [] })],
      update: async () => undefined,
      replace: async () => undefined,
      updateInputs,
      env: {},
      fetch: (async () => Response.json({ openai: { models: { "cheap-1": { modalities: { input: ["text", "image", "audio"] } } } } })) as typeof fetch,
    });
    expect(updateInputs).toHaveBeenCalledWith("cheap", ["text", "image"]);
  });
});

describe("turns with attachments", () => {
  const plain = testModel({ id: "plain", inputModalities: ["text"], inputRate: 0.1, outputRate: 0.1 });
  const capable = testModel({ id: "capable", isDefault: false });
  function setup(fileCheck?: Moderator) {
    const memory = memoryStore([plain, capable]);
    const checked: string[] = [];
    const start = (extra: object, child = false) =>
      startTurn(chatBody({ modelId: "plain", ...extra }), { scope: { userId: "u1", personId: "p1" }, child, chatEnabled: true }, {
        store: memory.store,
        env: TEST_ENV,
        newId: () => `m${Math.random()}`,
        moderator: () => async (_stage, content) => (content.includes("BAD") ? "violence" : "safe"),
        fileModerator: fileCheck && ((model) => (checked.push(model.id), fileCheck)),
        notifyGuardians: async () => undefined,
      });
    return { ...memory, start, checked };
  }

  it("switches models and keeps attachments for later turns", async () => {
    const t = setup();
    t.upload("f1");
    const first = await t.start({ attachmentIds: ["f1"] });
    if (first.kind !== "run") throw new Error(JSON.stringify(first));
    expect(first.turn.model.id).toBe("capable");
    expect(t.files.get("f1")!.conversationId).toBe(CHAT_ID);
    await first.turn.finish(null);
    expect(await t.start({ attachmentIds: ["f1"] })).toMatchObject({ status: 400 });
    const next = await t.start({ message: "And now?" });
    expect(next).toMatchObject({ kind: "run", turn: { model: { id: "capable" }, attachments: [{ id: "f1" }] } });
  });

  it("rejects unknown attachments", async () => {
    const t = setup();
    expect(await t.start({ message: "hi", attachmentIds: ["missing"] })).toMatchObject({ status: 400 });
    expect(await t.start({ attachmentIds: ["a"], approvals: [{ id: "x", approved: true }] })).toMatchObject({ status: 400 });
    expect(t.chats.size).toBe(0);
  });

  it("screens children's attachments and fails closed", async () => {
    const none = setup();
    none.upload("f1");
    expect(await none.start({ attachmentIds: ["f1"] }, true)).toEqual({ kind: "reply", text: UNAVAILABLE_REPLY });

    const t = setup(async () => "sexual");
    t.upload("f1");
    t.upload("f2", "text/plain", "BAD words");
    expect((await t.start({ attachmentIds: ["f2"] }, true)).kind).toBe("reply");
    expect((await t.start({ attachmentIds: ["f1"] }, true)).kind).toBe("reply");
    expect(t.checked).toEqual(["capable"]);
    expect(t.safety.map((event) => event.category)).toEqual(["violence", "sexual"]);
    expect(t.files.size).toBe(0);
    expect(t.chats.size).toBe(0);
  });

  it("gives the model files or their text", async () => {
    const file = (id: string, mediaType: string, text: string | null) => ({ id, filename: id, mediaType, size: 1, data: Buffer.from("x"), text });
    const files = [file("img", "image/jpeg", null), file("scan", "application/pdf", "pdf words"), file("note", "text/plain", "note words")];
    const history = [{ id: "1", role: "user", parts: [...files.map(attachmentPart), attachmentPart(file("gone", "image/png", null)), { type: "text", text: "Hi" }] }];
    const convert = (messages: unknown) => convertToModelMessages(messages as UIMessage[]);
    const full = (await convertWithAttachments(history, files, { readsImages: true, readsDocuments: true }, convert))[0].content as Array<{ type: string; text?: string }>;
    expect(full.filter((part) => part.type === "file")).toHaveLength(2);
    expect(JSON.stringify(full)).toContain("note words");
    expect(JSON.stringify(full)).toContain("no longer included");
    expect(full.at(-1)?.text).toBe("Hi");
    const partial = await convertWithAttachments(history, files, { readsImages: true, readsDocuments: false }, convert);
    expect(JSON.stringify(partial)).toContain("pdf words");
  });
});
