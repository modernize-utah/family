import { normalizeGameCode } from "@/lib/mindreader";

export function playerCookieName(code: string, prefix = "mr"): string {
  return `${prefix}_${normalizeGameCode(code)}`;
}

export function readPlayerToken(request: Request, code: string, prefix = "mr"): string | null {
  const name = playerCookieName(code, prefix);
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export function playerCookie(code: string, token: string, prefix = "mr"): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${playerCookieName(code, prefix)}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`;
}

export function requestIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
