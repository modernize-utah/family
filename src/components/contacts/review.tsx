"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AddressFields, BLANK_ADDRESS, Check, ErrorText, errorText, Field, Select, SelectField } from "@/components/contacts/fields";
import { MergeDialog, type MergeDraft, type MergeTarget } from "@/components/contacts/merge-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { transferPost, useRefreshAfterImport } from "@/hooks/use-contact-transfer";
import { MATCH_REASONS } from "@/lib/contacts/duplicates";
import { applyMerge, validateMerge, type MergeChanges } from "@/lib/contacts/merge";
import { applyEdits, contactName, missingAddressFields, resolveRelatedTo } from "@/lib/contacts/normalize";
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
} from "@/lib/contacts/types";
import { CONTACT_RELATIONSHIPS, relationshipLabel } from "@/lib/emergency-contacts";
import { memberDropdownLabel } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import type { FamilyMember } from "@/server/family/types";

type Contact = DraftView["contacts"][number];
type Merge = { targetId: string; changes: MergeChanges; draft: MergeDraft };
/** A repeat folded into an earlier entry, with that entry's edits from before so it can be undone. */
type Fold = { into: string; before: Partial<ContactDetails>; order: number };
type RowState = {
  selected: boolean;
  action: ImportAction;
  destination: ContactDestination;
  sendInvite: boolean;
  edits: Partial<ContactDetails>;
  open: boolean;
  targetId?: string;
  merge?: Merge;
  fold?: Fold;
};

const PAGE = 50;
const WARNING = "border-amber-500/50 bg-amber-500/10";
const WARNING_ICON = "size-4 shrink-0 text-amber-600 dark:text-amber-400";
const changeCount = (c: MergeChanges) => Object.keys(c).filter((k) => k !== "addresses").length + (c.addresses?.length ?? 0);
const isDone = (r?: ImportResult | null) => r?.status === "added" || r?.status === "updated";
const plural = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const withCountry = (a: ContactAddress, country: string) => (a.country || !country.trim() ? a : { ...a, country: country.trim() });

function initialRows(draft: DraftView) {
  const preselect = draft.contacts.length <= PRESELECT_MAX_PEOPLE && !draft.links.length;
  return Object.fromEntries(
    draft.contacts.map((c) => [c.key, { selected: preselect && !isDone(c.result), action: c.match || c.repeatOf ? "skip" : "add", targetId: c.match?.personId, destination: "directory", sendInvite: false, edits: {}, open: false } as RowState]),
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
      for (const c of draft.contacts) {
        start[c.key].selected = subset.has(c.key) && c.key !== rootKey && !isDone(c.result);
        if (!c.match && c.repeatOf?.key === rootKey) start[c.key].action = "add";
      }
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
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [merging, setMerging] = useState("");
  const byKey = useMemo(() => new Map(draft.contacts.map((c) => [c.key, c])), [draft.contacts]);

  const groups = useMemo(() => [...new Set(draft.contacts.flatMap((c) => c.groups))].sort(), [draft.contacts]);
  const needsCountry = draft.contacts.some((c) => c.addresses.some((a) => !a.country));
  const hasAddresses = draft.contacts.some((c) => c.addresses.length);

  const update = (key: string, patch: Partial<RowState>) => setRows((r) => ({ ...r, [key]: { ...r[key], ...patch } }));
  const derived = (c: Contact) => (rootKey ? (describeRelation(index, rootKey, c.key, c.sex)?.label ?? "") : "");
  const detailsFor = (c: Contact): ContactDetails => {
    const merged = { ...c, relationship: c.relationship || derived(c), ...rows[c.key].edits };
    const fromTree = Boolean(rootKey) && (!c.relationship || c.relationship === derived(c)) && merged.relationship === derived(c);
    return { ...merged, relatedTo: resolveRelatedTo(merged.relatedTo, members, fromTree ? rootPersonId : selfId) };
  };
  const prepared = (c: Contact): ContactDetails => {
    const d = detailsFor(c);
    const addresses = d.addresses.map((a) => withCountry(a, country)).filter((a) => !skipIncomplete || !missingAddressFields(a).length);
    return { ...d, addresses };
  };
  const relatedName = (id: string) => memberDropdownLabel(members.find((m) => m.personId === id)?.person, id);
  const forMerge = (d: ContactDetails): ContactDetails => ({ ...d, relatedTo: relatedName(d.relatedTo) });

  const matchesOf = (c: Contact) => c.matches ?? (c.match ? [c.match] : []);
  const repeatOf = (c: Contact) => (!c.match && c.repeatOf && c.repeatOf.key !== rootKey ? c.repeatOf : null);
  const isDuplicate = (c: Contact) => Boolean(c.match || repeatOf(c));
  const matchOf = (c: Contact) => matchesOf(c).find((m) => m.personId === rows[c.key].targetId) ?? c.match;
  const duplicates = draft.contacts.filter((c) => c.key !== rootKey && isDuplicate(c) && !isDone(results[c.key]));

  /** The person this entry would merge into, including merges chosen for earlier entries. */
  function targetFor(c: Contact, personId: string): MergeTarget | null {
    const person = draft.matchedPeople?.[personId];
    if (!person) return null;
    const d = detailsFor(c);
    const fromTree = Boolean(rootKey) && (!c.relationship || c.relationship === derived(c)) && d.relationship === derived(c);
    const relatedTo = fromTree ? rootPersonId : resolveRelatedTo(d.relatedTo, members, selfId);
    let existing = forMerge({ ...person.details, relationship: person.relationships[relatedTo] ?? "", relatedTo, relatedThrough: person.relatedThroughs?.[relatedTo] ?? "" });
    for (const other of draft.contacts) {
      if (other.key === c.key) break;
      const o = rows[other.key];
      if (o.action === "merge" && o.merge?.targetId === personId && (o.selected || isDone(results[other.key]))) existing = applyMerge(existing, o.merge.changes);
    }
    const reason = matchesOf(c).find((m) => m.personId === personId)?.reason;
    return {
      id: personId,
      name: person.name,
      label: `${person.name}${reason ? ` (${MATCH_REASONS[reason]})` : ""}`,
      existing,
      rules: { lockEmail: person.household, directory: person.directory },
      locked: person.canMerge
        ? undefined
        : person.self
          ? "This looks like you. Update your own details from your profile."
          : `${person.name} manages their own details, so they can't be changed by an import.`,
    };
  }

  function repeatTarget(c: Contact): MergeTarget | null {
    const repeat = repeatOf(c);
    const first = repeat && byKey.get(repeat.key);
    if (!first || isDone(results[first.key])) return null;
    const name = contactName(detailsFor(first)) || repeat.name;
    return {
      id: first.key,
      name,
      label: name,
      existing: forMerge(detailsFor(first)),
      rules: { lockEmail: false, directory: rows[first.key].destination === "directory" },
    };
  }

  function confirmMerge(c: Contact, targetId: string, changes: MergeChanges, mergeDraft: MergeDraft) {
    setMerging("");
    if (c.match) {
      update(c.key, { action: "merge", selected: true, open: false, targetId, merge: { targetId, changes, draft: mergeDraft } });
      return;
    }
    setRows((current) => {
      const first = current[targetId];
      const order = Math.max(0, ...Object.values(current).map((r) => r.fold?.order ?? 0)) + 1;
      const merged = applyMerge(detailsFor(byKey.get(targetId)!), changes);
      return {
        ...current,
        [targetId]: { ...first, selected: true, action: "add", edits: { ...first.edits, ...changes, addresses: merged.addresses } },
        [c.key]: { ...current[c.key], selected: true, open: false, action: "skip", fold: { into: targetId, before: first.edits, order } },
      };
    });
  }

  function undoFold(key: string) {
    setRows((current) => {
      const fold = current[key].fold!;
      return { ...current, [fold.into]: { ...current[fold.into], edits: fold.before }, [key]: { ...current[key], fold: undefined } };
    });
  }
  const latestFold = new Map<string, number>();
  for (const r of Object.values(rows)) if (r.fold) latestFold.set(r.fold.into, Math.max(latestFold.get(r.fold.into) ?? 0, r.fold.order));

  const query = search.trim().toLowerCase();
  const visible = draft.contacts.filter((c) => {
    if (c.key === rootKey) return false;
    if (onlyDuplicates && duplicates.length && (!isDuplicate(c) || isDone(results[c.key]))) return false;
    if (group && !c.groups.includes(group)) return false;
    if (!query) return true;
    const d = { ...c, ...rows[c.key].edits };
    return `${contactName(d)} ${d.preferredName} ${d.email} ${d.phone}`.toLowerCase().includes(query);
  });
  const willSave = (key: string) => key !== rootKey && (isDone(results[key]) || (rows[key].selected && rows[key].action !== "skip"));
  const chosen = draft.contacts.filter((c) => {
    const r = rows[c.key];
    if (c.key === rootKey || isDone(results[c.key])) return false;
    return r.fold ? willSave(r.fold.into) : r.selected;
  });
  const saving = chosen.filter((c) => rows[c.key].action !== "skip");
  const addingAnyway = saving.filter((c) => rows[c.key].action === "add" && isDuplicate(c)).length;
  const savedCount = Object.values(results).filter(isDone).length;
  const remaining = IMPORT_MAX_PEOPLE - savedCount;
  const problems = new Map<string, string>();
  for (const c of saving) {
    const { action, merge } = rows[c.key];
    const target = action === "merge" && merge ? targetFor(c, merge.targetId) : null;
    const checked = target && merge ? validateMerge(target.existing, merge.changes, target.rules) : applyEdits(c, prepared(c));
    if (typeof checked === "string") problems.set(c.key, checked);
  }

  function mergeAllDefaults() {
    setRows((current) => {
      const next = { ...current };
      for (const c of duplicates) {
        const m = matchOf(c);
        if (m?.canFill && next[c.key].action === "skip") next[c.key] = { ...next[c.key], action: "fill", selected: true };
      }
      return next;
    });
  }

  function selectTree(key: string, depth: number) {
    setRootKey(key);
    setGenerations(depth);
    const subset = key ? treeSubset(draft.links, key, depth) : new Set<string>();
    setRows((current) =>
      Object.fromEntries(draft.contacts.map((c) => [c.key, {
          ...current[c.key],
          selected: subset.has(c.key) && c.key !== key && !isDone(results[c.key]),
          action: c.match || !c.repeatOf || current[c.key].fold ? current[c.key].action : c.repeatOf.key === key ? "add" : current[c.key].action,
        }])),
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
      if (r.fold) return { key: c.key, action: "skip", destination: r.destination, mergedIntoKey: r.fold.into };
      if (r.action === "merge" && r.merge) return { key: c.key, action: "merge", destination: r.destination, matchPersonId: r.merge.targetId, details: r.merge.changes };
      return {
        key: c.key,
        action: r.action,
        destination: r.destination,
        matchPersonId: matchOf(c)?.personId,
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
          {duplicates.length ? (
            <div role="status" className={cn("flex gap-3 rounded-lg border p-3 text-sm", WARNING)}>
              <TriangleAlert aria-hidden className={cn(WARNING_ICON, "mt-0.5")} />
              <div className="flex flex-col gap-2">
                <div>
                  <p className="font-medium">
                    {duplicates.length} possible {duplicates.length === 1 ? "duplicate" : "duplicates"} found
                  </p>
                  <p className="text-muted-foreground">
                    {duplicates.length === 1 ? "This person looks" : "These people look"} like someone already saved or listed earlier in this import. Duplicates are skipped unless you merge them or add them anyway.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" aria-pressed={onlyDuplicates} onClick={() => (setOnlyDuplicates(!onlyDuplicates), setLimit(PAGE))}>
                    {onlyDuplicates ? "Show everyone" : "Show only duplicates"}
                  </Button>
                  {duplicates.some((c) => matchOf(c)?.canFill && rows[c.key].action === "skip") ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={mergeAllDefaults}>
                      Fill empty fields for all
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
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
                    {memberDropdownLabel(m.person)}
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
          const name = [contactName(d), d.suffix].filter(Boolean).join(" ") || contactName(c);
          const edit = (patch: Partial<ContactDetails>) => update(c.key, { edits: { ...r.edits, ...patch }, selected: true });
          const text = (key: "givenName" | "middleName" | "familyName" | "preferredName" | "suffix" | "maidenName" | "email" | "altEmail" | "phone" | "birthDate", label: string, type = "text") => (
            <Field label={label} type={type} value={d[key]} onValue={(v) => edit({ [key]: v })} />
          );
          const relatedName = members.find((m) => m.personId === d.relatedTo);
          const relationBadge = d.relationship
            ? relatedName
              ? relationshipLabel(memberDropdownLabel(relatedName.person), d.relationship, d.relatedThrough)
              : d.relationship
            : "";
          const problem = problems.get(c.key);
          const match = matchOf(c);
          const repeat = repeatOf(c);
          const duplicate = Boolean(match || repeat) && !done;
          const folded = r.fold && !done;
          const canMerge = match ? match.canFill : Boolean(repeat && !isDone(results[repeat.key]));
          return (
            <li key={c.key} aria-label={name} className={cn("flex flex-col gap-3 rounded-xl border bg-card p-3", duplicate && "border-amber-500/50")}>
              <div className="flex flex-wrap items-center gap-3">
                <input type="checkbox" className="size-4" aria-label={`Select ${name}`} checked={r.fold ? !done && willSave(r.fold.into) : r.selected && !done} disabled={done || busy || Boolean(r.fold)} onChange={(e) => update(c.key, { selected: e.target.checked })} />
                <div className="min-w-40 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {name}
                    {relationBadge ? <Badge variant="outline">{relationBadge}</Badge> : null}
                    {d.deceased ? <Badge variant="outline">Deceased</Badge> : null}
                    {duplicate ? <Badge variant="outline" className={WARNING}>Possible duplicate</Badge> : null}
                    {done ? <Badge variant="secondary">{result.status === "added" ? "Added" : result.merged ? "Merged" : "Updated"}</Badge> : null}
                  </p>
                  <p className="text-sm break-words text-muted-foreground">{[d.email, d.phone, d.birthDate].filter(Boolean).join(" · ") || "No contact details"}</p>
                </div>
                {duplicate && !folded ? (
                  <Select
                    aria-label={`Duplicate action for ${name}`}
                    value={r.action}
                    disabled={busy}
                    onChange={(e) => {
                      const action = e.target.value as ImportAction;
                      if (action === "merge" && (!r.merge || r.merge.targetId !== match?.personId)) setMerging(c.key);
                      else update(c.key, { action, selected: true });
                    }}
                  >
                    <option value="skip">Skip</option>
                    {canMerge ? <option value="merge">Merge fields</option> : null}
                    {match?.canFill ? <option value="fill">Fill in empty fields</option> : null}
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
                {!done && !folded && r.action !== "merge" ? (
                  <Button type="button" variant="ghost" size="sm" aria-expanded={r.open} aria-label={`Edit ${name}`} onClick={() => update(c.key, { open: !r.open })}>
                    {r.open ? "Close" : "Edit"}
                  </Button>
                ) : null}
              </div>
              {duplicate ? (
                <div className={cn("flex flex-wrap items-center gap-2 rounded-lg border p-2.5 text-sm", WARNING)}>
                  <TriangleAlert aria-hidden className={WARNING_ICON} />
                  <p className="min-w-48 flex-1">
                    {match ? (
                      <>
                        Possible duplicate of <strong className="font-medium">{match.name}</strong> ({MATCH_REASONS[match.reason]}).
                        {matchesOf(c).length > 1 ? ` ${matchesOf(c).length - 1} other possible ${matchesOf(c).length === 2 ? "match" : "matches"}.` : ""}
                        {match.canFill ? "" : draft.matchedPeople?.[match.personId]?.self ? " Update your own details from your profile." : " They manage their own details."}
                        {r.action === "merge" && r.merge ? ` Ready to merge ${changeCount(r.merge.changes)} ${changeCount(r.merge.changes) === 1 ? "change" : "changes"}.` : ""}
                      </>
                    ) : repeat ? (
                      <>
                        {folded ? "Merged into " : "Repeats "}
                        <strong className="font-medium">{repeat.name}</strong>
                        {folded ? " earlier in this import." : ` earlier in this import (${MATCH_REASONS[repeat.reason]}).`}
                      </>
                    ) : null}
                    {r.action === "add" ? " This will add a separate person." : ""}
                  </p>
                  {r.fold ? (
                    latestFold.get(r.fold.into) === r.fold.order && !isDone(results[r.fold.into]) ? (
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => undoFold(c.key)}>
                        Undo merge
                      </Button>
                    ) : null
                  ) : canMerge || match ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy} aria-label={`${canMerge ? "Merge" : "Compare"} ${name}`} onClick={() => setMerging(c.key)}>
                      {!canMerge ? "Compare" : r.action === "merge" ? "Review merge" : "Merge fields"}
                    </Button>
                  ) : null}
                </div>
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
              {r.open && !done && !folded && r.action !== "merge" ? (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {text("givenName", "First name")}
                    {text("middleName", "Middle name")}
                    {text("familyName", "Last name")}
                    {text("suffix", "Suffix")}
                    {text("maidenName", "Maiden name")}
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
                    {r.destination === "directory" ? (
                      <>
                        <SelectField label="Related to" value={d.relatedTo} onChange={(e) => edit({ relatedTo: e.target.value })}>
                          {members.map((m) => (
                            <option key={m.personId} value={m.personId}>
                              {memberDropdownLabel(m.person)}
                            </option>
                          ))}
                        </SelectField>
                        <SelectField label="Relationship" value={d.relationship} onChange={(e) => edit({ relationship: e.target.value })}>
                          <option value="">Relationship</option>
                          {CONTACT_RELATIONSHIPS.map((relationship) => (
                            <option key={relationship} value={relationship}>
                              {relationship}
                            </option>
                          ))}
                          {d.relationship && !(CONTACT_RELATIONSHIPS as readonly string[]).includes(d.relationship) ? <option value={d.relationship}>{d.relationship}</option> : null}
                        </SelectField>
                        <SelectField label="Related through" value={d.relatedThrough} onChange={(e) => edit({ relatedThrough: e.target.value })}>
                          <option value="">Related through</option>
                          {CONTACT_RELATIONSHIPS.map((relationship) => (
                            <option key={relationship} value={relationship}>
                              {relationship}
                            </option>
                          ))}
                          {d.relatedThrough && !(CONTACT_RELATIONSHIPS as readonly string[]).includes(d.relatedThrough) ? <option value={d.relatedThrough}>{d.relatedThrough}</option> : null}
                        </SelectField>
                      </>
                    ) : null}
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

      {(() => {
        const c = merging ? byKey.get(merging) : undefined;
        if (!c) return null;
        const r = rows[c.key];
        const match = matchOf(c);
        const targets = (match ? matchesOf(c).map((m) => targetFor(c, m.personId)) : [repeatTarget(c)]).filter((t): t is MergeTarget => Boolean(t));
        if (!targets.length) return null;
        const initial = targets.find((t) => t.id === match?.personId) ?? targets[0];
        return (
          <MergeDialog
            incoming={forMerge(prepared(c))}
            targets={targets}
            initialTargetId={initial.id}
            initialDraft={r.merge?.targetId === initial.id ? r.merge.draft : undefined}
            existingLabel={match ? "Saved" : "Earlier entry"}
            note={match ? undefined : "These two entries in this import will be saved as one person."}
            onConfirm={(targetId, changes, mergeDraft) => confirmMerge(c, targetId, changes, mergeDraft)}
            onClose={() => setMerging("")}
          />
        );
      })()}

      <div className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-xl border bg-background p-3 shadow-lg">
        <ErrorText>{error}</ErrorText>
        {addingAnyway && !busy ? (
          <p className="flex items-center gap-2 text-sm">
            <TriangleAlert aria-hidden className={WARNING_ICON} />
            {addingAnyway} possible {addingAnyway === 1 ? "duplicate" : "duplicates"} will be added as {addingAnyway === 1 ? "a separate person" : "separate people"}.
          </p>
        ) : null}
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
