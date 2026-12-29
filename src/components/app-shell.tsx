"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useMemo, useState } from "react";
import { HiOutlineLogout } from "react-icons/hi";
import {
  HiOutlineChatBubbleLeftRight,
  HiOutlineArrowPath,
  HiOutlineCheckCircle,
  HiOutlineCalendarDays,
  HiOutlineAcademicCap,
  HiOutlineClipboardDocumentList,
  HiOutlineBars3,
  HiOutlineUser,
  HiOutlineCog6Tooth,
  HiOutlineHome,
} from "react-icons/hi2";
import { ChefHat, PanelLeft, Sparkles, Utensils } from "lucide-react";
import { AssignmentReminderBanner } from "@/components/assignment-reminder-banner";
import { BrandLogo } from "@/components/brand-logo";
import { ProxyBanner, ProxySwitcher } from "@/components/proxy-switcher";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAgentStatus } from "@/hooks/use-agent";
import { useConversations } from "@/hooks/use-chat";
import { useFamilies } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { isFamilyWorkspacePath } from "@/lib/family-sections";
import { pageTitle } from "@/lib/page-title";
import { householdName } from "@/lib/person-name";
import { familyPath } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/server/auth/actions";

const AgentPanel = dynamic(() => import("@/components/agent-panel"), { ssr: false });

type AppShellUser = {
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

export function AppShell({ user, children }: { user: AppShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const families = useFamilies();
  const conversations = useConversations();
  const me = useMe();
  const acting = me.data?.proxy?.active ? me.data.proxy.actingPerson : null;
  const displayName = householdName(acting ?? me.data?.person, "") || householdName({ displayName: user.name }, "");
  const displayImage = acting ? null : (me.data?.profile.image ?? user.image);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentLoaded, setAgentLoaded] = useState(false);
  const agent = useAgentStatus(me.data?.person?.id).data;
  const agentReady = Boolean(agent?.available);
  const defaultFamily = families.data?.find((family) => family.default) ?? families.data?.[0] ?? null;
  const unread = conversations.data?.unreadCount ?? 0;
  const currentFamily =
    families.data?.find((family) => pathname === familyPath(family) || pathname.startsWith(`${familyPath(family)}/`)) ??
    defaultFamily;
  const title = pageTitle(pathname, currentFamily?.name);
  const messagesLayout = pathname === "/messages" || pathname.startsWith("/messages/");
  const profileLayout = pathname === "/profile" || pathname.startsWith("/profile/");
  const settingsLayout = pathname === "/settings" || pathname.startsWith("/settings/");
  const familyLayout = isFamilyWorkspacePath(pathname);
  const calendarLayout = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const mealsLayout = pathname === "/meals";
  const splitLayout =
    messagesLayout || profileLayout || settingsLayout || familyLayout || calendarLayout || mealsLayout;
  const initials = useMemo(() => {
    const source = displayName || user.email || "A";
    return source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");
  }, [displayName, user.email]);

  function sidebar(compact: boolean) {
    return (
      <aside
        className={cn(
          "flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
          compact ? "w-16" : "w-52",
        )}
      >
        <div className={cn("flex items-center gap-2 px-3 py-3", compact ? "justify-center" : "")}>
          <BrandLogo
            href={defaultFamily ? familyPath(defaultFamily) : "/families/new"}
            size={32}
            withWordmark={!compact}
          />
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-2" aria-label="App">
          <Link
            href="/messages"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/messages")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineChatBubbleLeftRight className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">Messages</span> : <span>Messages{unread > 0 ? ` (${unread})` : ""}</span>}
          </Link>
          <Link
            href="/turns"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/turns")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineArrowPath className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">Turns</span> : <span>Turns</span>}
          </Link>
          <Link
            href="/calendar"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/calendar")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineCalendarDays className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">Calendar</span> : <span>Calendar</span>}
          </Link>
          <Link
            href="/school"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/school")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineAcademicCap className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">School</span> : <span>School</span>}
          </Link>
          <Link
            href="/lists"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/lists") || pathname.startsWith("/tasks")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineClipboardDocumentList className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">Lists</span> : <span>Lists</span>}
          </Link>
          <Link
            href="/meals"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/meals")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Utensils className="size-5 shrink-0" strokeWidth={1.5} aria-hidden />
            {compact ? <span className="sr-only">Meals</span> : <span>Meals</span>}
          </Link>
          <Link
            href="/recipes"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/recipes")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <ChefHat className="size-5 shrink-0" strokeWidth={1.5} aria-hidden />
            {compact ? <span className="sr-only">Recipes</span> : <span>Recipes</span>}
          </Link>
          <Link
            href="/responsibilities"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/responsibilities")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineCheckCircle className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">Responsibilities</span> : <span>Responsibilities</span>}
          </Link>
        </nav>
        <div className={cn("mt-auto hidden px-2 py-3 md:flex", compact ? "justify-center" : "justify-end")}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          >
            <PanelLeft aria-hidden />
          </Button>
        </div>
      </aside>
    );
  }

  return (
    <div className="fixed inset-0 flex bg-background">
      <div className="hidden md:flex">{sidebar(collapsed)}</div>
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close sidebar"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 h-full w-52">{sidebar(false)}</div>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open sidebar"
            >
              <HiOutlineBars3 aria-hidden />
            </Button>
            <h1 className="truncate text-lg font-semibold">{title}</h1>
          </div>
          <div className="flex items-center gap-2">
            {agentReady ? (
              <Button
                type="button"
                variant={agentOpen ? "secondary" : "ghost"}
                size="icon"
                aria-label={agentOpen ? "Hide assistant" : "Open assistant"}
                aria-expanded={agentOpen}
                aria-controls="agent-panel"
                onClick={() => {
                  setAgentLoaded(true);
                  setAgentOpen((value) => !value);
                }}
              >
                <Sparkles aria-hidden />
              </Button>
            ) : null}
            <ProxySwitcher />
            <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex size-9 items-center justify-center overflow-hidden rounded-full border border-border bg-muted text-sm font-medium"
                aria-label="Account menu"
              >
                {displayImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={displayImage} alt="" className="size-full object-cover" />
                ) : (
                  initials || "A"
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                {acting ? `Switched to ${displayName}` : (user.email ?? user.name ?? "Account")}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/profile">
                  <HiOutlineUser aria-hidden />
                  Profile
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={defaultFamily ? `${familyPath(defaultFamily)}/extensions` : "/families/new"}>
                  <HiOutlineHome aria-hidden />
                  Extended family
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <HiOutlineCog6Tooth aria-hidden />
                  Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  startTransition(() => {
                    void signOutAction();
                  });
                }}
              >
                <HiOutlineLogout aria-hidden />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <ProxyBanner />
        <AssignmentReminderBanner />
        <main
          id="main"
          className={
            splitLayout
              ? "min-h-0 flex-1 overflow-hidden"
              : "min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-6"
          }
        >
          {splitLayout ? children : <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">{children}</div>}
        </main>
        {splitLayout ? null : (
          <footer className="flex h-12 shrink-0 items-center border-t border-border px-4 text-sm text-muted-foreground">
            {defaultFamily?.name ?? ""}
          </footer>
        )}
      </div>
      {agentReady && agent && agentLoaded ? (
        <AgentPanel
          key={agent.personId}
          status={agent}
          open={agentOpen}
          onClose={() => setAgentOpen(false)}
          familyId={currentFamily?.id ?? null}
          familyName={currentFamily?.name ?? ""}
          page={pathname}
        />
      ) : null}
    </div>
  );
}
