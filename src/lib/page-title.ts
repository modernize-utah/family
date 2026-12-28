import { isFamilyWorkspacePath } from "@/lib/family-sections";

export function pageTitle(pathname: string, familyName?: string | null): string {
  if (pathname === "/messages/new") {
    return "New message";
  }
  if (pathname === "/messages" || pathname.startsWith("/messages/")) {
    return "Messages";
  }
  if (pathname === "/assignments" || pathname.startsWith("/assignments/")) {
    return "Assignments";
  }
  if (pathname === "/turns" || pathname.startsWith("/turns/")) {
    return "Turns";
  }
  if (pathname === "/responsibilities" || pathname.startsWith("/responsibilities/")) {
    return "Responsibilities";
  }
  if (pathname === "/profile" || pathname.startsWith("/profile/")) {
    return "Profile";
  }
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    return "Settings";
  }
  if (pathname === "/families") {
    return "Family";
  }
  if (pathname === "/families/new") {
    return "Create immediate family";
  }
  if (pathname === "/onboarding") {
    return "Profile";
  }
  if (pathname.startsWith("/people/")) {
    return "Person";
  }
  if (isFamilyWorkspacePath(pathname)) {
    return familyName ? `${familyName} Family` : "Family";
  }
  return familyName || "Family";
}
