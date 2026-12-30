"use client";

import { Copy, Link2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Check, Field, Select } from "@/components/member-info/info-field-input";
import { useUnlock } from "@/components/member-info/use-unlock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useCreateInfoShare, useInfoShares, useRevokeInfoShare } from "@/hooks/use-member-info";
import { SHARE_CODE_MIN, SHARE_DEFAULT_DAYS, type SharedInfoGroup } from "@/lib/member-info/types";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function ShareDialog({ groups, onClose }: { groups: SharedInfoGroup[]; onClose: () => void }) {
  const create = useCreateInfoShare();
  const unlock = useUnlock();
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(SHARE_DEFAULT_DAYS);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [includeSecure, setIncludeSecure] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const anySecure = groups.some((g) => g.entries.some((e) => chosen.has(e.lineageId) && (e.secureFields.length || e.imageSecure)));
  const toggle = (ids: string[], on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  async function submit() {
    setError(null);
    const secure = includeSecure && anySecure;
    try {
      const { path } = await create.mutateAsync({ label, lineageIds: [...chosen], expiresInDays: days, includeSecure: secure, accessCode: secure ? code : undefined });
      setLink(new URL(path, window.location.origin).toString());
    } catch (e) {
      const message = (e as Error).message;
      if (/pincode/i.test(message)) unlock.ask(() => void submit());
      else setError(message);
    }
  }

  if (link) {
    return (
      <Modal
        open
        onOpenChange={(open) => !open && onClose()}
        header={<ModalHeader title="Link ready" description="Copy it now. For security, this link is shown only once." />}
        content={
          <ModalContent>
            <Input readOnly aria-label="Share link" value={link} onFocus={(e) => e.target.select()} />
            {includeSecure && anySecure ? <p className="text-sm text-muted-foreground">Send the access code separately from the link.</p> : null}
          </ModalContent>
        }
        footer={
          <ModalFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Done</Button>
            <Button type="button" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
              <Copy aria-hidden /> {copied ? "Copied" : "Copy link"}
            </Button>
          </ModalFooter>
        }
      />
    );
  }

  return (
    <>
      <Modal
        open
        size="large"
        onOpenChange={(open) => !open && onClose()}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void submit();
        }}
        header={<ModalHeader title="New share link" description="Anyone with the link can view what you choose until it expires or you turn it off." />}
        content={
          <ModalContent className="gap-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <Field id="share-label" label="Who is this for?" required>
                <Input id="share-label" required maxLength={80} placeholder="Grandma, this weekend" value={label} onChange={(e) => setLabel(e.target.value)} />
              </Field>
              <Field id="share-days" label="Expires after">
                <Select id="share-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                  {[1, 3, 7, 14, 30, 90].map((d) => <option key={d} value={d}>{d} {d === 1 ? "day" : "days"}</option>)}
                </Select>
              </Field>
            </div>
            {groups.map((g) => {
              const ids = g.entries.map((e) => e.lineageId);
              return (
                <fieldset key={g.personId} className="flex flex-col gap-2 rounded-lg border p-3">
                  <div className="font-medium"><Check checked={ids.every((id) => chosen.has(id))} onChange={(on) => toggle(ids, on)}>{g.name}</Check></div>
                  <div className="flex flex-col gap-2 pl-6">
                    {g.entries.map((e) => (
                      <Check key={e.lineageId} checked={chosen.has(e.lineageId)} onChange={(on) => toggle([e.lineageId], on)}>
                        <span>{e.name} <span className="text-muted-foreground">· {e.definition.label}</span></span>
                      </Check>
                    ))}
                  </div>
                </fieldset>
              );
            })}
            {anySecure ? (
              <div className="flex flex-col gap-3">
                <Check checked={includeSecure} onChange={setIncludeSecure}>Include secure details</Check>
                {includeSecure ? (
                  <Field id="share-code" label="Access code" help={`At least ${SHARE_CODE_MIN} characters. Needed to see secure details.`} className="max-w-xs">
                    <Input id="share-code" required minLength={SHARE_CODE_MIN} maxLength={64} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
                  </Field>
                ) : null}
              </div>
            ) : null}
          </ModalContent>
        }
        footer={
          <ModalFooter message={error ? <p role="alert" className="text-destructive">{error}</p> : null}>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending || !chosen.size}>Create link</Button>
          </ModalFooter>
        }
      />
      {unlock.dialog}
    </>
  );
}

export function SharePanel() {
  const shares = useInfoShares();
  const revoke = useRevokeInfoShare();
  const [open, setOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const data = shares.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Share with a caregiver</CardTitle>
        <CardDescription>Create a temporary, view-only link for a sitter, relative, or emergency contact.</CardDescription>
        <CardAction>
          <Button type="button" disabled={!data?.shareable.length} onClick={() => setOpen(true)}><Link2 aria-hidden /> New link</Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {shares.isError ? <p className="text-sm text-destructive">{shares.error.message}</p> : null}
        {data && !data.shareable.length ? <p className="text-sm text-muted-foreground">Add some important info before creating a link.</p> : null}
        {data?.shareable.length && !data.shares.length ? <p className="text-sm text-muted-foreground">You have not created any links.</p> : null}
        {data?.shares.map((s) => {
          const status = s.revokedAt ? "Turned off" : Date.parse(s.expiresAt) <= now ? "Expired" : null;
          return (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{s.label}</p>
                <p className="text-xs text-muted-foreground">
                  {s.items.length} {s.items.length === 1 ? "entry" : "entries"} · {status ? "" : `Expires ${day(s.expiresAt)} · `}
                  {s.lastViewedAt ? `Last viewed ${new Date(s.lastViewedAt).toLocaleString()}` : "Not viewed yet"}
                  {s.includeSecure ? " · Includes secure details" : ""}
                </p>
              </div>
              {status ? <Badge variant="outline">{status}</Badge> : (
                <Button type="button" size="sm" variant="destructive" disabled={revoke.isPending} onClick={() => revoke.mutate(s.id)}>Turn off</Button>
              )}
            </div>
          );
        })}
        {revoke.isError ? <p className="text-sm text-destructive">{revoke.error.message}</p> : null}
      </CardContent>
      {open && data ? <ShareDialog groups={data.shareable} onClose={() => setOpen(false)} /> : null}
    </Card>
  );
}
