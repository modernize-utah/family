export type PageContent = { kind: "structured" | "text"; content: string };

const MAX_CONTENT = 40_000;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  frac13: "⅓",
  frac23: "⅔",
  frac18: "⅛",
  deg: "°",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
  frasl: "/",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z0-9]{2,8});/gi, (whole, code: string) => {
    if (code[0] !== "#") {
      return ENTITIES[code.toLowerCase()] ?? whole;
    }
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
}

/** Lowercases ASCII only so indexes stay aligned with the original text. */
function asciiLower(text: string) {
  return text.replace(/[A-Z]+/g, (run) => run.toLowerCase());
}

type Block = { attrs: string; body: string };

/** Linear scan for <tag ...>...</tag>, safe on hostile markup. */
function splitBlocks(html: string, tag: string): { blocks: Block[]; rest: string } {
  const lower = asciiLower(html);
  const blocks: Block[] = [];
  const rest: string[] = [];
  let cursor = 0;
  for (;;) {
    const start = lower.indexOf(`<${tag}`, cursor);
    if (start < 0) {
      break;
    }
    const next = lower[start + tag.length + 1] ?? "";
    if (!/[\s>/]/.test(next)) {
      rest.push(html.slice(cursor, start + 1));
      cursor = start + 1;
      continue;
    }
    const open = lower.indexOf(">", start);
    rest.push(html.slice(cursor, start), " ");
    if (open < 0) {
      cursor = html.length;
      break;
    }
    const close = lower.indexOf(`</${tag}`, open);
    const end = close < 0 ? html.length : close;
    blocks.push({ attrs: html.slice(start + tag.length + 1, open), body: html.slice(open + 1, end) });
    const after = close < 0 ? -1 : lower.indexOf(">", close);
    cursor = after < 0 ? html.length : after + 1;
  }
  rest.push(html.slice(cursor));
  return { blocks, rest: rest.join("") };
}

function stripComments(html: string) {
  const parts: string[] = [];
  let cursor = 0;
  for (;;) {
    const start = html.indexOf("<!--", cursor);
    if (start < 0) {
      break;
    }
    parts.push(html.slice(cursor, start));
    const end = html.indexOf("-->", start + 4);
    if (end < 0) {
      return parts.join(" ");
    }
    cursor = end + 3;
  }
  parts.push(html.slice(cursor));
  return parts.join(" ");
}

export function htmlToText(html: string): string {
  let body = stripComments(html);
  for (const tag of ["script", "style", "noscript", "svg", "template", "iframe", "nav", "footer"]) {
    body = splitBlocks(body, tag).rest;
  }
  const text = body.replace(/<\/?([a-zA-Z!][^<>]*)>/g, (_, inner: string) =>
    /^(br|p|div|li|ul|ol|h[1-6]|tr|section|article|header|title|dd|dt)\b/i.test(inner) ? "\n" : " ",
  );
  return decodeEntities(text)
    .replace(/[ \t\r\f\v ]+/g, " ")
    .replace(/ ?\n[\s]*/g, "\n")
    .trim();
}

type Node = Record<string, unknown>;

function isRecipe(node: Node) {
  const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  return types.some((type) => typeof type === "string" && /(^|[/#:])Recipe$/i.test(type));
}

function findRecipe(root: unknown): Node | null {
  const stack: unknown[] = [root];
  let visited = 0;
  while (stack.length > 0 && visited < 5000) {
    const node = stack.pop();
    visited += 1;
    if (Array.isArray(node)) {
      stack.push(...[...node].reverse());
    } else if (node && typeof node === "object") {
      const record = node as Node;
      if (isRecipe(record)) {
        return record;
      }
      for (const key of ["mainEntity", "mainEntityOfPage", "itemListElement", "item", "@graph"]) {
        if (record[key]) {
          stack.push(record[key]);
        }
      }
    }
  }
  return null;
}

function clean(value: unknown): string {
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value !== "string") {
    return "";
  }
  // Some sites encode entities twice.
  return decodeEntities(htmlToText(value.slice(0, 20_000))).replace(/\s+/g, " ").trim();
}

function flatten(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 6 || out.length > 200) {
    return out;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      flatten(entry, out, depth + 1);
    }
  } else if (value && typeof value === "object") {
    const node = value as Node;
    if (node.itemListElement) {
      const heading = clean(node.name);
      if (heading) {
        out.push(`[Section: ${heading}]`);
      }
      flatten(node.itemListElement, out, depth + 1);
    } else {
      flatten(node.text ?? node.name, out, depth + 1);
    }
  } else {
    const text = clean(value);
    if (text) {
      out.push(text);
    }
  }
  return out;
}

function structuredData(html: string): unknown[] {
  const found: unknown[] = [];
  for (const block of splitBlocks(html, "script").blocks) {
    if (!/application\/ld\+json/i.test(block.attrs)) {
      continue;
    }
    try {
      found.push(JSON.parse(block.body.trim().replace(/^<!\[CDATA\[|\]\]>$/g, "")));
    } catch {
      // Broken structured data is ignored.
    }
  }
  return found;
}

function structuredRecipe(html: string): string | null {
  for (const data of structuredData(html)) {
    const recipe = findRecipe(data);
    if (!recipe) {
      continue;
    }
    const ingredients = flatten(recipe.recipeIngredient ?? recipe.ingredients);
    if (ingredients.length === 0) {
      continue;
    }
    return JSON.stringify({
      name: clean(recipe.name),
      recipeYield: flatten(recipe.recipeYield ?? recipe.yield),
      ingredients,
      instructions: flatten(recipe.recipeInstructions),
    }).slice(0, MAX_CONTENT);
  }
  return null;
}

export function extractPageContent(html: string): PageContent {
  const structured = structuredRecipe(html);
  if (structured) {
    return { kind: "structured", content: structured };
  }
  const main = splitBlocks(html, "main").blocks[0]?.body ?? splitBlocks(html, "article").blocks[0]?.body;
  const mainText = main ? htmlToText(main) : "";
  const title = clean(splitBlocks(html, "title").blocks[0]?.body ?? "");
  const text = mainText.length > 300 ? `${title}\n${mainText}` : htmlToText(html);
  return { kind: "text", content: text.slice(0, MAX_CONTENT) };
}

/** The title and readable text of any web page. */
export function extractReadablePage(html: string): { title: string; text: string } {
  const page = stripComments(html);
  const title = clean(splitBlocks(page, "title").blocks[0]?.body ?? "");
  const body = splitBlocks(page, /<\/head\s*>/i.test(page) ? "head" : "title").rest;
  const main = splitBlocks(body, "main").blocks[0]?.body ?? splitBlocks(body, "article").blocks[0]?.body;
  const mainText = main ? htmlToText(main) : "";
  const recipe = structuredRecipe(page);
  const text = mainText.length > 300 ? mainText : htmlToText(body);
  return { title, text: recipe ? `Recipe data: ${recipe}\n\n${text}` : text };
}

/** A photo the page offers. `declared` is false when it was only guessed from an <img> tag. */
export type PageImage = { url: string; declared: boolean };

type ImageEntry = { url: string; edge: number };

const IMAGE_URL_MAX = 2000;
const PAGE_IMAGES_MAX = 3;
const UNSUPPORTED_IMAGE = /\.(svg|gif|ico|avif|mp4|webm)$/i;
const NOT_A_PHOTO = /logo|icon|avatar|gravatar|sprite|badge|banner|pixel|spacer|placeholder|spinner|emoji|button|profile|author|social|pinterest|facebook|instagram|advert/i;
const CROPPED = /-(\d{2,4})x(\d{2,4})(\.[a-z]+)$/i;

const isNode = (value: unknown): value is Node => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function hasType(node: Node, pattern: RegExp) {
  const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  return types.some((type) => typeof type === "string" && pattern.test(type));
}

/** Top-level nodes of every structured data block, including @graph members. */
function graphNodes(blocks: unknown[]): Node[] {
  const nodes: Node[] = [];
  const stack = [...blocks].reverse();
  while (stack.length > 0 && nodes.length < 500) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      stack.push(...node.slice(0, 500).reverse());
    } else if (isNode(node)) {
      nodes.push(node);
      if (node["@graph"]) {
        stack.push(node["@graph"]);
      }
    }
  }
  return nodes;
}

function resolveImage(value: unknown, base: URL): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const raw = decodeEntities(value.slice(0, IMAGE_URL_MAX * 2)).trim();
  if (!raw || raw.length > IMAGE_URL_MAX || raw.startsWith("#")) {
    return null;
  }
  try {
    const url = new URL(raw, base);
    if (url.protocol === "http:") {
      url.protocol = "https:";
    }
    if (url.protocol !== "https:" || UNSUPPORTED_IMAGE.test(url.pathname)) {
      return null;
    }
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

const pixels = (value: unknown) => {
  const size = typeof value === "number" ? value : typeof value === "string" ? parseInt(value, 10) : 0;
  return Number.isFinite(size) && size > 0 ? size : 0;
};

function imageEntries(value: unknown, byId: Map<string, Node>, base: URL, out: ImageEntry[] = [], depth = 0): ImageEntry[] {
  if (depth > 3 || out.length >= 20) {
    return out;
  }
  if (Array.isArray(value)) {
    for (const entry of value.slice(0, 20)) {
      imageEntries(entry, byId, base, out, depth + 1);
    }
  } else if (isNode(value)) {
    const address = value.contentUrl ?? value.url;
    if (address === undefined) {
      const target = typeof value["@id"] === "string" ? byId.get(value["@id"]) : undefined;
      return target ? imageEntries(target, byId, base, out, depth + 1) : out;
    }
    const url = resolveImage(Array.isArray(address) ? address[0] : address, base);
    if (url) {
      out.push({ url, edge: Math.max(pixels(value.width), pixels(value.height)) });
    }
  } else {
    const url = resolveImage(value, base);
    if (url) {
      out.push({ url, edge: 0 });
    }
  }
  return out;
}

/** Recipe plugins often list small crops first, so the same photo's full-size copy wins. */
function bestEntry(entries: ImageEntry[]): string | undefined {
  const first = entries[0];
  if (!first) {
    return undefined;
  }
  const path = new URL(first.url).pathname;
  if (CROPPED.test(path)) {
    const original = first.url.replace(CROPPED, "$3");
    const sized = entries
      .map((entry) => ({ url: entry.url, crop: CROPPED.exec(entry.url) }))
      .filter(({ url }) => url.replace(CROPPED, "$3") === original)
      .map(({ url, crop }) => ({ url, area: crop ? Number(crop[1]) * Number(crop[2]) : Infinity }))
      .sort((a, b) => b.area - a.area);
    return sized[0]?.url ?? first.url;
  }
  if (first.edge > 0 && first.edge < 600) {
    return entries.reduce((best, entry) => (entry.edge > best.edge ? entry : best)).url;
  }
  return first.url;
}

type Tag = { name: string; attrs: Record<string, string> };

function readTags(html: string): Tag[] {
  const tags: Tag[] = [];
  for (const match of html.matchAll(/<(meta|link|img|base)(\s[^<>]*)>/gi)) {
    if (tags.length >= 3000) {
      break;
    }
    const attrs: Record<string, string> = Object.create(null);
    for (const attr of match[2].slice(0, 8000).matchAll(/([^\s"'=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
      const key = attr[1].toLowerCase();
      attrs[key] ??= attr[2] ?? attr[3] ?? attr[4] ?? "";
    }
    tags.push({ name: match[1].toLowerCase(), attrs });
  }
  return tags;
}

function largestInSrcset(srcset: string | undefined): string | undefined {
  let best: { url: string; size: number } | undefined;
  for (const part of (srcset ?? "").split(/,\s+/).slice(0, 30)) {
    const [url, descriptor = "1x"] = part.trim().split(/\s+/);
    const size = parseFloat(descriptor) || 0;
    // Stop growing once a copy is large enough.
    if (url && (!best || (size > best.size && best.size < 1000))) {
      best = { url: url.replace(/,$/, ""), size };
    }
  }
  return best?.url;
}

function tagImage(attrs: Tag["attrs"], base: URL): string | null {
  const sources = [
    largestInSrcset(attrs["data-srcset"] ?? attrs["data-lazy-srcset"] ?? attrs.srcset),
    attrs["data-src"],
    attrs["data-lazy-src"],
    attrs["data-original"],
    attrs.src,
  ];
  for (const source of sources) {
    const url = resolveImage(source, base);
    if (url) {
      return url;
    }
  }
  return null;
}

/** The first likely photo in the page body, for pages that declare none. */
function guessedImage(html: string, base: URL): string | null {
  let body = splitBlocks(html, "main").blocks[0]?.body ?? splitBlocks(html, "article").blocks[0]?.body ?? html;
  for (const tag of ["nav", "footer", "aside"]) {
    body = splitBlocks(body, tag).rest;
  }
  for (const { name, attrs } of readTags(body)) {
    if (name !== "img") {
      continue;
    }
    const width = pixels(attrs.width);
    const height = pixels(attrs.height);
    if ((width && width < 300) || (height && height < 200)) {
      continue;
    }
    const url = tagImage(attrs, base);
    if (url && !NOT_A_PHOTO.test(`${new URL(url).pathname} ${attrs.class ?? ""} ${attrs.id ?? ""} ${attrs.alt ?? ""}`)) {
      return url;
    }
  }
  return null;
}

/** Likely main photos of a recipe page, best first. */
export function extractPageImages(html: string, pageUrl: URL): PageImage[] {
  const markup = splitBlocks(splitBlocks(stripComments(html), "script").rest, "style").rest;
  const tags = readTags(markup);
  const baseHref = tags.find((tag) => tag.name === "base")?.attrs.href;
  let base = pageUrl;
  if (baseHref) {
    try {
      base = new URL(decodeEntities(baseHref), pageUrl);
    } catch {
      // Keep the page address.
    }
  }

  const blocks = structuredData(html);
  const nodes = graphNodes(blocks);
  const byId = new Map<string, Node>();
  for (const node of nodes) {
    if (typeof node["@id"] === "string" && (node.contentUrl ?? node.url) !== undefined) {
      byId.set(node["@id"], node);
    }
  }
  const recipes = blocks.map(findRecipe).filter((node): node is Node => node !== null);
  const recipe = recipes.find((node) => flatten(node.recipeIngredient ?? node.ingredients).length > 0) ?? recipes[0];
  const recipeImages = recipe ? imageEntries(recipe.image ?? recipe.thumbnailUrl, byId, base) : [];

  const meta = (keys: string[]) =>
    tags.flatMap(({ name, attrs }) => {
      const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
      const url = name === "meta" && keys.includes(key) ? resolveImage(attrs.content, base) : null;
      return url ? [url] : [];
    });
  const social = [...meta(["og:image", "og:image:url", "og:image:secure_url"]), ...meta(["twitter:image", "twitter:image:src"])];
  const pageImages = nodes
    .filter((node) => hasType(node, /(^|[/#:])(WebPage|ItemPage|Article|NewsArticle|BlogPosting)$/i))
    .flatMap((node) => imageEntries(node.primaryImageOfPage ?? node.image, byId, base));
  const marked = tags.flatMap(({ name, attrs }) => {
    const microdata = (attrs.itemprop ?? "").toLowerCase() === "image";
    const url =
      name === "link" && (microdata || (attrs.rel ?? "").toLowerCase() === "image_src")
        ? resolveImage(attrs.href, base)
        : name === "meta" && microdata
          ? resolveImage(attrs.content, base)
          : name === "img" && microdata
            ? tagImage(attrs, base)
            : null;
    return url && !/logo|avatar|gravatar/i.test(new URL(url).pathname) ? [url] : [];
  });

  // A second source comes before more copies of the first, in case that copy is too large or missing.
  const ordered = [
    bestEntry(recipeImages),
    social[0],
    bestEntry(pageImages),
    ...social.slice(1),
    ...recipeImages.map((entry) => entry.url),
    ...marked,
  ].filter((url): url is string => Boolean(url));
  const images: PageImage[] = [...new Set(ordered)].slice(0, PAGE_IMAGES_MAX).map((url) => ({ url, declared: true }));
  if (images.length < PAGE_IMAGES_MAX) {
    const guess = guessedImage(markup, base);
    if (guess && !images.some((image) => image.url === guess)) {
      images.push({ url: guess, declared: false });
    }
  }
  return images;
}

export function looksLikeLogin(url: URL) {
  return /(^|\/)(log-?in|sign-?in|signin|auth|account\/login|subscribe|paywall)(\/|$|\.)/i.test(url.pathname);
}
