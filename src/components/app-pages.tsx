import type { ComponentType } from "react";
import { Award, ChefHat, ClipboardList, Dices, Heart, LayoutDashboard, NotebookPen, Sparkles, Users, Utensils } from "lucide-react";
import {
  HiOutlineAcademicCap,
  HiOutlineArrowPath,
  HiOutlineCalendarDays,
  HiOutlineChatBubbleLeftRight,
  HiOutlineCheckCircle,
  HiOutlineClipboardDocumentList,
  HiOutlineCog6Tooth,
  HiOutlineHome,
  HiOutlineUser,
} from "react-icons/hi2";
import { APP_PAGE_IDS, type AppPageId } from "@/lib/app-pages";
import { cn } from "@/lib/utils";

export type AppIcon = ComponentType<{ className?: string; "aria-hidden"?: boolean; strokeWidth?: number }>;

type AppPage = {
  id: AppPageId;
  label: string;
  icon: AppIcon;
  sidebar: boolean;
  href: (familyPath: string) => string;
  /** Other route prefixes that belong to this page. */
  aliases?: string[];
};

type Entry = Omit<AppPage, "id" | "href" | "sidebar"> & { href: string | ((familyPath: string) => string); sidebar?: boolean };

const PAGES: Record<AppPageId, Entry> = {
  dashboard: { label: "Dashboard", icon: LayoutDashboard, href: "/dashboard", sidebar: true },
  messages: { label: "Messages", icon: HiOutlineChatBubbleLeftRight, href: "/messages", sidebar: true },
  turns: { label: "Turns", icon: HiOutlineArrowPath, href: "/turns", sidebar: true },
  calendar: { label: "Calendar", icon: HiOutlineCalendarDays, href: "/calendar", sidebar: true },
  school: { label: "School", icon: HiOutlineAcademicCap, href: "/school", sidebar: true },
  lists: { label: "Lists", icon: HiOutlineClipboardDocumentList, href: "/lists", sidebar: true, aliases: ["/tasks"] },
  meals: { label: "Meals", icon: Utensils, href: "/meals", sidebar: true },
  recipes: { label: "Recipes", icon: ChefHat, href: "/recipes", sidebar: true },
  notes: { label: "Notes", icon: NotebookPen, href: "/notes", sidebar: true },
  games: { label: "Games", icon: Dices, href: "/games", sidebar: true },
  responsibilities: { label: "Responsibilities", icon: HiOutlineCheckCircle, href: "/responsibilities", sidebar: true },
  "family-members": { label: "Family members", icon: Users, href: (base) => `${base}/members` },
  "extended-family": { label: "Extended family", icon: HiOutlineHome, href: (base) => `${base}/extensions` },
  profile: { label: "Profile", icon: HiOutlineUser, href: "/profile" },
  "favorite-things": { label: "Favorite Things", icon: Heart, href: "/profile/favorites" },
  interests: { label: "Interested In", icon: Sparkles, href: "/profile/interests" },
  milestones: { label: "Milestones", icon: Award, href: "/profile/milestones" },
  "important-info": { label: "Important Info", icon: ClipboardList, href: "/profile/important-info" },
  settings: { label: "Settings", icon: HiOutlineCog6Tooth, href: "/settings" },
};

export function appPage(id: AppPageId): AppPage {
  const { href, sidebar = false, ...rest } = PAGES[id];
  return { id, ...rest, sidebar, href: typeof href === "string" ? () => href : href };
}

export const APP_PAGES = APP_PAGE_IDS.map(appPage);
export const SIDEBAR_PAGES = APP_PAGES.filter((page) => page.sidebar);

export function isPageActive(page: AppPage, pathname: string) {
  return [page.href(""), ...(page.aliases ?? [])].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function PageIcon({ icon: Icon, className }: { icon: AppIcon; className?: string }) {
  return <Icon className={cn("size-5 shrink-0", className)} strokeWidth={1.5} aria-hidden />;
}
