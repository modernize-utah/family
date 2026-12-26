export function pageTitle(pathname: string, familyName?: string | null): string {
  if (pathname === "/messages/new") {
    return "New message";
  }
  if (pathname === "/messages" || pathname.startsWith("/messages/")) {
    return "Messages";
  }
  if (pathname === "/profile" || pathname.startsWith("/profile/")) {
    return "Profile";
  }
  if (pathname === "/settings") {
    return "Settings";
  }
  if (pathname === "/families") {
    return "Families";
  }
  if (pathname === "/families/new") {
    return "Create family";
  }
  if (pathname === "/onboarding") {
    return "Profile";
  }
  if (pathname.startsWith("/people/")) {
    return "Person";
  }
  if (pathname.endsWith("/members") || /\/families\/[^/]+\/members$/.test(pathname)) {
    return "Members";
  }
  if (pathname.endsWith("/chat")) {
    return "Chat";
  }
  if (pathname.endsWith("/tree")) {
    return "Tree";
  }
  if (pathname.endsWith("/identity")) {
    return "Your identity";
  }
  if (/^\/families\/[^/]+\/[^/]+$/.test(pathname)) {
    return "Member";
  }
  if (pathname.startsWith("/families/")) {
    return familyName || "Family";
  }
  return familyName || "Family";
}
