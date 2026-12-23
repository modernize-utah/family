"use client";

import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useConversation, useConversationMessages, useMarkConversationRead, useSendMessage } from "@/hooks/use-chat";
import { useMe } from "@/hooks/use-me";

export function ConversationThread({ conversationId }: { conversationId: string }) {
  const conversation = useConversation(conversationId);
  const messages = useConversationMessages(conversationId);
  const send = useSendMessage(conversationId);
  const markRead = useMarkConversationRead(conversationId);
  const me = useMe();
  const [body, setBody] = useState("");

  useEffect(() => {
    if (conversationId) {
      markRead.mutate();
    }
    // Mark the thread read when it is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text) {
      return;
    }
    await send.mutateAsync(text);
    setBody("");
  }

  if (conversation.isLoading || messages.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading conversation…</p>;
  }
  if (conversation.isError || !conversation.data) {
    return <p className="text-sm text-destructive">Conversation could not be loaded.</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{conversation.data.title}</CardTitle>
        <CardDescription>
          {conversation.data.kind === "family_group" ? "Family group chat" : "Direct message"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex max-h-[28rem] flex-col gap-3 overflow-y-auto">
          {messages.data?.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages yet. Say hello.</p>
          ) : null}
          {messages.data?.map((message) => {
            const mine = message.senderPersonId === me.data?.person.id;
            return (
              <article
                key={message.id}
                className={`rounded-lg border border-border p-3 ${mine ? "bg-muted" : ""}`}
              >
                <p className="text-sm font-medium">{mine ? "You" : message.senderName}</p>
                <p className="text-sm whitespace-pre-wrap">{message.body}</p>
              </article>
            );
          })}
        </div>
        <form className="flex flex-col gap-2" onSubmit={onSubmit}>
          <Textarea
            aria-label="Message"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Write a message"
          />
          {send.isError ? <p className="text-sm text-destructive">{send.error.message}</p> : null}
          <Button type="submit" disabled={send.isPending || !body.trim()}>
            Send
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
