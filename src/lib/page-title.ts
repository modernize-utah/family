import { isFamilyWorkspacePath } from "@/lib/family-sections";

export function pageTitle(pathname: string, familyName?: string | null): string {
  if (pathname === "/dashboard") {
    return "Dashboard";
  }
  if (pathname === "/messages/new") {
    return "New message";
  }
  if (pathname === "/messages" || pathname.startsWith("/messages/")) {
    return "Messages";
  }
  if (pathname === "/turns" || pathname.startsWith("/turns/")) {
    return "Turns";
  }
  if (pathname === "/calendar" || pathname.startsWith("/calendar/")) {
    return "Calendar";
  }
  if (pathname === "/school" || pathname.startsWith("/school/")) {
    return "School";
  }
  if (
    pathname === "/lists" ||
    pathname.startsWith("/lists/") ||
    pathname === "/tasks" ||
    pathname.startsWith("/tasks/")
  ) {
    return "Lists";
  }
  if (pathname === "/responsibilities" || pathname.startsWith("/responsibilities/")) {
    return "Responsibilities";
  }
  if (pathname === "/meals" || pathname.startsWith("/meals/")) {
    return "Meals";
  }
  if (pathname === "/recipes" || pathname.startsWith("/recipes/")) {
    return "Recipes";
  }
  if (pathname === "/notes" || pathname.startsWith("/notes/")) {
    return "Notes";
  }
  if (pathname === "/games" || pathname.startsWith("/games/")) {
    return "Games";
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
  if (pathname === "/shared") {
    return "Shared with me";
  }
  if (pathname.startsWith("/people/")) {
    return "Person";
  }
  if (isFamilyWorkspacePath(pathname)) {
    return familyName ? `${familyName} Family` : "Family";
  }
  return familyName || "Family";
}
