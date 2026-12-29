import sharp from "sharp";
import { messagePreview } from "@/lib/message-attachments";
import { messageAttachmentResponse, processMessageAttachment } from "./attachment-processing";

const solid = (width: number, height: number, channels: 3 | 4 = 3) =>
  sharp({ create: { width, height, channels, background: channels === 4 ? { r: 0, g: 0, b: 0, alpha: 0.5 } : "#336699" } });

it("re-encodes photos without metadata", async () => {
  const photo = await solid(3000, 1500).jpeg().withMetadata({ exif: { IFD0: { Copyright: "private" } } }).toBuffer();
  const out = await processMessageAttachment("trip.jpeg", photo);
  expect(out).toMatchObject({ filename: "trip.jpg", mediaType: "image/jpeg", width: 2400, height: 1200, size: out.data.length });
  expect((await sharp(out.data).metadata()).exif).toBeUndefined();
});

it("keeps transparency and animation", async () => {
  const clear = await processMessageAttachment("logo.png", await solid(10, 10, 4).png().toBuffer());
  expect(clear).toMatchObject({ filename: "logo.webp", mediaType: "image/webp" });
  expect((await sharp(clear.data).metadata()).hasAlpha).toBe(true);

  const frames = Buffer.concat([Buffer.alloc(20 * 10 * 3, 0), Buffer.alloc(20 * 10 * 3, 255)]);
  const gif = await sharp(frames, { raw: { width: 20, height: 20, channels: 3, pageHeight: 10 } }).gif().toBuffer();
  const moving = await processMessageAttachment("wave.gif", gif);
  expect(moving).toMatchObject({ width: 20, height: 10 });
  expect((await sharp(moving.data, { animated: true }).metadata()).pages).toBe(2);
});

it("keeps documents as uploaded and rejects mismatched content", async () => {
  const pdf = Buffer.from("%PDF-1.7 body");
  expect((await processMessageAttachment("../form.pdf", pdf)).data).toEqual(pdf);
  expect((await processMessageAttachment("C:\\x\\notes.csv", Buffer.from("a,b"))).filename).toBe("notes.csv");
  for (const name of ["a.pdf", "a.docx", "a.doc", "a.odt", "a.rtf", "a.png"]) {
    await expect(processMessageAttachment(name, Buffer.from("not really"))).rejects.toThrow("couldn't be read");
  }
  await expect(processMessageAttachment("a.txt", Buffer.from([0, 1, 2]))).rejects.toThrow("couldn't be read");
  await expect(processMessageAttachment("a.svg", Buffer.from("<svg/>"))).rejects.toThrow("isn't supported");
  await expect(processMessageAttachment("a.txt", Buffer.alloc(0))).rejects.toThrow("empty");
});

it("downloads documents that could run scripts", () => {
  const html = messageAttachmentResponse({ filename: "page.html", mediaType: "text/html", data: Buffer.from("<p>") });
  expect(html.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(html.headers.get("content-security-policy")).toContain("sandbox");
  const image = messageAttachmentResponse({ filename: "a.jpg", mediaType: "image/jpeg", data: Buffer.from("x") });
  expect(image.headers.get("content-disposition")).toMatch(/^inline/);
});

it("describes messages without text", () => {
  const photo = { mediaType: "image/jpeg" };
  expect(messagePreview({ body: "Hi", attachments: [photo] })).toBe("Hi");
  expect(messagePreview({ body: "", attachments: [photo] })).toBe("Sent a photo");
  expect(messagePreview({ body: "", attachments: [photo, { mediaType: "application/pdf" }] })).toBe("Sent 2 files");
});
