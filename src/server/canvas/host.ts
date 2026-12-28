import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ValidationError } from "@/server/tenancy/errors";

const BLOCKED_HOSTS = new Set(["localhost", "localhost.localdomain"]);

export function normalizeCanvasHost(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ValidationError("Enter your school's Canvas URL");
  }
  let url: URL;
  try {
    url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new ValidationError("Enter a valid Canvas URL");
  }
  const host = url.hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host.includes(" ") || isIP(host) || BLOCKED_HOSTS.has(host)) {
    throw new ValidationError("Enter a valid Canvas hostname");
  }
  if (!host.includes(".")) {
    throw new ValidationError("Enter a valid Canvas hostname");
  }
  return host;
}

export function canvasOrigin(host: string): string {
  const protocol = process.env.NODE_ENV === "production" ? "https" : "https";
  return `${protocol}://${host}`;
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((sum, part) => (sum << 8) + Number(part), 0) >>> 0;
}

function isPrivateAddress(address: string): boolean {
  if (address === "::1" || address === "0:0:0:0:0:0:0:1") {
    return true;
  }
  if (address.startsWith("fe80:") || address.startsWith("fc") || address.startsWith("fd")) {
    return true;
  }
  if (!isIP(address) || address.includes(":")) {
    return address.startsWith("127.");
  }
  const value = ipv4ToInt(address);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt("0.0.0.0"), ipv4ToInt("0.255.255.255")],
    [ipv4ToInt("10.0.0.0"), ipv4ToInt("10.255.255.255")],
    [ipv4ToInt("127.0.0.0"), ipv4ToInt("127.255.255.255")],
    [ipv4ToInt("169.254.0.0"), ipv4ToInt("169.254.255.255")],
    [ipv4ToInt("172.16.0.0"), ipv4ToInt("172.31.255.255")],
    [ipv4ToInt("192.168.0.0"), ipv4ToInt("192.168.255.255")],
  ];
  return ranges.some(([start, end]) => value >= start && value <= end);
}

export async function assertPublicCanvasHost(host: string): Promise<void> {
  if (isIP(host) || BLOCKED_HOSTS.has(host)) {
    throw new ValidationError("That Canvas host is not allowed");
  }
  let records: Array<{ address: string }>;
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new ValidationError("That Canvas host could not be resolved");
  }
  if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) {
    throw new ValidationError("That Canvas host is not allowed");
  }
}

export function parseCanvasFeedUrl(input: string, expectedHost?: string | null): { host: string; url: string } {
  const trimmed = input.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ValidationError("Enter a valid Canvas calendar URL");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new ValidationError("Canvas calendar URLs must use HTTPS");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ValidationError("Enter a valid Canvas calendar URL");
  }
  const host = normalizeCanvasHost(url.hostname);
  if (expectedHost && host !== expectedHost) {
    throw new ValidationError("The calendar URL must be from the same Canvas school");
  }
  if (!/^\/feeds\/calendars\/.+\.ics$/i.test(url.pathname)) {
    throw new ValidationError("Enter a Canvas calendar feed URL ending in .ics");
  }
  return { host, url: url.toString() };
}

export function canvasApiUrl(host: string, path: string): string {
  return `${canvasOrigin(host)}${path.startsWith("/") ? path : `/${path}`}`;
}
