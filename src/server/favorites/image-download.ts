import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { promisify } from "node:util";
import { brotliDecompress, gunzip, inflate } from "node:zlib";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { ValidationError } from "@/server/tenancy/errors";

export const DOWNLOAD_MAX_BYTES = 8 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

const blockedV4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  blockedV4.addSubnet(network, prefix, "ipv4");
}

// Only global unicast IPv6 is allowed, which excludes mapped, NAT64, and private ranges.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6");
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6");
blockedV6.addSubnet("3fff::", 20, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    return !blockedV4.check(address, "ipv4");
  }
  if (family === 6) {
    return globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
  }
  return false;
}

type FetchProfile = {
  noun: string;
  label: string;
  maxBytes: number;
  timeoutMs: number;
  maxRedirects: number;
  headers: Record<string, string>;
  decompress: boolean;
  statusMessage: (status: number) => string;
  acceptType?: (contentType: string) => string | null;
};

const IMAGE: FetchProfile = {
  noun: "image",
  label: "Image",
  maxBytes: DOWNLOAD_MAX_BYTES,
  timeoutMs: DOWNLOAD_TIMEOUT_MS,
  maxRedirects: MAX_REDIRECTS,
  headers: { accept: "image/webp,image/png,image/jpeg", "user-agent": "Mozilla/5.0 (compatible; FamilyImageFetcher/1.0)" },
  decompress: false,
  statusMessage: (status) => `The image could not be downloaded (HTTP ${status})`,
};

const PAGE_FALLBACK = "Try uploading a screenshot of the recipe instead.";

const PAGE: FetchProfile = {
  noun: "page",
  label: "Page",
  maxBytes: 5 * 1024 * 1024,
  timeoutMs: 15_000,
  maxRedirects: 5,
  headers: {
    accept: "text/html,application/xhtml+xml",
    "accept-language": "en-US,en;q=0.9",
    "accept-encoding": "gzip, deflate, br",
    "user-agent": "Mozilla/5.0 (compatible; FamilyRecipeFetcher/1.0)",
  },
  decompress: true,
  statusMessage: (status) => {
    if ([401, 402, 403, 429, 451].includes(status)) {
      return `That site blocked access or requires a login. ${PAGE_FALLBACK}`;
    }
    if (status === 404 || status === 410) {
      return "That page could not be found";
    }
    return `That page could not be loaded (HTTP ${status}). ${PAGE_FALLBACK}`;
  },
  acceptType: (contentType) =>
    !contentType || /^(text\/html|application\/xhtml\+xml|text\/plain)/i.test(contentType)
      ? null
      : `That link is not a web page. ${PAGE_FALLBACK}`,
};

const WEB: FetchProfile = {
  ...PAGE,
  headers: {
    ...PAGE.headers,
    accept: "text/html,application/xhtml+xml,text/plain;q=0.9,application/pdf;q=0.8",
    "user-agent": "Mozilla/5.0 (compatible; FamilyWebReader/1.0)",
  },
  statusMessage: (status) => {
    if ([401, 402, 403, 429, 451].includes(status)) {
      return "That site blocked access or requires a login.";
    }
    if (status === 404 || status === 410) {
      return "That page could not be found.";
    }
    return `That page could not be loaded (HTTP ${status}).`;
  },
  acceptType: (contentType) =>
    !contentType || /^(text\/(html|plain|markdown)|application\/(xhtml\+xml|pdf|json))/i.test(contentType)
      ? null
      : "That link is not a web page or PDF.",
};

function parsePublicUrl(profile: FetchProfile, value: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new ValidationError(`Enter a valid ${profile.noun} URL`);
  }
  if (url.protocol !== "https:") {
    throw new ValidationError(`${profile.label} URL must use https`);
  }
  if (url.username || url.password || (url.port && url.port !== "443")) {
    throw new ValidationError(`That ${profile.noun} URL is not allowed`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || !host.includes(".") || /(^|\.)(localhost|local|internal)\.?$/i.test(host)) {
    throw new ValidationError(`That ${profile.noun} URL is not allowed`);
  }
  return url;
}

export function parseImageUrl(value: string, base?: URL): URL {
  return parsePublicUrl(IMAGE, value, base);
}

export function parsePageUrl(value: string, base?: URL): URL {
  return parsePublicUrl(PAGE, value, base);
}

type Resolved = { address: string; family: number };
type Hop = { redirect: string } | { data: Buffer; contentType?: string };

async function resolvePublic(host: string, profile: FetchProfile = IMAGE): Promise<Resolved> {
  let records: Resolved[];
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new ValidationError(`That ${profile.noun} host could not be found`);
  }
  if (records.length === 0 || records.some((record) => !isPublicAddress(record.address))) {
    throw new ValidationError(`That ${profile.noun} URL is not allowed`);
  }
  return records.find((record) => record.family === 4) ?? records[0];
}

/** Always answers with the address that was checked, so DNS cannot change between check and connect. */
function pinnedLookup({ address, family }: Resolved): LookupFunction {
  return (_host, options, callback) => {
    if (options.all) {
      callback(null, [{ address, family }]);
    } else {
      callback(null, address, family);
    }
  };
}

const DECODERS = { gzip: promisify(gunzip), deflate: promisify(inflate), br: promisify(brotliDecompress) };

function fetchHopFor(profile: FetchProfile) {
  return (url: URL, target: Resolved, signal: AbortSignal): Promise<Hop> => fetchHop(profile, url, target, signal);
}

function fetchHop(profile: FetchProfile, url: URL, target: Resolved, signal: AbortSignal): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        agent: false,
        signal,
        lookup: pinnedLookup(target),
        headers: profile.headers,
      },
      (res) => {
        const fail = (message: string) => {
          reject(new ValidationError(message));
          res.destroy();
        };
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          resolve({ redirect: res.headers.location });
          res.destroy();
          return;
        }
        if (status !== 200) {
          fail(profile.statusMessage(status));
          return;
        }
        const contentType = res.headers["content-type"] ?? "";
        const wrongType = profile.acceptType?.(contentType);
        if (wrongType) {
          fail(wrongType);
          return;
        }
        const tooLarge = `The ${profile.noun} at that URL is larger than ${profile.maxBytes / (1024 * 1024)} MB`;
        if (Number(res.headers["content-length"] ?? 0) > profile.maxBytes) {
          fail(tooLarge);
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > profile.maxBytes) {
            fail(tooLarge);
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const data = Buffer.concat(chunks);
          const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
          const decode = profile.decompress ? DECODERS[encoding as keyof typeof DECODERS] : undefined;
          if (!decode) {
            resolve({ data, contentType });
            return;
          }
          decode(data, { maxOutputLength: profile.maxBytes }).then(
            (decoded) => resolve({ data: decoded, contentType }),
            (error: { code?: string }) =>
              reject(
                new ValidationError(
                  error.code === "ERR_BUFFER_TOO_LARGE" ? tooLarge : `The ${profile.noun} could not be downloaded`,
                ),
              ),
          );
        });
        res.on("error", reject);
        res.on("close", () => {
          if (!res.complete) {
            reject(new ValidationError(`The ${profile.noun} download was interrupted`));
          }
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

export type DownloadDeps = {
  resolve: (host: string) => Promise<Resolved>;
  fetchHop: (url: URL, target: Resolved, signal: AbortSignal) => Promise<Hop>;
};

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

async function download(profile: FetchProfile, value: string, deps?: DownloadDeps) {
  const { resolve, fetchHop: hop } = deps ?? {
    resolve: (host: string) => resolvePublic(host, profile),
    fetchHop: fetchHopFor(profile),
  };
  const signal = AbortSignal.timeout(profile.timeoutMs);
  let url = parsePublicUrl(profile, value);
  try {
    for (let count = 0; count <= profile.maxRedirects; count += 1) {
      const target = await withAbort(resolve(url.hostname), signal);
      if (!isPublicAddress(target.address)) {
        throw new ValidationError(`That ${profile.noun} URL is not allowed`);
      }
      const result = await hop(url, target, signal);
      if ("data" in result) {
        return { data: result.data, contentType: result.contentType ?? "", url };
      }
      url = parsePublicUrl(profile, result.redirect, url);
    }
  } catch (error) {
    if (signal.aborted) {
      throw new ValidationError(`The ${profile.noun} download timed out`);
    }
    if (error instanceof ValidationError) {
      throw error;
    }
    throw new ValidationError(`The ${profile.noun} could not be downloaded`);
  }
  throw new ValidationError(`The ${profile.noun} URL redirected too many times`);
}

export async function downloadImage(value: string, deps?: DownloadDeps): Promise<Buffer> {
  return (await download(IMAGE, value, deps)).data;
}

export function decodePage(data: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? "utf-8";
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  return decoder.decode(data);
}

export async function downloadPage(value: string, deps?: DownloadDeps): Promise<{ html: string; url: URL }> {
  const { data, contentType, url } = await download(PAGE, value, deps);
  return { html: decodePage(data, contentType), url };
}

/** Downloads a public page or PDF for the assistant to read. */
export function downloadWebPage(value: string, deps?: DownloadDeps) {
  return download(WEB, value, deps);
}
