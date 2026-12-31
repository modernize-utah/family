/** Pages a member can link to. Labels and icons live in src/components/app-pages.tsx. */
export const APP_PAGE_IDS = [
  "dashboard",
  "messages",
  "turns",
  "calendar",
  "school",
  "lists",
  "meals",
  "recipes",
  "notes",
  "games",
  "responsibilities",
  "family-members",
  "extended-family",
  "profile",
  "favorite-things",
  "interests",
  "milestones",
  "important-info",
  "settings",
] as const;

export type AppPageId = (typeof APP_PAGE_IDS)[number];
