"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { HiOutlineLogout } from "react-icons/hi";
import { HiOutlineBars3 } from "react-icons/hi2";
import { PanelLeft, Share2, Sparkles } from "lucide-react";
import { appPage, isPageActive, PageIcon, SIDEBAR_PAGES } from "@/components/app-pages";
import { AssignmentReminderBanner } from "@/components/assignment-reminder-banner";
import { BrandLogo } from "@/components/brand-logo";
import { PersonAvatar } from "@/components/person-avatar";
import { ProxyBanner, ProxySwitcher } from "@/components/proxy-switcher";
import { PushPrompt } from "@/components/push-prompt";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OPEN_AGENT_EVENT, useAgentStatus } from "@/hooks/use-agent";
import { useConversations } from "@/hooks/use-chat";
import { useFamilies } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { usePanelCollapsed } from "@/hooks/use-panel-collapsed";
import { useSharedWithMe } from "@/hooks/use-member-info";
import { isFamilyWorkspacePath } from "@/lib/family-sections";
import { pageTitle } from "@/lib/page-title";
import { householdName } from "@/lib/person-name";
import { clearShownNotifications } from "@/lib/push-client";
import { familyPath } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/server/auth/actions";

const AgentPanel = dynamic(() => import("@/components/agent-panel"), { ssr: false });

const ACCOUNT_PAGES = [appPage("profile"), appPage("family-members"), appPage("extended-family"), appPage("settings")];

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
  const displayImage = acting ? me.data?.profile.image : (me.data?.profile.image ?? user.image);
  const [collapsed, setCollapsed] = usePanelCollapsed("Sidebar");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [agentCollapsed, setAgentCollapsed] = usePanelCollapsed("Assistant", true);
  const agentOpen = !agentCollapsed;
  const [agentOpenedOnce, setAgentOpenedOnce] = useState(false);
  const agentLoaded = agentOpenedOnce || agentOpen;
  const agent = useAgentStatus(me.data?.person?.id).data;
  const agentReady = Boolean(agent?.available);
  const hasShared = Boolean(useSharedWithMe().data?.length);
  useEffect(() => {
    const open = () => {
      setAgentOpenedOnce(true);
      setAgentCollapsed(false);
    };
    window.addEventListener(OPEN_AGENT_EVENT, open);
    return () => window.removeEventListener(OPEN_AGENT_EVENT, open);
  }, [setAgentCollapsed]);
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
  const dashboardLayout = pathname === "/dashboard";
  const notesLayout = pathname === "/notes" || pathname.startsWith("/notes/");
  const splitLayout =
    messagesLayout ||
    profileLayout ||
    settingsLayout ||
    familyLayout ||
    calendarLayout ||
    mealsLayout ||
    dashboardLayout ||
    notesLayout;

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
            href={defaultFamily ? "/dashboard" : "/families/new"}
            size={32}
            withWordmark={!compact}
          />
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2" aria-label="App">
          {SIDEBAR_PAGES.map((page) => {
            const active = isPageActive(page, pathname);
            return (
              <Link
                key={page.id}
                href={page.href("")}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
                  compact ? "justify-center" : "",
                  active
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-sidebar-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <PageIcon icon={page.icon} />
                {compact ? (
                  <span className="sr-only">{page.label}</span>
                ) : (
                  <span>{page.label}{page.id === "messages" && unread > 0 ? ` (${unread})` : ""}</span>
                )}
              </Link>
            );
          })}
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
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-header px-4">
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
                  setAgentOpenedOnce(true);
                  setAgentCollapsed((value) => !value);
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
                className="inline-flex size-9 shrink-0 rounded-full"
                aria-label="Account menu"
              >
                <PersonAvatar
                  name={displayName || user.email || "A"}
                  image={displayImage}
                  color={me.data?.profile.profileColor}
                  fallback="A"
                  className="size-9 font-medium text-foreground"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                {acting ? `Switched to ${displayName}` : (user.email ?? user.name ?? "Account")}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {ACCOUNT_PAGES.map((page) => (
                <DropdownMenuItem key={page.id} asChild>
                  <Link href={defaultFamily || !page.id.includes("family") ? page.href(defaultFamily ? familyPath(defaultFamily) : "") : "/families/new"}>
                    <PageIcon icon={page.icon} className="size-4" />
                    {page.label}
                  </Link>
                </DropdownMenuItem>
              ))}
              {hasShared ? (
                <DropdownMenuItem asChild>
                  <Link href="/shared">
                    <PageIcon icon={Share2} className="size-4" />
                    Shared with me
                  </Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  void clearShownNotifications();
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
        <PushPrompt />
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
        <footer className="flex h-12 shrink-0 items-center gap-3 border-t border-border bg-footer px-4 text-sm text-muted-foreground">
          <span className="truncate">{defaultFamily?.name ?? ""}</span>
          <ThemeSwitcher className="ml-auto" />
        </footer>
      </div>
      {agentReady && agent && agentLoaded ? (
        <AgentPanel
          key={agent.personId}
          status={agent}
          open={agentOpen}
          onClose={() => setAgentCollapsed(true)}
          familyId={currentFamily?.id ?? null}
          familyName={currentFamily?.name ?? ""}
          page={pathname}
        />
      ) : null}
    </div>
  );
}
