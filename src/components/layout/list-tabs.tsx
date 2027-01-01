"use client";

import {
  AwardIcon,
  BellIcon,
  BookOpenIcon,
  ClipboardListIcon,
  EyeIcon,
  GitBranchIcon,
  HashIcon,
  HeartIcon,
  KeyRoundIcon,
  ListPlusIcon,
  LockIcon,
  PaletteIcon,
  PanelLeftIcon,
  PhoneIcon,
  PlugIcon,
  SettingsIcon,
  SparklesIcon,
  UserRoundIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { usePanelCollapsed } from "@/hooks/use-panel-collapsed";
import { cn } from "@/lib/utils";

const listTabIcons = {
  award: AwardIcon,
  bell: BellIcon,
  "book-open": BookOpenIcon,
  "clipboard-list": ClipboardListIcon,
  eye: EyeIcon,
  "git-branch": GitBranchIcon,
  hash: HashIcon,
  heart: HeartIcon,
  "key-round": KeyRoundIcon,
  "list-plus": ListPlusIcon,
  lock: LockIcon,
  palette: PaletteIcon,
  phone: PhoneIcon,
  plug: PlugIcon,
  sparkles: SparklesIcon,
  settings: SettingsIcon,
  "user-round": UserRoundIcon,
  users: UsersIcon,
} as const satisfies Record<string, LucideIcon>;

export type ListTabIcon = keyof typeof listTabIcons;

export type ListTabItem = {
  id: string;
  label: string;
  href: string;
  icon: ListTabIcon;
};

export function ListTabs({
  label,
  tabs,
  activeId,
  canvas = false,
  children,
}: {
  label: string;
  tabs: ListTabItem[];
  activeId: string;
  canvas?: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = usePanelCollapsed(label);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <nav
          aria-label={label}
          className={cn(
            "flex shrink-0 gap-1 border-b border-sidebar-border bg-sidebar bg-list-panel p-2 text-sidebar-foreground sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:border-r sm:border-b-0",
            collapsed ? "items-center overflow-x-auto sm:w-12 md:p-2" : "overflow-x-auto sm:w-52 md:w-60 md:p-3",
          )}
        >
          <div className={cn("flex gap-1", collapsed ? "sm:w-full sm:flex-col sm:items-center" : "min-w-0 flex-1 sm:w-full sm:flex-col")}>
            {tabs.map((tab) => {
              const Icon = listTabIcons[tab.icon];
              const current = tab.id === activeId;
              return (
                <Button
                  key={tab.id}
                  variant={current ? "secondary" : "ghost"}
                  className={cn("h-11 shrink-0 justify-start sm:h-9", collapsed ? "sm:w-9 sm:justify-center sm:px-0" : "sm:w-full")}
                  asChild
                >
                  <Link href={tab.href} aria-current={current ? "page" : undefined} aria-label={tab.label}>
                    <Icon aria-hidden />
                    {collapsed ? null : <span className="sm:truncate">{tab.label}</span>}
                  </Link>
                </Button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn("shrink-0", collapsed ? "sm:mt-auto" : "ml-auto sm:mt-auto sm:ml-0 sm:self-end")}
            aria-label={collapsed ? `Expand ${label} tabs` : `Collapse ${label} tabs`}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            <PanelLeftIcon aria-hidden />
          </Button>
        </nav>
        <div
          key={activeId}
          className={cn("min-h-0 flex-1", canvas ? "overflow-hidden" : "overflow-y-auto overscroll-y-contain")}
        >
          {canvas ? (
            <div className="flex h-full min-h-0 w-full flex-col">{children}</div>
          ) : (
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">{children}</div>
          )}
        </div>
      </div>
    </div>
  );
}
