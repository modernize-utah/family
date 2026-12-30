"use client";

import { Eye, EyeOff, Lock, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { entrySummary, groupByCategory, InfoDetails, InfoTypeIcon } from "@/components/member-info/info-display";
import { InfoEditor, VISIBILITY_HELP } from "@/components/member-info/info-editor";
import { SharePanel } from "@/components/member-info/share-panel";
import { SharedLink } from "@/components/member-info/shared-link";
import { useUnlock } from "@/components/member-info/use-unlock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal, ModalContent, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { useFamilies } from "@/hooks/use-families";
import { useDeleteInfo, useInfoHistory, useInfoList, useInfoTypes } from "@/hooks/use-member-info";
import type { InfoEntry, RevealedInfo } from "@/lib/member-info/types";
import { formatInfoValue } from "@/lib/member-info/values";
import { familyPath } from "@/lib/slug";

const hasSecrets = (e: InfoEntry) => e.secureFields.length > 0 || e.imageSecure;

function matches(entry: InfoEntry, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [
    entry.name, entry.description, entry.definition.label, entry.contact.name, entry.contact.phone, entry.contact.email,
    ...entry.definition.fields.map((f) => formatInfoValue(f, entry.values[f.key], entry.references)),
  ].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
}

export function InfoCards({ entries, onOpen }: { entries: InfoEntry[]; onOpen: (entry: InfoEntry) => void }) {
  return (
    <div className="flex flex-col gap-5">
      {groupByCategory(entries, (e) => e.definition).map((group) => (
        <section key={group.category} className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.label}</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {group.items.map((entry) => (
              <li key={entry.id}>
                <button type="button" onClick={() => onOpen(entry)} className="flex h-full w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-muted">
                  {entry.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={entry.imageUrl} alt="" className="size-10 shrink-0 rounded-md object-cover" />
                  ) : (
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <InfoTypeIcon icon={entry.definition.icon} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{entry.name}</span>
                      {hasSecrets(entry) ? <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="Has secure details" /> : null}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{entrySummary(entry) || entry.definition.label}</span>
                  </span>
                  {entry.latestVersion > entry.schemaVersion ? <Badge variant="secondary">Update</Badge> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function InfoViewer({ entry, notice, loading, onClose, onEdit }: {
  entry: InfoEntry; notice?: string | null; loading?: boolean; onClose: () => void; onEdit?: (revealed: RevealedInfo | null, version?: number) => void;
}) {
  const unlock = useUnlock();
  const remove = useDeleteInfo();
  const [revealed, setRevealed] = useState<RevealedInfo | null>(null);
  const [error, setError] = useState<string | null>(notice ?? null);
  const [confirming, setConfirming] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const history = useInfoHistory(entry.id, showHistory);
  const editable = entry.canEdit && onEdit;

  return (
    <>
      <Modal
        open
        size="large"
        onOpenChange={(open) => !open && !remove.isPending && onClose()}
        header={<ModalHeader title={entry.name} description={entry.definition.label} />}
        content={
          <ModalContent className="gap-4">
            {editable && entry.latestVersion > entry.schemaVersion ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
                <span>A newer version of this form is available.</span>
                <Button type="button" size="sm" disabled={loading} onClick={() => onEdit(revealed, entry.latestVersion)}>Update to version {entry.latestVersion}</Button>
              </div>
            ) : null}
            {hasSecrets(entry) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => (revealed ? setRevealed(null) : void unlock.reveal(entry.id, setRevealed, setError))}
              >
                {revealed ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                {revealed ? "Hide secure details" : "Show secure details"}
              </Button>
            ) : null}
            <InfoDetails entry={entry} revealed={revealed} />
            <div className="flex flex-col gap-2 border-t pt-3 text-xs text-muted-foreground">
              {editable ? <p>{VISIBILITY_HELP[entry.visibility]}</p> : null}
              {entry.managedByFamily && !entry.memberCanEdit ? <p>Only a family manager can change this entry.</p> : null}
              {editable && entry.schemaVersion > 1 ? (
                <button type="button" className="w-fit underline" onClick={() => setShowHistory((s) => !s)}>
                  {showHistory ? "Hide history" : "Show history"}
                </button>
              ) : null}
            </div>
            {showHistory && history.data ? (
              history.data.length ? (
                history.data.map((old) => <HistoryItem key={old.id} entry={old} />)
              ) : (
                <p className="text-sm text-muted-foreground">No earlier versions.</p>
              )
            ) : null}
          </ModalContent>
        }
        footer={
          editable || error ? (
            <ModalFooter
              message={error || confirming ? (
                <>
                  {error ? <p role="alert" className="text-destructive">{error}</p> : null}
                  {confirming ? <p>Delete “{entry.name}” and its history? This cannot be undone.</p> : null}
                </>
              ) : null}
            >
              {editable && confirming ? (
                <>
                  <Button type="button" variant="secondary" disabled={remove.isPending} onClick={() => setConfirming(false)}>Cancel</Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(entry.id, { onSuccess: onClose, onError: (e) => setError(e.message) })}
                  >
                    Delete forever
                  </Button>
                </>
              ) : editable ? (
                <>
                  <Button type="button" variant="secondary" onClick={() => setConfirming(true)}>Delete</Button>
                  <Button type="button" disabled={loading} onClick={() => onEdit(revealed)}>Edit</Button>
                </>
              ) : null}
            </ModalFooter>
          ) : null
        }
      />
      {unlock.dialog}
    </>
  );
}

function HistoryItem({ entry }: { entry: InfoEntry }) {
  const unlock = useUnlock();
  const [revealed, setRevealed] = useState<RevealedInfo | null>(null);
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm">
        Version {entry.schemaVersion} · replaced {entry.deprecatedAt ? new Date(entry.deprecatedAt).toLocaleDateString() : ""}
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-sm font-medium">{entry.name}</p>
        {hasSecrets(entry) && !revealed ? (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => void unlock.reveal(entry.id, setRevealed, () => undefined)}>
            Show secure details
          </Button>
        ) : null}
        <InfoDetails entry={entry} revealed={revealed} />
      </div>
      {unlock.dialog}
    </details>
  );
}

type View =
  | { mode: "closed" }
  | { mode: "add" }
  | { mode: "view"; id: string; notice?: string | null }
  | { mode: "edit"; id: string; revealed: RevealedInfo | null; version?: number };

export function InfoPanel({ personId }: { personId?: string }) {
  const list = useInfoList(personId);
  const types = useInfoTypes(Boolean(list.data?.canAdd));
  const families = useFamilies();
  const [view, setView] = useState<View>({ mode: "closed" });
  const [query, setQuery] = useState("");
  const close = () => setView({ mode: "closed" });

  if (list.isLoading) return personId ? null : <p className="text-sm text-muted-foreground">Loading important info…</p>;
  if (list.isError || !list.data) return personId ? null : <p className="text-sm text-destructive">Important info could not be loaded.</p>;
  const data = list.data;
  if (personId && !data.canAdd && !data.entries.length) return null;

  const selected = "id" in view ? data.entries.find((e) => e.lineageId === view.id) : undefined;
  const shown = data.entries.filter((e) => matches(e, query));
  const family = families.data?.find((f) => f.default) ?? families.data?.[0];
  const done = (entry: InfoEntry, notice: string | null) => setView({ mode: "view", id: entry.lineageId, notice });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Important Info</CardTitle>
        <CardDescription>School, activities, health, and other details worth having on hand.</CardDescription>
        {data.canAdd ? (
          <CardAction>
            <Button type="button" disabled={!types.data} onClick={() => setView({ mode: "add" })}><Plus aria-hidden /> Add</Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {data.entries.length > 3 ? (
          <div className="relative">
            <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input className="pl-8" type="search" aria-label="Search important info" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        ) : null}
        {shown.length ? (
          <InfoCards entries={shown} onOpen={(e) => setView({ mode: "view", id: e.lineageId })} />
        ) : (
          <p className="text-sm text-muted-foreground">{query ? "Nothing matches that search." : "Nothing recorded yet."}</p>
        )}
        {!personId ? (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {family && (data.canShare || types.data?.canManage) ? (
              <Link className="text-primary hover:underline" href={`${familyPath(family)}/important-info`}>
                {types.data?.canManage ? "Manage types and sharing" : "Share with a caregiver"}
              </Link>
            ) : null}
            <SharedLink />
          </div>
        ) : null}
      </CardContent>

      {view.mode === "add" && types.data ? <InfoEditor entry={null} list={data} types={types.data.types} onDone={done} onCancel={close} /> : null}
      {view.mode === "edit" && selected ? (
        <InfoEditor
          entry={selected}
          list={data}
          types={types.data?.types ?? []}
          revealed={view.revealed}
          startVersion={view.version}
          onDone={done}
          onCancel={() => setView({ mode: "view", id: view.id })}
        />
      ) : null}
      {view.mode === "view" && selected ? (
        <InfoViewer
          key={selected.id}
          entry={selected}
          notice={view.notice}
          loading={types.isLoading}
          onClose={close}
          onEdit={(revealed, version) => setView({ mode: "edit", id: view.id, revealed, version })}
        />
      ) : null}
    </Card>
  );
}

export function MyInfoPanel() {
  const list = useInfoList();
  const families = useFamilies();
  return (
    <>
      <InfoPanel />
      {list.data?.canShare && families.data?.length === 0 ? <SharePanel /> : null}
    </>
  );
}
