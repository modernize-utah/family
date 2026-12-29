"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { AttachmentList } from "@/components/attachments";
import { DropHint, MessageComposer, useMessageDraft } from "@/components/message-composer";
import { PersonAvatar } from "@/components/person-avatar";
import { Button } from "@/components/ui/button";
import { useConversation, useConversationMessages, useMarkConversationRead, useSendMessage } from "@/hooks/use-chat";
import { useMe } from "@/hooks/use-me";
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

type ThreadProps = {
  conversationId: string;
  showBack?: boolean;
};

/** Keyed so a draft and its attachments never carry over to another conversation. */
export function ConversationThread(props: ThreadProps) {
  return <Thread key={props.conversationId} {...props} />;
}

function Thread({ conversationId, showBack = false }: ThreadProps) {
  const conversation = useConversation(conversationId);
  const messages = useConversationMessages(conversationId);
  const send = useSendMessage(conversationId);
  const markRead = useMarkConversationRead(conversationId);
  const me = useMe();
  const draft = useMessageDraft();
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
    <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col" {...draft.paneProps}>
      <DropHint draft={draft} />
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
            return (
              <article key={group.items[0]?.id} className="flex gap-3">
                <PersonAvatar
                  name={group.senderName}
                  image={conversation.data.memberImages?.[group.senderPersonId]}
                  color={conversation.data.memberColors?.[group.senderPersonId]}
                  className="mt-0.5 size-9"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{name}</span>{" "}
                    <span className="text-xs text-muted-foreground">{formatTime(group.items[0]?.createdAt ?? "")}</span>
                  </p>
                  {group.items.map((message) =>
                    message.attachments?.length ? (
                      <div key={message.id} className="flex flex-col gap-1.5 py-1.5">
                        <AttachmentList files={message.attachments} />
                        {message.body ? <p className="text-sm whitespace-pre-wrap">{message.body}</p> : null}
                      </div>
                    ) : (
                      <p key={message.id} className="text-sm whitespace-pre-wrap">
                        {message.body}
                      </p>
                    ),
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <div ref={bottomRef} />
      </div>
      <MessageComposer
        draft={draft}
        placeholder={`Message ${heading}`}
        error={send.isError ? send.error.message : null}
        onSend={() => void draft.submit((body, attachmentIds) => send.mutateAsync({ body, attachmentIds }))}
      />
    </div>
  );
}
