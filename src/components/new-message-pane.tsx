"use client";

import { FormEvent, KeyboardEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HiOutlineXMark } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useOpenThread } from "@/hooks/use-chat";
import { useDefaultFamily, useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import { personFullName } from "@/lib/slug";
import type { ChatMessage } from "@/server/chat/types";
import type { FamilyMember } from "@/server/family/types";

function memberName(member: FamilyMember) {
  return member.person.displayName || personFullName(member.person) || "Family member";
}

export function NewMessagePane() {
  const router = useRouter();
  const me = useMe();
  const family = useDefaultFamily();
  const members = useFamilyMembers(family.data?.id ?? "");
  const openThread = useOpenThread();
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const people = useMemo(() => {
    const selfId = me.data?.person.id;
    return (members.data ?? [])
      .filter((member) => Boolean(member.person.userId) && member.personId !== selfId)
      .sort((a, b) => memberName(a).localeCompare(memberName(b)));
  }, [me.data?.person.id, members.data]);

  const selected = people.filter((member) => selectedIds.includes(member.personId));
  const matches = people.filter((member) => {
    if (selectedIds.includes(member.personId)) {
      return false;
    }
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return true;
    }
    return `${memberName(member)} ${member.person.email ?? ""}`.toLowerCase().includes(needle);
  });

  function addPerson(personId: string) {
    setSelectedIds((current) => (current.includes(personId) ? current : [...current, personId]));
    setQuery("");
  }

  function removePerson(personId: string) {
    setSelectedIds((current) => current.filter((id) => id !== personId));
  }

  async function sendMessage() {
    const text = body.trim();
    if (selectedIds.length === 0 || !text || sending) {
      return;
    }
    setSending(true);
    setError(null);
    try {
      const conversation = await openThread.mutateAsync(selectedIds);
      await api<{ message: ChatMessage }>(`/api/v1/conversations/${conversation.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: text }),
      });
      router.push(`/messages/${conversation.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Message could not be sent.");
    } finally {
      setSending(false);
    }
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

  if (me.isLoading || family.isLoading || (family.data && members.isLoading)) {
    return <p className="p-6 text-sm text-muted-foreground">Loading people…</p>;
  }
  if (me.isError || family.isError || members.isError) {
    return <p className="p-6 text-sm text-destructive">People could not be loaded.</p>;
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex h-12 items-center justify-between gap-3 border-b border-border px-4">
        <div>
          <h2 className="text-sm font-semibold">New message</h2>
          <p className="text-xs text-muted-foreground">Choose any members of this family.</p>
        </div>
        <Button asChild variant="ghost" size="sm" className="md:hidden">
          <Link href="/messages">Back</Link>
        </Button>
      </header>
      <div className="border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">To:</span>
          {selected.map((member) => (
            <span
              key={member.personId}
              className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-sm"
            >
              {memberName(member)}
              <button
                type="button"
                className="rounded-sm text-muted-foreground hover:text-foreground"
                aria-label={`Remove ${memberName(member)}`}
                onClick={() => removePerson(member.personId)}
              >
                <HiOutlineXMark className="size-4" aria-hidden />
              </button>
            </span>
          ))}
          <Input
            aria-label="Add people"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={selected.length === 0 ? "Type a name" : "Add another person"}
            className="h-8 min-w-40 flex-1 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
          />
        </div>
        {matches.length > 0 || selected.length === 0 || query.trim() ? (
          <ul className="mt-2 max-h-48 overflow-y-auto rounded-md border border-border">
            {matches.length === 0 ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">
                {people.length === 0 ? "No one else in this family has an account yet." : "No matching people."}
              </li>
            ) : (
              matches.map((member) => (
                <li key={member.personId}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => addPerson(member.personId)}
                  >
                    <span>{memberName(member)}</span>
                    <span className="text-muted-foreground">{member.person.email || member.kinship}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-end px-4 py-4">
        {selected.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add one or more people to start the thread.</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            This will open a conversation with {selected.map(memberName).join(", ")}.
          </p>
        )}
      </div>
      <form className="border-t border-border p-4" onSubmit={onSubmit}>
        <Textarea
          aria-label="Message"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={onComposerKeyDown}
          placeholder={selected.length === 0 ? "Add people first" : "Write a message"}
          disabled={selected.length === 0 || sending}
        />
        {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
        <div className="mt-2 flex justify-end">
          <Button type="submit" disabled={selected.length === 0 || !body.trim() || sending}>
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}
