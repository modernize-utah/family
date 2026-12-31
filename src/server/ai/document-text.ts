import { inflateRawSync } from "node:zlib";
import { ValidationError } from "@/server/tenancy/errors";

const UNREADABLE = "That document couldn't be read.";
const LOCKED = "That document is password protected. Remove the password and try again.";
const unreadable = () => new ValidationError(UNREADABLE);

const MAX_ENTRY_BYTES = 20 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 40 * 1024 * 1024;
const MAX_ENTRIES = 5000;

const isZip = (data: Buffer) => data.length >= 4 && data.readUInt32LE(0) === 0x04034b50;
const isOle = (data: Buffer) => data.length >= 512 && data.readUInt32BE(0) === 0xd0cf11e0 && data.readUInt32BE(4) === 0xa1b11ae1;
const isRtf = (data: Buffer) => data.toString("latin1", 0, 5) === "{\\rtf";

/* ---------- ZIP ---------- */

/** Reads entries of a ZIP archive with a cap on the total decompressed size. */
export function openZip(data: Buffer) {
  if (isOle(data)) {
    // Office wraps encrypted files in the older container format.
    throw new ValidationError(LOCKED);
  }
  if (!isZip(data)) throw unreadable();
  let end = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65_557); i--) {
    if (data.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw unreadable();
  const total = data.readUInt16LE(end + 10);
  if (total > MAX_ENTRIES) throw unreadable();
  const entries = new Map<string, { method: number; size: number; offset: number }>();
  let at = data.readUInt32LE(end + 16);
  for (let i = 0; i < total; i++) {
    if (at + 46 > data.length || data.readUInt32LE(at) !== 0x02014b50) throw unreadable();
    const nameLength = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + nameLength);
    entries.set(name, { method: data.readUInt16LE(at + 10), size: data.readUInt32LE(at + 20), offset: data.readUInt32LE(at + 42) });
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  let budget = MAX_ARCHIVE_BYTES;
  return {
    names: [...entries.keys()],
    has: (name: string) => entries.has(name),
    read(name: string): string {
      const entry = entries.get(name);
      if (!entry) throw unreadable();
      const { offset, size, method } = entry;
      if (offset + 30 > data.length || data.readUInt32LE(offset) !== 0x04034b50) throw unreadable();
      const start = offset + 30 + data.readUInt16LE(offset + 26) + data.readUInt16LE(offset + 28);
      const raw = data.subarray(start, start + size);
      const limit = Math.min(MAX_ENTRY_BYTES, budget);
      let out: Buffer;
      try {
        if (limit <= 0) throw new Error("limit");
        if (method === 0) out = raw;
        else if (method === 8) out = inflateRawSync(raw, { maxOutputLength: limit });
        else throw new Error("method");
      } catch {
        throw unreadable();
      }
      budget -= out.length;
      return out.toString("utf8");
    },
  };
}

/* ---------- XML ---------- */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] !== "#") return ENTITIES[body.toLowerCase()] ?? whole;
    const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

type XmlHandler = {
  open?: (name: string, attrs: string, closed: boolean) => void;
  close?: (name: string) => void;
  text?: (text: string) => void;
  done?: () => boolean;
};

/** Walks XML tags in one pass. Nothing is fetched and no entities are expanded beyond the basic ones. */
function walkXml(xml: string, handler: XmlHandler) {
  let at = 0;
  while (at < xml.length && !handler.done?.()) {
    const lt = xml.indexOf("<", at);
    if (lt < 0) {
      handler.text?.(decodeEntities(xml.slice(at)));
      return;
    }
    if (lt > at) handler.text?.(decodeEntities(xml.slice(at, lt)));
    if (xml.startsWith("<!--", lt) || xml.startsWith("<![CDATA[", lt)) {
      const cdata = xml[lt + 2] === "[";
      const stop = xml.indexOf(cdata ? "]]>" : "-->", lt);
      if (stop < 0) return;
      if (cdata) handler.text?.(xml.slice(lt + 9, stop));
      at = stop + 3;
      continue;
    }
    const gt = xml.indexOf(">", lt);
    if (gt < 0) return;
    at = gt + 1;
    const body = xml.slice(lt + 1, gt);
    if (body[0] === "?" || body[0] === "!") continue;
    if (body[0] === "/") {
      handler.close?.(body.slice(1).trim());
      continue;
    }
    const closed = body.endsWith("/");
    const inner = closed ? body.slice(0, -1) : body;
    const space = inner.search(/\s/);
    const name = space < 0 ? inner : inner.slice(0, space);
    handler.open?.(name, space < 0 ? "" : inner.slice(space), closed);
    if (closed) handler.close?.(name);
  }
}

function attr(attrs: string, name: string) {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  return match ? decodeEntities(match[1] ?? match[2]) : "";
}

const local = (name: string) => name.slice(name.indexOf(":") + 1);

/** Collects the text runs of Word and PowerPoint XML. */
function ooxmlText(xml: string) {
  const out: string[] = [];
  let inText = false;
  let skip = 0;
  let cell = 0;
  walkXml(xml, {
    open(name, _attrs, closed) {
      const tag = local(name);
      // Fallback content repeats what was already read.
      if ((tag === "Fallback" || tag === "tabs") && !closed) skip++;
      if (skip) return;
      if (tag === "t" && !closed) inText = true;
      else if (tag === "tab" && closed) out.push("\t");
      else if (tag === "br" || tag === "cr") out.push("\n");
      else if (tag === "tc" && !closed) cell++;
    },
    close(name) {
      const tag = local(name);
      if ((tag === "Fallback" || tag === "tabs") && skip) {
        skip--;
        return;
      }
      if (skip) return;
      if (tag === "t") inText = false;
      else if (tag === "p") out.push(cell ? " " : "\n");
      else if (tag === "tc") {
        cell = Math.max(0, cell - 1);
        out.push("\t");
      } else if (tag === "tr") out.push("\n");
    },
    text(text) {
      if (inText && !skip) out.push(text);
    },
  });
  return out.join("");
}

const numbered = (names: string[], pattern: RegExp) =>
  names
    .map((name) => ({ name, n: Number(pattern.exec(name)?.[1]) }))
    .filter((item) => Number.isFinite(item.n))
    .sort((a, b) => a.n - b.n);

function pptxText(data: Buffer) {
  const zip = openZip(data);
  return numbered(zip.names, /^ppt\/slides\/slide(\d+)\.xml$/)
    .map(({ name, n }) => {
      const notes = `ppt/notesSlides/notesSlide${n}.xml`;
      const extra = zip.has(notes) ? ooxmlText(zip.read(notes)).trim() : "";
      return `Slide ${n}\n${ooxmlText(zip.read(name)).trim()}${extra && !/^\d+$/.test(extra) ? `\nNotes: ${extra}` : ""}`;
    })
    .join("\n\n");
}

function columnIndex(ref: string) {
  let index = 0;
  for (const char of /^[A-Z]{1,3}/.exec(ref)?.[0] ?? "") index = index * 26 + char.charCodeAt(0) - 64;
  return index - 1;
}

/** Indexes of cell styles whose number format shows a date. */
function xlsxDateStyles(zip: ReturnType<typeof openZip>) {
  const styles = new Set<number>();
  if (!zip.has("xl/styles.xml")) return styles;
  const custom = new Set<number>();
  let inXfs = false;
  let index = 0;
  walkXml(zip.read("xl/styles.xml"), {
    open(name, attrs, closed) {
      const tag = local(name);
      if (tag === "numFmt") {
        const code = attr(attrs, "formatCode").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
        if (/[dy]/i.test(code)) custom.add(Number(attr(attrs, "numFmtId")));
      } else if (tag === "cellXfs" && !closed) inXfs = true;
      else if (tag === "xf" && inXfs) {
        const id = Number(attr(attrs, "numFmtId"));
        if ((id >= 14 && id <= 17) || id === 22 || custom.has(id)) styles.add(index);
        index++;
      }
    },
    close(name) {
      if (local(name) === "cellXfs") inXfs = false;
    },
  });
  return styles;
}

function excelDate(serial: number, from1904: boolean) {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2_958_465) return "";
  const epoch = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return new Date(epoch + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);
}

function xlsxText(data: Buffer, maxChars: number) {
  return readXlsx(data, maxChars, false)
    .map((sheet) => `Sheet: ${sheet.name}\n${sheet.rows.map((row) => row.join("\t")).join("\n")}`)
    .join("\n\n");
}

/** Reads the cells of each non-empty sheet in an Excel workbook. Date cells become YYYY-MM-DD. */
export function readXlsxSheets(data: Buffer, maxChars: number, maxRows: number) {
  try {
    return readXlsx(data, maxChars, true, maxRows);
  } catch (error) {
    throw error instanceof ValidationError ? error : unreadable();
  }
}

function readXlsx(data: Buffer, maxChars: number, cells: boolean, maxRows = Infinity) {
  const zip = openZip(data);
  const dateStyles = cells ? xlsxDateStyles(zip) : new Set<number>();
  let from1904 = false;
  const shared: string[] = [];
  if (zip.has("xl/sharedStrings.xml")) {
    let current = "";
    let inText = false;
    let phonetic = false;
    walkXml(zip.read("xl/sharedStrings.xml"), {
      open(name, _attrs, closed) {
        const tag = local(name);
        if (tag === "si") current = "";
        else if (tag === "rPh" && !closed) phonetic = true;
        else if (tag === "t" && !closed) inText = true;
      },
      close(name) {
        const tag = local(name);
        if (tag === "si") shared.push(current);
        else if (tag === "rPh") phonetic = false;
        else if (tag === "t") inText = false;
      },
      text(text) {
        if (inText && !phonetic) current += text;
      },
    });
  }
  const targets = new Map<string, string>();
  if (zip.has("xl/_rels/workbook.xml.rels")) {
    walkXml(zip.read("xl/_rels/workbook.xml.rels"), {
      open(name, attrs) {
        if (local(name) !== "Relationship") return;
        const target = attr(attrs, "Target");
        targets.set(attr(attrs, "Id"), target.startsWith("/") ? target.slice(1) : `xl/${target}`);
      },
    });
  }
  const sheets: Array<{ title: string; path: string }> = [];
  walkXml(zip.read("xl/workbook.xml"), {
    open(name, attrs) {
      if (local(name) === "workbookPr") from1904 = /^(1|true)$/.test(attr(attrs, "date1904"));
      if (local(name) !== "sheet") return;
      const path = targets.get(attr(attrs, "r:id")) ?? `xl/worksheets/sheet${sheets.length + 1}.xml`;
      if (zip.has(path)) sheets.push({ title: attr(attrs, "name"), path });
    },
  });

  const out: Array<{ name: string; rows: string[][] }> = [];
  let length = 0;
  const seen = new Set<string>();
  for (const sheet of sheets) {
    if (length > maxChars || seen.has(sheet.path)) continue;
    seen.add(sheet.path);
    const rows: string[][] = [];
    let row: string[] = [];
    let type = "";
    let isDate = false;
    let column = 0;
    let value = "";
    let capture = false;
    walkXml(zip.read(sheet.path), {
      open(name, attrs, closed) {
        const tag = local(name);
        if (tag === "row") row = [];
        else if (tag === "c") {
          type = attr(attrs, "t");
          isDate = cells && (type === "" || type === "n") && dateStyles.has(Number(attr(attrs, "s") || -1));
          const index = columnIndex(attr(attrs, "r"));
          column = index >= 0 ? Math.min(index, 200) : row.length;
          value = "";
        } else if ((tag === "v" || tag === "t") && !closed) capture = true;
      },
      close(name) {
        const tag = local(name);
        if (tag === "v" || tag === "t") capture = false;
        else if (tag === "c" && value !== "" && column < 200) {
          while (row.length < column) row.push("");
          const content = type === "s" ? (shared[Number(value)] ?? "") : type === "b" ? (value === "1" ? "TRUE" : "FALSE") : value;
          row[column] = cells ? (isDate && excelDate(Number(value), from1904)) || content : content.replace(/\s+/g, " ");
          length += row[column].length;
        } else if (tag === "row" && row.length) {
          rows.push(row);
          length += row.length;
        }
      },
      text(text) {
        if (capture) value += text;
      },
      done: () => length > maxChars || rows.length >= maxRows,
    });
    if (rows.length) out.push({ name: sheet.title, rows });
  }
  return out;
}

function odfText(data: Buffer, maxChars: number) {
  const out: string[] = [];
  let length = 0;
  let depth = 0;
  let cell = 0;
  let row: string[] = [];
  let current = "";
  let repeat = 1;
  const emit = (text: string) => {
    length += text.length;
    if (cell) current += text;
    else out.push(text);
  };
  walkXml(openZip(data).read("content.xml"), {
    open(name, attrs, closed) {
      if (name === "text:p" || name === "text:h") {
        if (!closed) depth++;
      } else if (name === "text:s") emit(" ".repeat(Math.min(Number(attr(attrs, "text:c")) || 1, 20)));
      else if (name === "text:tab") emit("\t");
      else if (name === "text:line-break") emit("\n");
      else if (name === "table:table") {
        const title = attr(attrs, "table:name");
        if (title) emit(`${title}\n`);
      } else if (name === "table:table-row") row = [];
      else if (name === "table:table-cell") {
        repeat = Math.min(Number(attr(attrs, "table:number-columns-repeated")) || 1, 50);
        current = "";
        cell = 1;
      }
    },
    close(name) {
      if (name === "text:p" || name === "text:h") {
        depth = Math.max(0, depth - 1);
        emit(cell ? " " : "\n");
      } else if (name === "table:table-cell") {
        cell = 0;
        const value = current.trim();
        for (let i = 0; i < (value ? Math.min(repeat, 5) : repeat) && row.length < 200; i++) row.push(value);
      } else if (name === "table:table-row") {
        const line = row.join("\t").trimEnd();
        if (line) {
          out.push(`${line}\n`);
          length += row.length;
        }
        row = [];
      } else if (name === "draw:page") emit("\n");
    },
    text(text) {
      if (depth) emit(text);
    },
    done: () => length > maxChars,
  });
  return out.join("");
}

/* ---------- RTF ---------- */

const RTF_SKIP = new Set([
  "fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "header", "footer", "headerl", "headerr", "headerf",
  "footerl", "footerr", "footerf", "listtable", "listoverridetable", "rsidtbl", "themedata", "datastore", "xmlnstbl",
  "generator", "latentstyles", "fldinst", "filetbl", "revtbl", "colorschememapping", "pgdsctbl",
]);
const RTF_CHARS: Record<string, string> = {
  par: "\n", line: "\n", sect: "\n", page: "\n", row: "\n", tab: "\t", cell: "\t",
  emdash: "—", endash: "–", bullet: "•", lquote: "‘", rquote: "’", ldblquote: "“", rdblquote: "”",
};
const cp1252 = new TextDecoder("windows-1252");

function rtfText(data: Buffer) {
  const src = data.toString("latin1");
  const out: string[] = [];
  const stack: Array<{ skip: boolean; uc: number }> = [];
  let state = { skip: false, uc: 1 };
  let pending = 0;
  const emit = (text: string) => {
    if (pending > 0) {
      pending--;
      return;
    }
    if (!state.skip) out.push(text);
  };
  const word = /\\([a-zA-Z]{1,32})(-?\d{1,10})? ?/y;
  let i = 0;
  while (i < src.length) {
    const char = src[i];
    if (char === "{") {
      if (stack.length > 1000) throw unreadable();
      stack.push(state);
      state = { ...state };
      i++;
    } else if (char === "}") {
      state = stack.pop() ?? state;
      i++;
    } else if (char === "\r" || char === "\n") {
      i++;
    } else if (char !== "\\") {
      emit(char);
      i++;
    } else {
      const next = src[i + 1];
      word.lastIndex = i;
      const match = word.exec(src);
      if (match) {
        i = word.lastIndex;
        const [, name, param] = match;
        const n = Number(param);
        if (RTF_SKIP.has(name)) state.skip = true;
        else if (name === "bin") i += Math.max(0, n || 0);
        else if (name === "uc") state.uc = Math.max(0, Math.min(n || 0, 10));
        else if (name === "u") {
          emit(String.fromCharCode(n < 0 ? n + 65536 : n));
          pending = state.uc;
        } else if (Object.hasOwn(RTF_CHARS, name)) emit(RTF_CHARS[name]);
      } else if (next === "'") {
        emit(cp1252.decode(Uint8Array.of(parseInt(src.slice(i + 2, i + 4), 16) || 32)));
        i += 4;
      } else {
        if (next === "*") state.skip = true;
        else if (next === "~") emit(" ");
        else if (next === "_") emit("-");
        else if (next === "\n" || next === "\r") emit("\n");
        else if (next === "\\" || next === "{" || next === "}") emit(next);
        i += 2;
      }
    }
  }
  return out.join("");
}

/* ---------- Legacy Word (.doc) ---------- */

/** Reads the named streams of an OLE compound file. */
function openOle(data: Buffer) {
  const shift = data.readUInt16LE(30);
  if (shift !== 9 && shift !== 12) throw unreadable();
  const size = 1 << shift;
  const sector = (n: number) => {
    const start = (n + 1) * size;
    if (n >= 0xfffffffa || start + size > data.length) throw unreadable();
    return data.subarray(start, start + size);
  };
  const words = (buf: Buffer) => Array.from({ length: buf.length >> 2 }, (_, i) => buf.readUInt32LE(i * 4));
  const maxSectors = Math.floor(data.length / size);

  const fatSectors = words(data.subarray(76, 512)).filter((n) => n < 0xfffffffa);
  let difat = data.readUInt32LE(68);
  for (let guard = 0; difat < 0xfffffffa; guard++) {
    if (guard > maxSectors) throw unreadable();
    const list = words(sector(difat));
    difat = list.pop()!;
    fatSectors.push(...list.filter((n) => n < 0xfffffffa));
  }
  if (fatSectors.length > maxSectors) throw unreadable();
  const fat = fatSectors.flatMap((n) => words(sector(n)));

  const chain = (start: number, table: number[], get: (n: number) => Buffer) => {
    const parts: Buffer[] = [];
    for (let n = start; n < 0xfffffffa; n = table[n] ?? 0xfffffffe) {
      if (parts.length > Math.min(table.length, data.length / 64)) throw unreadable();
      parts.push(get(n));
    }
    return Buffer.concat(parts);
  };

  const directory = chain(data.readUInt32LE(48), fat, sector);
  const entries: Array<{ name: string; start: number; length: number }> = [];
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const nameLength = Math.min(directory.readUInt16LE(at + 64), 64);
    entries.push({
      name: directory.toString("utf16le", at, at + Math.max(0, nameLength - 2)),
      start: directory.readUInt32LE(at + 116),
      length: directory.readUInt32LE(at + 120),
    });
  }
  const root = entries[0];
  if (!root) throw unreadable();
  let mini: { stream: Buffer; fat: number[] } | null = null;
  return (name: string) => {
    const entry = entries.find((item) => item.name === name);
    if (!entry) throw unreadable();
    if (entry.length >= 4096) return chain(entry.start, fat, sector).subarray(0, entry.length);
    mini ??= { stream: chain(root.start, fat, sector), fat: words(chain(data.readUInt32LE(60), fat, sector)) };
    const { stream, fat: miniFat } = mini;
    return chain(entry.start, miniFat, (n) => stream.subarray(n * 64, n * 64 + 64)).subarray(0, entry.length);
  };
}

/** Extracts body text from a Word 97–2003 file through its piece table. */
function docText(data: Buffer) {
  if (isRtf(data)) return rtfText(data);
  if (isZip(data)) return ooxmlText(openZip(data).read("word/document.xml"));
  if (!isOle(data)) throw unreadable();
  const stream = openOle(data);
  const word = stream("WordDocument");
  if (word.length < 0x1aa || word.readUInt16LE(0) !== 0xa5ec) throw unreadable();
  const flags = word.readUInt16LE(0x0a);
  if (flags & 0x0100) throw new ValidationError(LOCKED);
  const table = stream(flags & 0x0200 ? "1Table" : "0Table");
  const bodyLength = word.readUInt32LE(0x4c);
  let at = word.readUInt32LE(0x1a2);
  const end = at + word.readUInt32LE(0x1a6);
  if (end > table.length || end <= at) throw unreadable();
  while (at < end && table[at] === 1) at += 3 + table.readUInt16LE(at + 1);
  if (table[at] !== 2) throw unreadable();
  const length = table.readUInt32LE(at + 1);
  const plc = at + 5;
  if (plc + length > table.length) throw unreadable();
  const pieces = Math.floor((length - 4) / 12);
  const parts: string[] = [];
  let read = 0;
  for (let i = 0; i < pieces && read < bodyLength; i++) {
    const from = table.readUInt32LE(plc + i * 4);
    const count = Math.min(table.readUInt32LE(plc + i * 4 + 4) - from, bodyLength - read, word.length - read);
    if (count <= 0) break;
    const fc = table.readUInt32LE(plc + (pieces + 1) * 4 + i * 8 + 2);
    if (fc & 0x40000000) {
      const offset = (fc & 0x3fffffff) >> 1;
      parts.push(cp1252.decode(word.subarray(offset, offset + count)));
    } else {
      parts.push(word.toString("utf16le", fc, fc + count * 2));
    }
    read += count;
  }
  // Fields are 0x13 code 0x14 result 0x15. Keep only the result.
  let text = "";
  const fields: boolean[] = [];
  let hidden = 0;
  for (const char of parts.join("")) {
    if (char === "\x13") {
      fields.push(false);
      hidden++;
    } else if (char === "\x14") {
      if (fields.at(-1) === false) {
        fields[fields.length - 1] = true;
        hidden--;
      }
    } else if (char === "\x15") {
      if (fields.pop() === false) hidden--;
    } else if (!hidden) text += char;
  }
  return text.replace(/\x07\x07/g, "\n").replace(/\x07/g, "\t").replace(/[\r\x0b\x0c]/g, "\n").replace(/\x1e/g, "-");
}

/* ---------- Plain text ---------- */

export function decodeText(data: Buffer) {
  if (data[0] === 0xff && data[1] === 0xfe) return data.toString("utf16le", 2);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder("utf-16be").decode(data);
  if (data.subarray(0, 8000).includes(0)) throw unreadable();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return cp1252.decode(data);
  }
}

function htmlText(html: string) {
  const out: string[] = [];
  let skip = "";
  const lower = html.replace(/[A-Z]/g, (c) => c.toLowerCase());
  let at = 0;
  while (at < html.length) {
    const lt = html.indexOf("<", at);
    if (lt < 0) {
      if (!skip) out.push(html.slice(at));
      break;
    }
    if (!skip) out.push(html.slice(at, lt));
    if (html.startsWith("<!--", lt)) {
      const stop = html.indexOf("-->", lt);
      if (stop < 0) break;
      at = stop + 3;
      continue;
    }
    const gt = html.indexOf(">", lt);
    if (gt < 0) break;
    const [, closing, tag] = /^(\/?)([a-z0-9]+)/.exec(lower.slice(lt + 1, Math.min(gt, lt + 20))) ?? [];
    at = gt + 1;
    if (!tag) continue;
    if (skip) {
      if (closing && tag === skip) skip = "";
    } else if (!closing && ["script", "style", "head", "noscript", "template"].includes(tag)) skip = tag;
    else if (/^(p|div|br|li|tr|h[1-6]|section|article|table|ul|ol)$/.test(tag)) out.push("\n");
    else if (closing && (tag === "td" || tag === "th")) out.push("\t");
  }
  return decodeEntities(out.join(""));
}

function tidy(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffe\uffff]/g, "")
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function clipText(text: string, max: number) {
  const clean = tidy(text);
  return clean.length > max ? `${clean.slice(0, max).replace(/[\ud800-\udbff]$/, "")}\n\n[The rest of this document was cut off because it is too long.]` : clean;
}

/** Extracts readable text from a non-PDF document. */
export function extractDocumentText(extension: string, data: Buffer, maxChars: number): string {
  let text: string;
  try {
    switch (extension) {
      case "doc":
        text = docText(data);
        break;
      case "docx":
        text = ooxmlText(openZip(data).read("word/document.xml"));
        break;
      case "xlsx":
        text = xlsxText(data, maxChars);
        break;
      case "pptx":
        text = pptxText(data);
        break;
      case "odt":
      case "ods":
      case "odp":
        text = odfText(data, maxChars);
        break;
      case "rtf":
        if (!isRtf(data)) throw unreadable();
        text = rtfText(data);
        break;
      case "html":
      case "htm":
        text = htmlText(decodeText(data));
        break;
      default:
        text = decodeText(data);
    }
  } catch (error) {
    throw error instanceof ValidationError ? error : unreadable();
  }
  const result = clipText(text, maxChars);
  if (!result) throw new ValidationError("No readable text was found in that document.");
  return result;
}
