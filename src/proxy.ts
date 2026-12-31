import { NextResponse, type NextRequest } from "next/server";

const protectedPrefixes = [
  "/dashboard",
  "/families",
  "/messages",
  "/assignments",
  "/turns",
  "/calendar",
  "/school",
  "/lists",
  "/tasks",
  "/responsibilities",
  "/meals",
  "/recipes",
  "/notes",
  "/people",
  "/shared",
  "/profile",
  "/onboarding",
  "/workspace",
  "/settings",
  "/home",
  "/oauth",
];

function isProtectedPath(pathname: string) {
  return protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function proxy(request: NextRequest) {
  if (!process.env.AUTH_SECRET) {
    return NextResponse.next();
  }
  const hasSession =
    request.cookies.has("authjs.session-token") || request.cookies.has("__Secure-authjs.session-token");
  if (isProtectedPath(request.nextUrl.pathname) && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.searchParams.set("callbackUrl", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(url);
  }
  if (request.nextUrl.pathname === "/" && hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|mcp|trpc)(.*)",
  ],
};
