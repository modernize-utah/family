"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useMemo, useState } from "react";
import { HiOutlineLogout } from "react-icons/hi";
import {
  HiOutlineChatBubbleLeftRight,
  HiOutlineClipboardDocumentList,
  HiOutlineArrowPath,
  HiOutlineCheckCircle,
  HiOutlineChevronDown,
  HiOutlineBars3,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineUser,
  HiOutlineCog6Tooth,
  HiOutlineHome,
} from "react-icons/hi2";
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
import { useConversations } from "@/hooks/use-chat";
import { useFamilies, useSetDefaultFamily } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { isFamilyWorkspacePath } from "@/lib/family-sections";
import { pageTitle } from "@/lib/page-title";
import { familyPath } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/server/auth/actions";

type AppShellUser = {
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

export function AppShell({ user, children }: { user: AppShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const families = useFamilies();
  const conversations = useConversations();
  const me = useMe();
  const setDefault = useSetDefaultFamily();
  const acting = me.data?.proxy?.active ? me.data.proxy.actingPerson : null;
  const displayName = acting?.displayName || acting?.givenName || user.name;
  const displayImage = acting ? null : user.image;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const defaultFamily = families.data?.find((family) => family.default) ?? families.data?.[0] ?? null;
  const unread = conversations.data?.unreadCount ?? 0;
  const currentFamily =
    families.data?.find((family) => pathname === familyPath(family) || pathname.startsWith(`${familyPath(family)}/`)) ??
    defaultFamily;
  const title = pageTitle(pathname, currentFamily?.name);
  const messagesLayout = pathname === "/messages" || pathname.startsWith("/messages/");
  const profileLayout = pathname === "/profile" || pathname.startsWith("/profile/");
  const familyLayout = isFamilyWorkspacePath(pathname);
  const splitLayout = messagesLayout || profileLayout || familyLayout;
  const showPicker = (families.data?.length ?? 0) > 1;
  const initials = useMemo(() => {
    const source = displayName || user.email || "A";
    return source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");
  }, [displayName, user.email]);

  async function chooseFamily(familyId: string) {
    const result = await setDefault.mutateAsync(familyId);
    setMobileOpen(false);
    if (pathname === "/assignments" || pathname.startsWith("/assignments/")) {
      router.push("/assignments");
      return;
    }
    if (pathname === "/turns" || pathname.startsWith("/turns/")) {
      router.push("/turns");
      return;
    }
    if (pathname === "/responsibilities" || pathname.startsWith("/responsibilities/")) {
      router.push("/responsibilities");
      return;
    }
    router.push(familyPath(result.family));
  }

  function sidebar(compact: boolean) {
    return (
      <aside
        className={cn(
          "flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
          compact ? "w-16" : "w-64",
        )}
      >
        <div className={cn("flex items-center gap-2 px-3 py-3", compact ? "justify-center" : "justify-between")}>
          {showPicker ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md p-1 hover:bg-sidebar-accent"
                  aria-label="Choose family"
                >
                  <BrandLogo href="" size={32} withWordmark={false} />
                  {compact ? null : <HiOutlineChevronDown className="size-4" aria-hidden />}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Families</DropdownMenuLabel>
                {families.data?.map((family) => (
                  <DropdownMenuItem key={family.id} onSelect={() => void chooseFamily(family.id)}>
                    <span className="flex-1 truncate">{family.name}</span>
                    {family.default ? <span className="text-xs text-muted-foreground">Default</span> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <BrandLogo href={defaultFamily ? familyPath(defaultFamily) : "/families/new"} size={32} withWordmark={false} />
          )}
          {compact ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="hidden md:inline-flex"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
            >
              <HiOutlineChevronLeft aria-hidden />
            </Button>
          )}
        </div>
        {compact ? (
          <div className="hidden justify-center px-2 pb-2 md:flex">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
            >
              <HiOutlineChevronRight aria-hidden />
            </Button>
          </div>
        ) : null}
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
            href="/assignments"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
              compact ? "justify-center" : "",
              pathname.startsWith("/assignments")
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <HiOutlineClipboardDocumentList className="size-5 shrink-0" aria-hidden />
            {compact ? <span className="sr-only">Assignments</span> : <span>Assignments</span>}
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
          <div className="relative z-50 h-full w-64">{sidebar(false)}</div>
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
                <Link href="/families">
                  <HiOutlineHome aria-hidden />
                  Families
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
    </div>
  );
}
