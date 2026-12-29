import { pastedFiles } from "./agent-attachments";

const image = (name = "image.png", type = "image/png") => new File(["x"], name, { type });
const clipboard = (files: File[], data: Record<string, string> = {}, itemsOnly = false) =>
  ({
    files: itemsOnly ? [] : files,
    items: files.map((file) => ({ kind: "file", getAsFile: () => file })),
    getData: (type: string) => data[type] ?? "",
  }) as unknown as DataTransfer;
const names = (files: File[]) => files.map((file) => file.name);

it("takes pasted images", () => {
  expect(names(pastedFiles(clipboard([image()])))).toEqual(["image.png"]);
  expect(names(pastedFiles(clipboard([image()], {}, true)))).toEqual(["image.png"]);
  expect(names(pastedFiles(clipboard([image("image.tiff", "image/tiff")], { "text/html": '<img src="https://e.test/a">' })))).toEqual(["image.tiff"]);
});

it("takes images copied along with their name or address", () => {
  expect(names(pastedFiles(clipboard([image("a.png"), image("b.jpg", "image/jpeg")], { "text/plain": "a.png\rb.jpg" })))).toEqual(["a.png", "b.jpg"]);
  expect(pastedFiles(clipboard([image()], { "text/plain": "https://e.test/a.png" }))).toHaveLength(1);
  const html = '<html><head><title>Page</title></head><body><!--StartFragment--><img src="x" alt="A cat">&nbsp;</body></html>';
  expect(pastedFiles(clipboard([image()], { "text/plain": "A cat", "text/html": html }))).toHaveLength(1);
});

it("leaves text pastes alone", () => {
  expect(pastedFiles(clipboard([], { "text/plain": "hello" }))).toEqual([]);
  expect(pastedFiles(clipboard([image()], { "text/plain": "a\tb", "text/html": "<table><tr><td>a</td><td>b</td></tr></table>" }))).toEqual([]);
  expect(pastedFiles(clipboard([image()], { "text/plain": "hello" }))).toEqual([]);
  expect(pastedFiles(clipboard([image()], { "text/plain": "hello", "text/html": '<p>hello <img src="x"></p>' }))).toEqual([]);
});

it("gives clipboard images a usable extension", () => {
  expect(names(pastedFiles(clipboard([image("", "image/png"), image("blob", "image/jpeg")])))).toEqual(["image.png", "blob.jpg"]);
});
