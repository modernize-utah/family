"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useConversations } from "@/hooks/use-chat";

const links = [
  { href: "/families", label: "Families" },
  { href: "/messages", label: "Messages" },
  { href: "/profile", label: "Profile" },
  { href: "/workspace", label: "Workspace" },
];

export function AppNav() {
  const pathname = usePathname();
  const conversations = useConversations();
  const unread = conversations.data?.unreadCount ?? 0;
  return (
    <nav className="flex flex-wrap gap-2" aria-label="App">
      {links.map((link) => {
        const active = link.href === "/workspace" ? pathname === "/workspace" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "rounded-md px-2 py-1 text-sm",
              active ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {link.label}
            {link.href === "/messages" && unread > 0 ? ` (${unread})` : ""}
          </Link>
        );
      })}
    </nav>
  );
}
