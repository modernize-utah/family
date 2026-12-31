export const PROFILE_SECTIONS = ["details", "biography", "important-info", "visibility", "custom-fields", "favorites", "interests", "milestones", "palette"] as const;

export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

export function isProfileSection(value: string): value is ProfileSection {
  return (PROFILE_SECTIONS as readonly string[]).includes(value);
}

export const PROFILE_SECTION_TABS: Array<{
  id: ProfileSection;
  label: string;
  href: string;
  icon: "user-round" | "book-open" | "eye" | "list-plus" | "heart" | "sparkles" | "palette" | "clipboard-list" | "award";
}> = [
  { id: "details", label: "Details", href: "/profile/details", icon: "user-round" },
  { id: "biography", label: "Biography", href: "/profile/biography", icon: "book-open" },
  { id: "important-info", label: "Important Info", href: "/profile/important-info", icon: "clipboard-list" },
  { id: "visibility", label: "Field Visibility", href: "/profile/visibility", icon: "eye" },
  { id: "custom-fields", label: "Custom Fields", href: "/profile/custom-fields", icon: "list-plus" },
  { id: "favorites", label: "Favorite Things", href: "/profile/favorites", icon: "heart" },
  { id: "interests", label: "Interested In", href: "/profile/interests", icon: "sparkles" },
  { id: "milestones", label: "Milestones", href: "/profile/milestones", icon: "award" },
  { id: "palette", label: "My Palette", href: "/profile/palette", icon: "palette" },
];
