"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { EntryQueue } from "@/components/contacts/entry-queue";
import { ErrorText, errorText, Select, SelectField } from "@/components/contacts/fields";
import { Review } from "@/components/contacts/review";
import { saveBlob } from "@/components/contacts/transfer-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { draftKey, transferDelete, transferPath, transferPost, useImportDraft, useTransferStatus } from "@/hooks/use-contact-transfer";
import { useFamilyMembers } from "@/hooks/use-families";
import { canPickDeviceContacts, pickDeviceContacts } from "@/lib/contacts/device";
import { csvTemplate, parseMapping, SHEET_FIELDS } from "@/lib/contacts/spreadsheet";
import { IMPORT_MAX_BYTES, IMPORT_SOURCE_LABELS, type DraftView, type TransferStatus } from "@/lib/contacts/types";
import { stripVcardMedia } from "@/lib/contacts/vcard";
import { FAVORITE_IMAGE_ACCEPT, shrinkFavoriteImage } from "@/lib/favorite-image";

type Section = "members" | "extensions";
type OnDraft = (draft: DraftView) => void;

const OAUTH_ERRORS: Record<string, string> = {
  denied: "Access to your contacts was not granted.",
  expired: "That sign-in expired. Try again.",
  empty: "No contacts with names were found in that account.",
  failed: "Your contacts could not be loaded. Try again.",
};
const noSubscribe = () => () => undefined;

function useTask(familyId: string, onDraft: OnDraft) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(task: () => Promise<{ path: string; body: object | FormData } | null>) {
    setBusy(true);
    setError("");
    try {
      const request = await task();
      if (request) onDraft((await transferPost<{ draft: DraftView }>(familyId, request.path, request.body)).draft);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

async function uploadForm(file: File): Promise<FormData> {
  let body: Blob = file;
  if (/\.(vcf|vcard)$/i.test(file.name)) {
    if (file.size > 100 * 1024 * 1024) throw new Error("That file is too large.");
    const bytes = await file.arrayBuffer();
    try {
      // Leave other encodings untouched so the server can decode them.
      body = new Blob([stripVcardMedia(new TextDecoder("utf-8", { fatal: true }).decode(bytes))], { type: "text/vcard" });
    } catch {
      body = file;
    }
  }
  if (body.size > IMPORT_MAX_BYTES) throw new Error("That file is too large. The limit is 4 MB.");
  const form = new FormData();
  form.append("file", body, file.name);
  return form;
}

function AiCard({ familyId, onDraft, initial = "" }: { familyId: string; onDraft: OnDraft; initial?: string }) {
  const [text, setText] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const task = useTask(familyId, onDraft);
  const extractFiles = () =>
    task.run(async () => {
      const form = new FormData();
      let total = 0;
      for (const file of files) {
        const blob = /\.pdf$/i.test(file.name) ? file : await shrinkFavoriteImage(file, 2000);
        total += blob.size;
        form.append("file", blob, file.name);
      }
      if (total > IMPORT_MAX_BYTES) throw new Error("Those files are too large. The limit is 4 MB.");
      return { path: "imports/extract", body: form };
    });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Find people with AI</CardTitle>
        <CardDescription>
          Paste a list or choose photos or a PDF. The content is sent to an AI provider to read it, and the original isn&apos;t kept.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ai-text">Text with contact details</Label>
          <Textarea id="ai-text" rows={4} maxLength={40000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Aunt May, 555-201-3344, may@example.com" />
        </div>
        <Button type="button" className="w-fit" disabled={task.busy || !text.trim()} onClick={() => void task.run(async () => ({ path: "imports/extract", body: { text } }))}>
          Find people in text
        </Button>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ai-files">Or choose up to 5 photos or one PDF</Label>
          <Input id="ai-files" type="file" multiple accept={`${FAVORITE_IMAGE_ACCEPT},application/pdf,.pdf`} onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        </div>
        <Button type="button" variant="outline" className="w-fit" disabled={task.busy || !files.length} onClick={() => void extractFiles()}>
          Find people in files
        </Button>
        {task.busy ? <p role="status" className="text-sm text-muted-foreground">Reading contacts. This can take a minute…</p> : null}
        <ErrorText>{task.error}</ErrorText>
      </CardContent>
    </Card>
  );
}

function Sources({ familyId, section, status, onDraft, onOpen }: { familyId: string; section: Section; status: TransferStatus; onDraft: OnDraft; onOpen: (id: string) => void }) {
  const file = useTask(familyId, onDraft);
  const device = useTask(familyId, onDraft);
  const canPick = useSyncExternalStore(noSubscribe, canPickDeviceContacts, () => false);
  return (
    <>
      {status.drafts.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Recent imports</CardTitle>
            <CardDescription>Unfinished imports are kept for 24 hours.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {status.drafts.map((d) => (
              <Button key={d.id} type="button" variant="outline" size="sm" onClick={() => onOpen(d.id)}>
                {IMPORT_SOURCE_LABELS[d.source]} · {new Date(d.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </Button>
            ))}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Upload a file</CardTitle>
          <CardDescription>Contact cards (.vcf) from Apple, Google, or Outlook, spreadsheets (.csv, .xlsx), and family trees (.ged).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="import-file">Contacts file</Label>
            <Input
              id="import-file"
              type="file"
              accept=".vcf,.vcard,.csv,.tsv,.xlsx,.ged"
              disabled={file.busy}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                e.target.value = "";
                if (chosen) void file.run(async () => ({ path: "imports/upload", body: await uploadForm(chosen) }));
              }}
            />
          </div>
          {file.busy ? <p role="status" className="text-sm text-muted-foreground">Reading file…</p> : null}
          <ErrorText>{file.error}</ErrorText>
          <Button type="button" variant="link" className="w-fit px-0" onClick={() => saveBlob(new Blob([csvTemplate()], { type: "text/csv" }), "contacts-template.csv")}>
            Download a spreadsheet template
          </Button>
        </CardContent>
      </Card>
      {canPick || status.google || status.microsoft ? (
        <Card>
          <CardHeader>
            <CardTitle>Choose from your address book</CardTitle>
            <CardDescription>Contacts are read once. This app doesn&apos;t stay connected or change your address book.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {canPick ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={device.busy}
                  onClick={() =>
                    void device.run(async () => {
                      const people = await pickDeviceContacts();
                      return people.length ? { path: "imports/preview", body: { source: "device", people } } : null;
                    })
                  }
                >
                  Phone contacts
                </Button>
              ) : null}
              {status.google ? (
                <Button asChild variant="outline">
                  <a href={`${transferPath(familyId, "connect/google")}?section=${section}`}>Google Contacts</a>
                </Button>
              ) : null}
              {status.microsoft ? (
                <Button asChild variant="outline">
                  <a href={`${transferPath(familyId, "connect/microsoft")}?section=${section}`}>Microsoft Outlook</a>
                </Button>
              ) : null}
            </div>
            <ErrorText>{device.error}</ErrorText>
          </CardContent>
        </Card>
      ) : null}
      {status.ai ? <AiCard familyId={familyId} onDraft={onDraft} /> : null}
      <EntryQueue familyId={familyId} onDraft={onDraft} />
    </>
  );
}

function Mapping({ familyId, draft, onDraft, onDiscard }: { familyId: string; draft: DraftView; onDraft: OnDraft; onDiscard: () => void }) {
  const sheet = draft.sheet!;
  const [mapping, setMapping] = useState(sheet.mapping);
  const task = useTask(familyId, onDraft);
  const path = `imports/${draft.id}/mapping`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Match your columns</CardTitle>
        <CardDescription>Check what each column holds. {sheet.rowCount} rows found.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sheet.sheets.length > 1 ? (
          <SelectField label="Sheet" value={sheet.index} disabled={task.busy} onChange={(e) => {
            const sheetIndex = Number(e.target.value);
            void task.run(async () => ({ path, body: { sheetIndex } }));
          }}>
            {sheet.sheets.map((s, i) => (
              <option key={i} value={i}>
                {s}
              </option>
            ))}
          </SelectField>
        ) : null}
        <ul className="flex flex-col divide-y">
          {sheet.headers.map((header, i) => {
            const slot = parseMapping(sheet.mapping[i])?.slot ?? 1;
            const sample = sheet.sample.map((r) => r[i]).filter(Boolean).join(", ");
            return (
              <li key={i} className="grid items-center gap-2 py-2 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{header || `Column ${i + 1}`}</p>
                  <p className="truncate text-xs text-muted-foreground">{sample || "Empty"}</p>
                </div>
                <Select aria-label={`Field for ${header || `column ${i + 1}`}`} value={parseMapping(mapping[i])?.field ?? ""} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value && slot > 1 ? `${e.target.value}:${slot}` : e.target.value) : m)))}>
                  <option value="">Don&apos;t import</option>
                  {Object.entries(SHEET_FIELDS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                      {slot > 1 ? ` (${slot})` : ""}
                    </option>
                  ))}
                </Select>
              </li>
            );
          })}
        </ul>
        <ErrorText>{task.error}</ErrorText>
        <div className="flex gap-2">
          <Button type="button" disabled={task.busy} onClick={() => void task.run(async () => ({ path, body: { sheetIndex: sheet.index, mapping } }))}>
            Continue
          </Button>
          <Button type="button" variant="ghost" onClick={onDiscard}>
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function ImportPanel({ familyId, section }: { familyId: string; section: Section }) {
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const draftId = params.get("draft") ?? "";
  const oauthError = OAUTH_ERRORS[params.get("error") ?? ""] ?? "";
  const status = useTransferStatus(familyId);
  const members = useFamilyMembers(familyId);
  const draft = useImportDraft(familyId, status.data?.canManage ? draftId : "");
  const back = `/families/${familyId}/${section}`;

  const open = (id: string) => {
    void client.invalidateQueries({ queryKey: ["contact-transfer", familyId, "status"] });
    if (id) void client.invalidateQueries({ queryKey: draftKey(familyId, id), refetchType: "none" });
    router.push(id ? `${back}/import?draft=${id}` : `${back}/import`);
  };
  const show: OnDraft = (d) => {
    client.setQueryData(draftKey(familyId, d.id), d);
    if (d.id !== draftId) router.push(`${back}/import?draft=${d.id}`);
  };
  const discard = () => {
    void transferDelete(familyId, `imports/${draftId}`).catch(() => undefined).finally(() => open(""));
  };

  if (status.isLoading || members.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!status.data) return <ErrorText>Contact import could not be loaded.</ErrorText>;
  if (!status.data.canManage) return <p className="text-sm text-muted-foreground">Only family owners and editors can import contacts.</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Import people</h2>
          <p className="text-sm text-muted-foreground">Bring in contacts and review them before anyone is added.</p>
        </div>
        <Button asChild variant="ghost">
          <Link href={back}>Back to {section === "members" ? "Members" : "Extended Family"}</Link>
        </Button>
      </div>
      <ErrorText>{oauthError}</ErrorText>
      {!draftId ? (
        <Sources familyId={familyId} section={section} status={status.data} onDraft={show} onOpen={open} />
      ) : draft.isError ? (
        <div className="flex flex-col items-start gap-2">
          <ErrorText>{draft.error.message}</ErrorText>
          <Button type="button" variant="outline" onClick={() => open("")}>
            Start a new import
          </Button>
        </div>
      ) : !draft.data ? (
        <p className="text-sm text-muted-foreground">Loading import…</p>
      ) : draft.data.sheet ? (
        <Mapping key={`${draftId}-${draft.data.sheet.index}`} familyId={familyId} draft={draft.data} onDraft={show} onDiscard={discard} />
      ) : draft.data.pendingText ? (
        <>
          {status.data.ai ? (
            <AiCard key={draftId} familyId={familyId} initial={draft.data.pendingText} onDraft={(d) => {
              void transferDelete(familyId, `imports/${draftId}`).catch(() => undefined);
              show(d);
            }} />
          ) : (
            <p className="text-sm whitespace-pre-wrap">{draft.data.pendingText}</p>
          )}
          <Button type="button" variant="ghost" className="w-fit" onClick={discard}>
            Discard shared text
          </Button>
        </>
      ) : (
        <Review key={draftId} familyId={familyId} draft={draft.data} members={members.data ?? []} selfId={status.data.personId} backHref={back} onDiscard={discard} />
      )}
    </div>
  );
}
