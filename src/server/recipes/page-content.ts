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

function structuredRecipe(html: string): string | null {
  for (const block of splitBlocks(html, "script").blocks) {
    if (!/application\/ld\+json/i.test(block.attrs)) {
      continue;
    }
    let data: unknown;
    try {
      data = JSON.parse(block.body.trim().replace(/^<!\[CDATA\[|\]\]>$/g, ""));
    } catch {
      continue;
    }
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

export function looksLikeLogin(url: URL) {
  return /(^|\/)(log-?in|sign-?in|signin|auth|account\/login|subscribe|paywall)(\/|$|\.)/i.test(url.pathname);
}
