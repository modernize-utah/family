"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useConversation, useConversationMessages, useMarkConversationRead, useSendMessage } from "@/hooks/use-chat";
import { useMe } from "@/hooks/use-me";
import { initialsFrom, profileColorOrNull, textColorOn } from "@/lib/person-avatar";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/server/chat/types";

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function groupedMessages(messages: ChatMessage[]) {
  const groups: { senderPersonId: string; senderName: string; items: ChatMessage[] }[] = [];
  for (const message of messages) {
    const last = groups[groups.length - 1];
    if (last && last.senderPersonId === message.senderPersonId) {
      last.items.push(message);
    } else {
      groups.push({
        senderPersonId: message.senderPersonId,
        senderName: message.senderName,
        items: [message],
      });
    }
  }
  return groups;
}

export function ConversationThread({
  conversationId,
  showBack = false,
}: {
  conversationId: string;
  showBack?: boolean;
}) {
  const conversation = useConversation(conversationId);
  const messages = useConversationMessages(conversationId);
  const send = useSendMessage(conversationId);
  const markRead = useMarkConversationRead(conversationId);
  const me = useMe();
  const [body, setBody] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupedMessages(messages.data ?? []), [messages.data]);

  useEffect(() => {
    if (conversationId) {
      markRead.mutate();
    }
    // Mark the thread read when it is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.data?.length]);

  async function sendMessage() {
    const text = body.trim();
    if (!text) {
      return;
    }
    await send.mutateAsync(text);
    setBody("");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendMessage();
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  if (conversation.isLoading || messages.isLoading) {
    return <p className="p-6 text-sm text-muted-foreground">Loading conversation…</p>;
  }
  if (conversation.isError || !conversation.data) {
    return <p className="p-6 text-sm text-destructive">Conversation could not be loaded.</p>;
  }

  const heading =
    conversation.data.kind === "family_group"
      ? `# ${conversation.data.title.replace(/ chat$/i, "")}`
      : conversation.data.title;
  const subtitle =
    conversation.data.kind === "family_group"
      ? "Family channel"
      : conversation.data.kind === "group"
        ? `${conversation.data.memberPersonIds.length} members`
        : "Direct message";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-12 items-center justify-between gap-3 border-b border-border px-4">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{heading}</h2>
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {showBack ? (
          <Button asChild variant="ghost" size="sm" className="md:hidden">
            <Link href="/messages">Back</Link>
          </Button>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">This is the start of the conversation. Say hello.</p>
        ) : null}
        <div className="flex flex-col gap-4">
          {groups.map((group) => {
            const mine = group.senderPersonId === me.data?.person.id;
            const name = mine ? "You" : group.senderName;
            const color = profileColorOrNull(conversation.data.memberColors?.[group.senderPersonId]);
            return (
              <article key={group.items[0]?.id} className="flex gap-3">
                <div
                  className={cn(
                    "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md text-xs font-semibold",
                    color ? "rounded-full" : mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                  )}
                  style={color ? { backgroundColor: color, border: `4px solid ${color}`, color: textColorOn(color) } : undefined}
                  aria-hidden
                >
                  {initialsFrom(color && mine ? group.senderName : name) || "?"}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{name}</span>{" "}
                    <span className="text-xs text-muted-foreground">{formatTime(group.items[0]?.createdAt ?? "")}</span>
                  </p>
                  {group.items.map((message) => (
                    <p key={message.id} className="text-sm whitespace-pre-wrap">
                      {message.body}
                    </p>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
        <div ref={bottomRef} />
      </div>
      <form className="border-t border-border p-4" onSubmit={onSubmit}>
        <Textarea
          aria-label="Message"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={onComposerKeyDown}
          placeholder={`Message ${heading}`}
        />
        {send.isError ? <p className="mt-2 text-sm text-destructive">{send.error.message}</p> : null}
        <div className="mt-2 flex justify-end">
          <Button type="submit" disabled={send.isPending || !body.trim()}>
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}
