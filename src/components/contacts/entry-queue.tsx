"use client";

import { useState, type FormEvent } from "react";
import { ErrorText, errorText, Field } from "@/components/contacts/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { transferDelete, transferPost, useEntryQueue } from "@/hooks/use-contact-transfer";
import { contactName } from "@/lib/contacts/normalize";
import type { DraftView, EntryLink } from "@/lib/contacts/types";

const day = (iso: string) => new Date(iso).toLocaleDateString();

export function EntryQueue({ familyId, onDraft }: { familyId: string; onDraft: (d: DraftView) => void }) {
  const queue = useEntryQueue(familyId);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState("14");
  const [cap, setCap] = useState("50");
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await task();
      await queue.refetch();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const made = await transferPost<{ url: string }>(familyId, "entry/links", { label, days: Number(days), maxSubmissions: Number(cap) });
      // Keep the link on the address the editor is using.
      setUrl(new URL(new URL(made.url).pathname, window.location.origin).toString());
      setCopied(false);
      setLabel("");
    });
  }

  const review = (ids?: string[]) => run(async () => onDraft((await transferPost<{ draft: DraftView }>(familyId, "entry/review", { ids })).draft));
  const state = (l: EntryLink) => (l.revokedAt ? "Revoked" : Date.parse(l.expiresAt) <= now ? "Expired" : l.submissionCount >= l.maxSubmissions ? "Full" : "Open");
  const submissions = queue.data?.submissions ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ask relatives to fill in their details</CardTitle>
        <CardDescription>Share a link to a form. Visitors see only your family&apos;s name, and you approve each response.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {submissions.length ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Waiting for approval ({submissions.length})</h3>
              <Button type="button" size="sm" disabled={busy} onClick={() => void review()}>
                Review all
              </Button>
            </div>
            <ul className="flex flex-col gap-2">
              {submissions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm">
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{contactName(s.contact)}</span>
                    <span className="text-muted-foreground"> · {[s.contact.email || s.contact.phone, s.linkLabel].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void review([s.id])}>
                      Review
                    </Button>
                    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => transferDelete(familyId, `entry/submissions/${s.id}`))}>
                      Reject
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <form className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={create}>
          <Field label="Link name" placeholder="Family reunion" maxLength={80} value={label} onValue={setLabel} />
          <Field label="Days open" type="number" min={1} max={90} required value={days} onValue={setDays} />
          <Field label="Max responses" type="number" min={1} max={200} required value={cap} onValue={setCap} />
          <Button type="submit" variant="outline" disabled={busy}>
            Create link
          </Button>
        </form>
        {url ? (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <Field label="Share this link" readOnly value={url} onValue={() => undefined} onFocus={(e) => e.target.select()} />
            <p className="text-sm text-muted-foreground">Copy it now. For security it won&apos;t be shown again.</p>
            <Button
              type="button"
              size="sm"
              className="w-fit"
              onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setError("Select the link and copy it yourself."))}
            >
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        ) : null}
        <ErrorText>{error || (queue.isError ? queue.error.message : "")}</ErrorText>
        {queue.data?.links.length ? (
          <ul className="flex flex-col gap-2">
            {queue.data.links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{l.label}</span>
                  <Badge variant="outline">{state(l)}</Badge>
                  <span className="text-muted-foreground">
                    {l.submissionCount} of {l.maxSubmissions} responses · until {day(l.expiresAt)}
                  </span>
                </span>
                {state(l) === "Open" ? (
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => transferDelete(familyId, `entry/links/${l.id}`))}>
                    Revoke
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
