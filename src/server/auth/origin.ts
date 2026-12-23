function allowedOrigins(request: Request): Set<string> {
  const origins = new Set<string>();
  for (const value of [process.env.AUTH_URL, process.env.NEXT_PUBLIC_APP_URL, "http://localhost:3000"]) {
    if (!value) {
      continue;
    }
    try {
      origins.add(new URL(value).origin);
    } catch {
      // Ignore malformed configured origins.
    }
  }
  try {
    origins.add(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URLs.
  }
  return origins;
}

export function appOrigin(): string {
  return process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export function cookieMutationAllowed(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return true;
  }
  const origin = request.headers.get("origin");
  if (!origin) {
    return true;
  }
  try {
    return allowedOrigins(request).has(new URL(origin).origin);
  } catch {
    return false;
  }
}
