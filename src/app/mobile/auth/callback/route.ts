import { APP_REDIRECT_URI } from "@family/mobile-auth";

/** Reached only when the operating system did not hand the https link to the app. */
export function GET(request: Request) {
  const source = new URL(request.url).searchParams;
  const params = new URLSearchParams();
  for (const key of ["code", "state", "iss", "error"]) {
    const value = source.get(key);
    if (value) params.set(key, value);
  }
  const href = `${APP_REDIRECT_URI}?${params}`.replace(/&/g, "&amp;");
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Family</title><body style="font-family:system-ui;text-align:center;padding:4rem 1.5rem"><p><a href="${href}">Return to the Family app</a></p></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    },
  );
}
