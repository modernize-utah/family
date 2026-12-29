import { lookup } from "node:dns/promises";
import { request } from "node:https";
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

export function parseImageUrl(value: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new ValidationError("Enter a valid image URL");
  }
  if (url.protocol !== "https:") {
    throw new ValidationError("Image URL must use https");
  }
  if (url.username || url.password || (url.port && url.port !== "443")) {
    throw new ValidationError("That image URL is not allowed");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || !host.includes(".") || /(^|\.)(localhost|local|internal)\.?$/i.test(host)) {
    throw new ValidationError("That image URL is not allowed");
  }
  return url;
}

type Resolved = { address: string; family: number };
type Hop = { redirect: string } | { data: Buffer };

async function resolvePublic(host: string): Promise<Resolved> {
  let records: Resolved[];
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new ValidationError("That image host could not be found");
  }
  if (records.length === 0 || records.some((record) => !isPublicAddress(record.address))) {
    throw new ValidationError("That image URL is not allowed");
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

function fetchHop(url: URL, target: Resolved, signal: AbortSignal): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        agent: false,
        signal,
        lookup: pinnedLookup(target),
        headers: { accept: "image/webp,image/png,image/jpeg", "user-agent": "Mozilla/5.0 (compatible; FamilyImageFetcher/1.0)" },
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
          fail(`The image could not be downloaded (HTTP ${status})`);
          return;
        }
        const tooLarge = "The image at that URL is larger than 8 MB";
        if (Number(res.headers["content-length"] ?? 0) > DOWNLOAD_MAX_BYTES) {
          fail(tooLarge);
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > DOWNLOAD_MAX_BYTES) {
            fail(tooLarge);
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => resolve({ data: Buffer.concat(chunks) }));
        res.on("error", reject);
        res.on("close", () => reject(new ValidationError("The image download was interrupted")));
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

export async function downloadImage(value: string, deps: DownloadDeps = { resolve: resolvePublic, fetchHop }): Promise<Buffer> {
  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  let url = parseImageUrl(value);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const target = await withAbort(deps.resolve(url.hostname), signal);
      if (!isPublicAddress(target.address)) {
        throw new ValidationError("That image URL is not allowed");
      }
      const result = await deps.fetchHop(url, target, signal);
      if ("data" in result) {
        return result.data;
      }
      url = parseImageUrl(result.redirect, url);
    }
  } catch (error) {
    if (signal.aborted) {
      throw new ValidationError("The image download timed out");
    }
    if (error instanceof ValidationError) {
      throw error;
    }
    throw new ValidationError("The image could not be downloaded");
  }
  throw new ValidationError("The image URL redirected too many times");
}
