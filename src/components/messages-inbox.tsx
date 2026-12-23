"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useConversations } from "@/hooks/use-chat";

export function MessagesInbox() {
  const conversations = useConversations();

  if (conversations.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading messages…</p>;
  }
  if (conversations.isError) {
    return <p className="text-sm text-destructive">Messages could not be loaded.</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Messages</CardTitle>
        <CardDescription>Family group chats and direct messages with people you share a family with.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {conversations.data?.conversations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No conversations yet. Open a family chat or message a member.</p>
        ) : null}
        {conversations.data?.conversations.map((conversation) => (
          <Link
            key={conversation.id}
            href={`/messages/${conversation.id}`}
            className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 hover:bg-muted"
          >
            <div>
              <p className="font-medium">{conversation.title}</p>
              <p className="text-sm text-muted-foreground">
                {conversation.lastMessage?.body ?? "No messages yet"}
              </p>
            </div>
            {conversation.unreadCount > 0 ? <Badge>{conversation.unreadCount}</Badge> : null}
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
