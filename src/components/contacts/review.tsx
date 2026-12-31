"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AddressFields, BLANK_ADDRESS, Check, ErrorText, errorText, Field, Select, SelectField } from "@/components/contacts/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { transferPost, useRefreshAfterImport } from "@/hooks/use-contact-transfer";
import { applyEdits, contactName, missingAddressFields } from "@/lib/contacts/normalize";
import { describeRelation, treeIndex, treeSubset } from "@/lib/contacts/tree";
import {
  HOUSEHOLD_DESTINATIONS,
  IMPORT_BATCH_SIZE,
  IMPORT_MAX_PEOPLE,
  IMPORT_SOURCE_LABELS,
  PRESELECT_MAX_PEOPLE,
  type ContactAddress,
  type ContactDestination,
  type ContactDetails,
  type DraftView,
  type ImportAction,
  type ImportResult,
  type ImportRow,
  type MatchReason,
} from "@/lib/contacts/types";
import { householdName } from "@/lib/person-name";
import type { FamilyMember } from "@/server/family/types";

type Contact = DraftView["contacts"][number];
type RowState = { selected: boolean; action: ImportAction; destination: ContactDestination; sendInvite: boolean; edits: Partial<ContactDetails>; open: boolean };

const PAGE = 50;
const REASONS: Record<MatchReason, string> = { email: "same email", phone: "same phone", "name-birthdate": "same name and birthday" };
const isDone = (r?: ImportResult | null) => r?.status === "added" || r?.status === "updated";
const plural = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const withCountry = (a: ContactAddress, country: string) => (a.country || !country.trim() ? a : { ...a, country: country.trim() });

function initialRows(draft: DraftView) {
  const preselect = draft.contacts.length <= PRESELECT_MAX_PEOPLE && !draft.links.length;
  return Object.fromEntries(
    draft.contacts.map((c) => [c.key, { selected: preselect && !isDone(c.result), action: c.match ? "skip" : "add", destination: "directory", sendInvite: false, edits: {}, open: false } as RowState]),
  );
}

function guessRoot(draft: DraftView, self: FamilyMember | undefined) {
  if (!self || !draft.links.length) return "";
  const matched = draft.contacts.find((c) => c.match?.personId === self.personId);
  if (matched) return matched.key;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return draft.contacts.find((c) => same(c.givenName, self.person.givenName) && same(c.familyName, self.person.familyName))?.key ?? "";
}

export function Review({
  familyId,
  draft,
  members,
  selfId,
  backHref,
  onDiscard,
}: {
  familyId: string;
  draft: DraftView;
  members: FamilyMember[];
  selfId: string;
  backHref: string;
  onDiscard: () => void;
}) {
  const refresh = useRefreshAfterImport();
  const hasTree = draft.links.length > 0;
  const index = useMemo(() => treeIndex(draft.links), [draft.links]);
  const [rootKey, setRootKey] = useState(() => guessRoot(draft, members.find((m) => m.personId === selfId)));
  const [rootPersonId, setRootPersonId] = useState(selfId);
  const [generations, setGenerations] = useState(2);
  const [rows, setRows] = useState<Record<string, RowState>>(() => {
    const start = initialRows(draft);
    if (rootKey) {
      const subset = treeSubset(draft.links, rootKey, 2);
      for (const c of draft.contacts) start[c.key].selected = subset.has(c.key) && c.key !== rootKey && !isDone(c.result);
    }
    return start;
  });
  const [results, setResults] = useState<Record<string, ImportResult>>(() =>
    Object.fromEntries(draft.contacts.flatMap((c) => (c.result ? [[c.key, c.result]] : []))),
  );
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [rootSearch, setRootSearch] = useState("");
  const [country, setCountry] = useState("");
  const [skipIncomplete, setSkipIncomplete] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");

  const groups = useMemo(() => [...new Set(draft.contacts.flatMap((c) => c.groups))].sort(), [draft.contacts]);
  const needsCountry = draft.contacts.some((c) => c.addresses.some((a) => !a.country));
  const hasAddresses = draft.contacts.some((c) => c.addresses.length);

  const update = (key: string, patch: Partial<RowState>) => setRows((r) => ({ ...r, [key]: { ...r[key], ...patch } }));
  const derived = (c: Contact) => (rootKey ? (describeRelation(index, rootKey, c.key, c.sex)?.label ?? "") : "");
  const detailsFor = (c: Contact): ContactDetails => ({ ...c, relationship: c.relationship || derived(c), ...rows[c.key].edits });
  const prepared = (c: Contact): ContactDetails => {
    const d = detailsFor(c);
    const addresses = d.addresses.map((a) => withCountry(a, country)).filter((a) => !skipIncomplete || !missingAddressFields(a).length);
    return { ...d, addresses };
  };

  const query = search.trim().toLowerCase();
  const visible = draft.contacts.filter((c) => {
    if (c.key === rootKey) return false;
    if (group && !c.groups.includes(group)) return false;
    if (!query) return true;
    const d = { ...c, ...rows[c.key].edits };
    return `${contactName(d)} ${d.preferredName} ${d.email} ${d.phone}`.toLowerCase().includes(query);
  });
  const chosen = draft.contacts.filter((c) => c.key !== rootKey && rows[c.key].selected && !isDone(results[c.key]));
  const saving = chosen.filter((c) => rows[c.key].action !== "skip");
  const savedCount = Object.values(results).filter(isDone).length;
  const remaining = IMPORT_MAX_PEOPLE - savedCount;
  const problems = new Map<string, string>();
  for (const c of saving) {
    const checked = applyEdits(c, prepared(c));
    if (typeof checked === "string") problems.set(c.key, checked);
  }

  function selectTree(key: string, depth: number) {
    setRootKey(key);
    setGenerations(depth);
    const subset = key ? treeSubset(draft.links, key, depth) : new Set<string>();
    setRows((current) =>
      Object.fromEntries(draft.contacts.map((c) => [c.key, { ...current[c.key], selected: subset.has(c.key) && c.key !== key && !isDone(results[c.key]) }])),
    );
  }

  function selectVisible(on: boolean) {
    setRows((current) => {
      const next = { ...current };
      for (const c of visible) if (!isDone(results[c.key])) next[c.key] = { ...next[c.key], selected: on };
      return next;
    });
  }

  async function save() {
    setError("");
    setFinished(false);
    const payload: ImportRow[] = chosen.map((c) => {
      const r = rows[c.key];
      return {
        key: c.key,
        action: r.action,
        destination: r.destination,
        matchPersonId: c.match?.personId,
        sendInvite: r.sendInvite,
        details: r.action === "skip" ? undefined : prepared(c),
      };
    });
    setProgress({ done: 0, total: payload.length });
    let failed = false;
    try {
      for (let i = 0; i < payload.length; i += IMPORT_BATCH_SIZE) {
        const body = await transferPost<{ results: ImportResult[] }>(familyId, `imports/${draft.id}/commit`, {
          rows: payload.slice(i, i + IMPORT_BATCH_SIZE),
          ...(rootKey ? { rootKey, rootPersonId } : {}),
        });
        failed ||= body.results.some((r) => r.status === "failed");
        setResults((current) => ({ ...current, ...Object.fromEntries(body.results.map((r) => [r.key, r])) }));
        setRows((current) => {
          const next = { ...current };
          for (const r of body.results) next[r.key] = { ...next[r.key], selected: r.status === "failed", open: r.status === "failed" };
          return next;
        });
        setProgress({ done: Math.min(i + IMPORT_BATCH_SIZE, payload.length), total: payload.length });
      }
      if (failed) setError("Some people could not be saved. Fix them below and try again.");
      else setFinished(true);
    } catch (caught) {
      setError(`${errorText(caught)} People already saved won't be added twice.`);
    } finally {
      setProgress(null);
      void refresh();
    }
  }

  const rootOptions = hasTree
    ? draft.contacts.filter((c) => c.key === rootKey || contactName(c).toLowerCase().includes(rootSearch.trim().toLowerCase())).slice(0, 100)
    : [];
  const rootContact = draft.contacts.find((c) => c.key === rootKey);
  if (rootContact && !rootOptions.includes(rootContact)) rootOptions.unshift(rootContact);
  const busy = progress !== null;
  // Failed rows come first so they are easy to find.
  const ordered = [...visible].sort((a, b) => Number(results[b.key]?.status === "failed") - Number(results[a.key]?.status === "failed"));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Review {plural(draft.contacts.length)}</CardTitle>
          <CardDescription>
            Source: {IMPORT_SOURCE_LABELS[draft.source]}. People go to the extended family directory unless you choose to add someone to your household.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {draft.warnings.map((w) => (
            <p key={w} className="text-sm text-muted-foreground">
              {w}
            </p>
          ))}
          {hasTree ? (
            <div className="grid gap-3 rounded-lg border p-3 md:grid-cols-2">
              <Field label="Find a person in this tree" type="search" value={rootSearch} onValue={setRootSearch} />
              <SelectField label="Start the tree from" value={rootKey} onChange={(e) => selectTree(e.target.value, generations)}>
                <option value="">Choose a person</option>
                {rootOptions.map((c) => (
                  <option key={c.key} value={c.key}>
                    {contactName(c)}
                    {c.birthDate ? ` (${c.birthDate.slice(0, 4)})` : ""}
                  </option>
                ))}
              </SelectField>
              <SelectField label="This person in your household is" value={rootPersonId} onChange={(e) => setRootPersonId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.personId} value={m.personId}>
                    {householdName(m.person)}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Generations to include" value={generations} disabled={!rootKey} onChange={(e) => selectTree(rootKey, Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </SelectField>
              <p className="text-sm text-muted-foreground md:col-span-2">Ancestors, descendants, siblings, and their spouses are selected for you.</p>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Search people" type="search" value={search} onValue={(v) => (setSearch(v), setLimit(PAGE))} />
            {groups.length ? (
              <SelectField label="Group" value={group} onChange={(e) => (setGroup(e.target.value), setLimit(PAGE))}>
                <option value="">All groups</option>
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </SelectField>
            ) : null}
            {needsCountry ? <Field label="Country for addresses without one" value={country} onValue={setCountry} placeholder="United States" /> : null}
          </div>
          {hasAddresses ? <Check label="Skip addresses that are incomplete" checked={skipIncomplete} onCheck={setSkipIncomplete} /> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => selectVisible(true)}>
              Select all shown
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => selectVisible(false)}>
              Clear selection
            </Button>
          </div>
        </CardContent>
      </Card>

      {finished ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm font-medium">
              Import finished. {plural(savedCount)} saved.
            </p>
            <Button asChild>
              <Link href={backHref}>Done</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <ul className="flex flex-col gap-2">
        {ordered.slice(0, limit).map((c) => {
          const r = rows[c.key];
          const result = results[c.key];
          const done = isDone(result);
          const d = detailsFor(c);
          const name = contactName(d) || contactName(c);
          const edit = (patch: Partial<ContactDetails>) => update(c.key, { edits: { ...r.edits, ...patch }, selected: true });
          const text = (key: "givenName" | "middleName" | "familyName" | "preferredName" | "email" | "altEmail" | "phone" | "birthDate" | "relationship", label: string, type = "text") => (
            <Field label={label} type={type} value={d[key]} onValue={(v) => edit({ [key]: v })} />
          );
          const problem = problems.get(c.key);
          return (
            <li key={c.key} aria-label={name} className="flex flex-col gap-3 rounded-xl border bg-card p-3">
              <div className="flex flex-wrap items-center gap-3">
                <input type="checkbox" className="size-4" aria-label={`Select ${name}`} checked={r.selected && !done} disabled={done || busy} onChange={(e) => update(c.key, { selected: e.target.checked })} />
                <div className="min-w-40 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {name}
                    {d.relationship ? <Badge variant="outline">{d.relationship}</Badge> : null}
                    {d.deceased ? <Badge variant="outline">Deceased</Badge> : null}
                    {done ? <Badge variant="secondary">{result.status === "added" ? "Added" : "Updated"}</Badge> : null}
                  </p>
                  <p className="text-sm break-words text-muted-foreground">{[d.email, d.phone, d.birthDate].filter(Boolean).join(" · ") || "No contact details"}</p>
                </div>
                {!done && c.match ? (
                  <Select aria-label={`Duplicate action for ${name}`} value={r.action} disabled={busy} onChange={(e) => update(c.key, { action: e.target.value as ImportAction, selected: true })}>
                    <option value="skip">Skip</option>
                    {c.match.canFill ? <option value="fill">Fill in empty fields</option> : null}
                    <option value="add">Add anyway</option>
                  </Select>
                ) : null}
                {!done && r.action === "add" ? (
                  <Select aria-label={`Where to add ${name}`} value={r.destination} disabled={busy} onChange={(e) => update(c.key, { destination: e.target.value as ContactDestination, selected: true })}>
                    <option value="directory">Extended family</option>
                    {HOUSEHOLD_DESTINATIONS.map((k) => (
                      <option key={k} value={k}>
                        Household: {k}
                      </option>
                    ))}
                  </Select>
                ) : null}
                {!done ? (
                  <Button type="button" variant="ghost" size="sm" aria-expanded={r.open} aria-label={`Edit ${name}`} onClick={() => update(c.key, { open: !r.open })}>
                    {r.open ? "Close" : "Edit"}
                  </Button>
                ) : null}
              </div>
              {c.match && !done ? (
                <p className="text-sm text-muted-foreground">
                  Possible duplicate of {c.match.name} ({REASONS[c.match.reason]}).{c.match.canFill ? "" : " They manage their own details."}
                </p>
              ) : null}
              {!done && r.action === "add" && r.destination !== "directory" ? (
                <div className="flex flex-col gap-1.5">
                  {d.email ? <Check label={`Email an invitation to ${d.email} now`} checked={r.sendInvite} onCheck={(v) => update(c.key, { sendInvite: v })} /> : null}
                  <p className="text-sm text-muted-foreground">
                    Household members can access your family&apos;s information.{r.destination === "spouse" || r.destination === "partner" ? " Partners get editor access." : ""}
                  </p>
                </div>
              ) : null}
              {c.dropped.length && !done ? <p className="text-xs text-muted-foreground">Left out: {c.dropped.join("; ")}</p> : null}
              {result?.message && result.status !== "failed" ? <p className="text-sm text-muted-foreground">{result.message}</p> : null}
              <ErrorText>{problem ?? (result?.status === "failed" ? result.message : "")}</ErrorText>
              {r.open && !done ? (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {text("givenName", "First name")}
                    {text("middleName", "Middle name")}
                    {text("familyName", "Last name")}
                    {text("preferredName", "Preferred name")}
                    {text("email", "Email", "email")}
                    {text("altEmail", "Alternate email", "email")}
                    {text("phone", "Phone", "tel")}
                    {text("birthDate", "Birth date", "date")}
                    <SelectField label="Gender" value={d.sex} onChange={(e) => edit({ sex: e.target.value as ContactDetails["sex"] })}>
                      <option value="">Not set</option>
                      <option>Female</option>
                      <option>Male</option>
                    </SelectField>
                    {r.destination === "directory" ? text("relationship", "Relationship") : null}
                  </div>
                  {r.destination === "directory" ? (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor={`notes-${c.key}`}>Notes</Label>
                        <Textarea id={`notes-${c.key}`} maxLength={500} value={d.notes} onChange={(e) => edit({ notes: e.target.value })} />
                      </div>
                      <Check label="Deceased" checked={d.deceased} onCheck={(v) => edit({ deceased: v })} />
                    </>
                  ) : null}
                  {d.addresses.map((a, i) => {
                    const missing = missingAddressFields(withCountry(a, country));
                    return (
                      <fieldset key={i} className="flex flex-col gap-2 rounded-lg border p-3">
                        <legend className="px-1 text-sm font-medium">Address {i + 1}</legend>
                        {missing.length ? <p className="text-sm text-muted-foreground">Missing {missing.join(", ")}.</p> : null}
                        <AddressFields value={a} onChange={(next) => edit({ addresses: d.addresses.map((x, j) => (j === i ? next : x)) })} />
                        <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => edit({ addresses: d.addresses.filter((_, j) => j !== i) })}>
                          Skip this address
                        </Button>
                      </fieldset>
                    );
                  })}
                  <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => edit({ addresses: [...d.addresses, { ...BLANK_ADDRESS }] })}>
                    Add address
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!visible.length ? <p className="text-sm text-muted-foreground">No people match.</p> : null}
      {visible.length > limit ? (
        <Button type="button" variant="outline" className="w-fit" onClick={() => setLimit(limit + PAGE)}>
          Show more ({visible.length - limit} left)
        </Button>
      ) : null}

      <div className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-xl border bg-background p-3 shadow-lg">
        <ErrorText>{error}</ErrorText>
        {saving.length > remaining ? <ErrorText>One import can save up to {IMPORT_MAX_PEOPLE} people. Select {plural(Math.max(remaining, 0))} or fewer.</ErrorText> : null}
        {problems.size ? <ErrorText>{plural(problems.size)} {problems.size === 1 ? "needs" : "need"} attention before saving.</ErrorText> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm">
            {progress ? `Saving ${progress.done} of ${progress.total}…` : `${plural(saving.length)} to save`}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={onDiscard}>
              {savedCount ? "Close import" : "Discard"}
            </Button>
            <Button type="button" disabled={busy || !saving.length || problems.size > 0 || saving.length > remaining} onClick={() => void save()}>
              Import {plural(saving.length)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
