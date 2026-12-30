"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HiOutlinePencilSquare } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { useConversations } from "@/hooks/use-chat";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/chat/types";

function conversationLabel(conversation: ConversationSummary) {
  if (conversation.kind === "family_group") {
    return `# ${conversation.title.replace(/ chat$/i, "")}`;
  }
  return conversation.title;
}

function ConversationLink({
  conversation,
  active,
}: {
  conversation: ConversationSummary;
  active: boolean;
}) {
  const unread = conversation.unreadCount > 0;
  return (
    <Link
      href={`/messages/${conversation.id}`}
      className={cn(
        "flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm",
        active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "hover:bg-sidebar-accent/60",
        unread && !active ? "font-semibold text-sidebar-foreground" : "text-sidebar-muted-foreground",
      )}
    >
      <span className="min-w-0 truncate">{conversationLabel(conversation)}</span>
      {unread ? (
        <span className="rounded-full bg-primary px-1.5 text-[0.7rem] font-semibold text-primary-foreground">
          {conversation.unreadCount}
        </span>
      ) : null}
    </Link>
  );
}

export function MessagesSidebar() {
  const pathname = usePathname();
  const conversations = useConversations();
  const channels = conversations.data?.conversations.filter((conversation) => conversation.kind === "family_group") ?? [];
  const directs =
    conversations.data?.conversations.filter((conversation) => conversation.kind !== "family_group") ?? [];

  return (
    <aside className="flex h-full w-full flex-col border-r border-sidebar-border bg-sidebar bg-list-panel text-sidebar-foreground md:w-64">
      <div className="flex h-12 items-center justify-between gap-2 border-b border-sidebar-border px-3">
        <p className="text-sm font-semibold">Threads</p>
        <Button asChild variant="ghost" size="icon-sm">
          <Link href="/messages/new" aria-label="New message">
            <HiOutlinePencilSquare aria-hidden />
          </Link>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {conversations.isLoading ? <p className="px-2 text-sm text-muted-foreground">Loading…</p> : null}
        {conversations.isError ? (
          <p className="px-2 text-sm text-destructive">Messages could not be loaded.</p>
        ) : null}
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-1">
            <h2 className="px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Channels</h2>
            {channels.length === 0 && !conversations.isLoading ? (
              <p className="px-2 text-sm text-muted-foreground">No family channel yet.</p>
            ) : null}
            {channels.map((conversation) => (
              <ConversationLink
                key={conversation.id}
                conversation={conversation}
                active={pathname === `/messages/${conversation.id}`}
              />
            ))}
          </section>
          <section className="flex flex-col gap-1">
            <h2 className="px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Direct messages
            </h2>
            {directs.length === 0 && !conversations.isLoading ? (
              <p className="px-2 text-sm text-muted-foreground">No direct messages yet.</p>
            ) : null}
            {directs.map((conversation) => (
              <ConversationLink
                key={conversation.id}
                conversation={conversation}
                active={pathname === `/messages/${conversation.id}`}
              />
            ))}
          </section>
        </div>
      </div>
    </aside>
  );
}
