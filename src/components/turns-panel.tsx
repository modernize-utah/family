"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HiOutlinePencil, HiOutlinePlus, HiOutlineTrash, HiOutlineXMark } from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useAdvanceTurn,
  useCompleteTurn,
  useCreateTurn,
  useDeleteTurn,
  useGotoTurn,
  useSkipTurn,
  useTurn,
  useTurns,
  useUpdateTurn,
} from "@/hooks/use-turns";
import { useFamilies, useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { personFullName } from "@/lib/slug";
import { canManageFamilyMembers } from "@/server/family/constants";
import { TURN_INTERVALS, WEEKDAY_LABELS } from "@/server/turns/constants";
import type { Turn, TurnInput } from "@/server/turns/types";
import type { FamilyMember } from "@/server/family/types";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

function memberName(member: FamilyMember) {
  return member.person.displayName || personFullName(member.person) || "Family member";
}

function intervalLabel(turn: Turn) {
  if (turn.interval === "other") {
    return turn.intervalLabel || "Other";
  }
  return turn.interval;
}

function TurnForm({
  members,
  initial,
  pending,
  error,
  submitLabel,
  onSubmit,
}: {
  members: FamilyMember[];
  initial?: Turn;
  pending: boolean;
  error?: string;
  submitLabel: string;
  onSubmit: (input: TurnInput) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [interval, setInterval] = useState(initial?.interval ?? "weekly");
  const [customInterval, setCustomInterval] = useState(initial?.intervalLabel ?? "");
  const [weekday, setWeekday] = useState(initial?.weekday != null ? String(initial.weekday) : "");
  const [nextDate, setNextDate] = useState(initial?.nextDate ?? "");
  const [trackCompletion, setTrackCompletion] = useState(initial?.trackCompletion ?? false);
  const [participantPersonIds, setParticipantPersonIds] = useState(
    initial?.participants.map((participant) => participant.personId) ?? [],
  );
  const [slotNames, setSlotNames] = useState(initial?.slots.map((slot) => slot.name).join("\n") ?? "");

  function toggleParticipant(personId: string) {
    setParticipantPersonIds((current) =>
      current.includes(personId) ? current.filter((id) => id !== personId) : [...current, personId],
    );
  }

  function moveParticipant(personId: string, direction: -1 | 1) {
    setParticipantPersonIds((current) => {
      const index = current.indexOf(personId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) {
        return current;
      }
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSubmit({
      title,
      description,
      interval,
      intervalLabel: customInterval,
      weekday: weekday === "" ? null : Number(weekday),
      nextDate: nextDate || null,
      trackCompletion,
      participantPersonIds,
      slotNames: slotNames
        .split("\n")
        .map((name) => name.trim())
        .filter(Boolean),
    });
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void handleSubmit(event)}>
      <div className="flex flex-col gap-1">
        <Label htmlFor="turn-title">Title</Label>
        <Input id="turn-title" value={title} onChange={(event) => setTitle(event.target.value)} required />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="turn-description">Description</Label>
        <Textarea
          id="turn-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-interval">Interval</Label>
          <select
            id="turn-interval"
            className={selectClass}
            value={interval}
            onChange={(event) => setInterval(event.target.value as Turn["interval"])}
          >
            {TURN_INTERVALS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        {interval === "other" ? (
          <div className="flex flex-col gap-1">
            <Label htmlFor="turn-interval-label">Custom interval</Label>
            <Input
              id="turn-interval-label"
              value={customInterval}
              onChange={(event) => setCustomInterval(event.target.value)}
              required
            />
          </div>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-weekday">Weekday</Label>
          <select
            id="turn-weekday"
            className={selectClass}
            value={weekday}
            onChange={(event) => setWeekday(event.target.value)}
          >
            <option value="">None</option>
            {WEEKDAY_LABELS.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-next-date">Next date</Label>
          <Input id="turn-next-date" type="date" value={nextDate} onChange={(event) => setNextDate(event.target.value)} />
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Participants and order</legend>
        {members.map((member) => {
          const selected = participantPersonIds.includes(member.personId);
          const order = participantPersonIds.indexOf(member.personId);
          return (
            <div key={member.personId} className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => toggleParticipant(member.personId)}
                />
                {memberName(member)}
              </label>
              {selected ? (
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground">{order + 1}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => moveParticipant(member.personId, -1)}>
                    Up
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => moveParticipant(member.personId, 1)}>
                    Down
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      <div className="flex flex-col gap-1">
        <Label htmlFor="turn-slots">Slots, one per line</Label>
        <Textarea
          id="turn-slots"
          value={slotNames}
          onChange={(event) => setSlotNames(event.target.value)}
          placeholder="Leave blank for a simple whose-turn rotation"
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={trackCompletion}
          onChange={(event) => setTrackCompletion(event.target.checked)}
        />
        Track whether the current turn was done, the date, and who checked it
      </label>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}

function formatCheckedAt(value: string | null): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function recordedCompletion(turn: Turn, assignment: Turn["currentAssignments"][number]) {
  return turn.completions.find((item) => {
    if (item.roundNumber !== turn.roundNumber) {
      return false;
    }
    return turn.slots.length === 0 ? item.personId === assignment.personId : item.slotId === assignment.slotId;
  });
}

function CompletionNote({
  recorded,
  slotted,
}: {
  recorded: Turn["completions"][number] | undefined;
  slotted: boolean;
}) {
  if (recorded?.done) {
    return (
      <p className="text-xs text-muted-foreground">
        Checked
        {recorded.checkedByName ? ` by ${recorded.checkedByName}` : ""}
        {formatCheckedAt(recorded.checkedAt) ? ` · ${formatCheckedAt(recorded.checkedAt)}` : ""}
      </p>
    );
  }
  if (recorded && !slotted) {
    return (
      <p className="text-xs text-muted-foreground">
        {recorded.done ? "Done" : "Not done"}
        {recorded.completedOn ? ` · ${recorded.completedOn}` : ""}
        {recorded.checkedByName ? ` · checked by ${recorded.checkedByName}` : ""}
      </p>
    );
  }
  return null;
}

function SimpleCompletionForm({
  assignment,
  recorded,
  members,
  pending,
  onSave,
}: {
  assignment: Turn["currentAssignments"][number];
  recorded: Turn["completions"][number] | undefined;
  members: FamilyMember[];
  pending: boolean;
  onSave: (input: {
    slotId: string | null;
    personId: string;
    done: boolean;
    completedOn: string | null;
    checkedByPersonId: string | null;
  }) => void;
}) {
  return (
    <form
      className="mt-3 grid gap-2 sm:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        onSave({
          slotId: assignment.slotId,
          personId: assignment.personId,
          done: form.get("done") === "yes",
          completedOn: String(form.get("completedOn") || "") || null,
          checkedByPersonId: String(form.get("checkedByPersonId") || "") || null,
        });
      }}
    >
      <select name="done" className={selectClass} defaultValue={recorded?.done ? "yes" : "no"}>
        <option value="yes">Done</option>
        <option value="no">Not done</option>
      </select>
      <Input name="completedOn" type="date" defaultValue={recorded?.completedOn ?? ""} />
      <select name="checkedByPersonId" className={selectClass} defaultValue={recorded?.checkedByPersonId ?? ""}>
        <option value="">Checked by</option>
        {members.map((member) => (
          <option key={member.personId} value={member.personId}>
            {memberName(member)}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={pending}>
        Save completion
      </Button>
    </form>
  );
}

function TurnGotoForm({
  participants,
  holderPersonId,
  pending,
  onGoto,
}: {
  participants: Turn["participants"];
  holderPersonId: string;
  pending: boolean;
  onGoto: (personId: string) => Promise<void>;
}) {
  const [personId, setPersonId] = useState("");
  const choices = participants.filter((participant) => participant.personId !== holderPersonId);

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        if (!personId) {
          return;
        }
        void onGoto(personId).then(() => setPersonId(""));
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Label htmlFor="turn-goto">Go to</Label>
        <select
          id="turn-goto"
          className={selectClass}
          value={personId}
          onChange={(event) => setPersonId(event.target.value)}
        >
          <option value="">Choose a person</option>
          {choices.map((participant) => (
            <option key={participant.personId} value={participant.personId}>
              {participant.name}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline" disabled={pending || !personId}>
        Go To
      </Button>
    </form>
  );
}

function TurnDetail({
  familyId,
  turn,
  members,
  canEdit,
  currentPersonId,
}: {
  familyId: string;
  turn: Turn;
  members: FamilyMember[];
  canEdit: boolean;
  currentPersonId: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const update = useUpdateTurn(familyId, turn.slug);
  const remove = useDeleteTurn(familyId, turn.slug);
  const advance = useAdvanceTurn(familyId, turn.slug);
  const skip = useSkipTurn(familyId, turn.slug);
  const goTo = useGotoTurn(familyId, turn.slug);
  const complete = useCompleteTurn(familyId, turn.slug);
  const slotted = turn.slots.length > 0;
  const holder = turn.currentAssignments[0];
  const actionError =
    advance.error?.message || skip.error?.message || goTo.error?.message || complete.error?.message;

  return (
    <>
      <CardHeader>
        <CardTitle>{turn.title}</CardTitle>
        {turn.description ? <CardDescription>{turn.description}</CardDescription> : null}
        {canEdit ? (
          <CardAction className="flex gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={editing ? "Close editor" : "Edit turn"}
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? <HiOutlineXMark aria-hidden /> : <HiOutlinePencil aria-hidden />}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-destructive"
              aria-label="Delete turn"
              disabled={remove.isPending}
              onClick={() => {
                void remove.mutateAsync().then(() => router.push("/turns"));
              }}
            >
              <HiOutlineTrash aria-hidden />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {editing ? (
          <TurnForm
            members={members}
            initial={turn}
            pending={update.isPending}
            error={update.isError ? update.error.message : undefined}
            submitLabel="Save turn"
            onSubmit={async (input) => {
              await update.mutateAsync(input);
              setEditing(false);
            }}
          />
        ) : null}

        {slotted ? (
          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={advance.isPending} onClick={() => void advance.mutateAsync()}>
              Next
            </Button>
          </div>
        ) : null}

        <ul className="flex flex-col gap-2">
          {turn.currentAssignments.map((assignment, index) => {
            const recorded = recordedCompletion(turn, assignment);
            const canCheck = slotted && currentPersonId !== assignment.personId;
            return (
              <li key={`${assignment.slotId ?? "turn"}-${assignment.personId}-${index}`} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    {assignment.slotName ? (
                      <p className="text-sm font-medium">{assignment.slotName}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground">Current</p>
                    )}
                    <p className="text-sm font-medium">{assignment.personName}</p>
                    <CompletionNote recorded={recorded} slotted={slotted} />
                  </div>
                  {slotted && turn.trackCompletion ? (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={Boolean(recorded?.done)}
                        disabled={!canCheck || complete.isPending}
                        aria-label={`Mark ${assignment.slotName ?? "responsibility"} checked`}
                        onChange={(event) => {
                          void complete.mutateAsync({
                            slotId: assignment.slotId,
                            personId: assignment.personId,
                            done: event.target.checked,
                          });
                        }}
                      />
                    </label>
                  ) : null}
                  {!slotted ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={advance.isPending}
                        onClick={() => void advance.mutateAsync()}
                      >
                        Next
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={skip.isPending || !holder}
                        onClick={() => {
                          if (holder) {
                            void skip.mutateAsync(holder.personId);
                          }
                        }}
                      >
                        Skip
                      </Button>
                    </div>
                  ) : null}
                </div>
                {turn.trackCompletion && !slotted ? (
                  <SimpleCompletionForm
                    assignment={assignment}
                    recorded={recorded}
                    members={members}
                    pending={complete.isPending}
                    onSave={(input) => {
                      void complete.mutateAsync(input);
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>

        {!slotted ? (
          <TurnGotoForm
            participants={turn.participants}
            holderPersonId={holder?.personId ?? ""}
            pending={goTo.isPending}
            onGoto={async (personId) => {
              await goTo.mutateAsync(personId);
            }}
          />
        ) : null}

        {actionError ? <p className="text-sm text-destructive">{actionError}</p> : null}
      </CardContent>
    </>
  );
}

export function TurnsPanel({ turnSlug }: { turnSlug?: string }) {
  const router = useRouter();
  const families = useFamilies();
  const defaultFamily = families.data?.find((family) => family.default) ?? families.data?.[0] ?? null;
  const familyId = defaultFamily?.id ?? "";
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const turns = useTurns(familyId);
  const selected = useTurn(familyId, turnSlug);
  const create = useCreateTurn(familyId);
  const [createOpen, setCreateOpen] = useState(false);
  const currentMember = members.data?.find((member) => member.personId === me.data?.person.id);
  const canEdit = Boolean(currentMember && canManageFamilyMembers(currentMember));

  const selectedTurn = selected.data;
  const list = useMemo(() => turns.data ?? [], [turns.data]);

  if (families.isLoading || members.isLoading || me.isLoading || turns.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading turns…</p>;
  }
  if (!defaultFamily) {
    return <p className="text-sm text-muted-foreground">Create a family to use turns.</p>;
  }
  if (turns.isError) {
    return <p className="text-sm text-destructive">Turns could not be loaded.</p>;
  }
  if (turnSlug && selected.isError) {
    return <p className="text-sm text-destructive">Turn could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Rotations for {defaultFamily.name}.</p>
        {canEdit ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <HiOutlinePlus aria-hidden />
            Add turn
          </Button>
        ) : null}
      </div>
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            create.reset();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add turn</DialogTitle>
            <DialogDescription>Build a rotation for prayer, chores, gatherings, or any other family turn.</DialogDescription>
          </DialogHeader>
          <TurnForm
            key={createOpen ? "open" : "closed"}
            members={members.data ?? []}
            pending={create.isPending}
            error={create.isError ? create.error.message : undefined}
            submitLabel="Create turn"
            onSubmit={async (input) => {
              const result = await create.mutateAsync(input);
              setCreateOpen(false);
              router.push(`/turns/${result.turn.slug}`);
            }}
          />
        </DialogContent>
      </Dialog>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Turns</CardTitle>
            <CardDescription>Select a turn to see whose turn it is.</CardDescription>
          </CardHeader>
          <CardContent>
            <ItemGroup>
              {list.length === 0 ? <p className="text-sm text-muted-foreground">No turns yet.</p> : null}
              {list.map((turn) => {
                const active = turn.slug === turnSlug;
                const holder = turn.currentAssignments[0]?.personName;
                return (
                  <Item key={turn.id} asChild variant={active ? "muted" : "outline"} size="sm">
                    <Link href={`/turns/${turn.slug}`}>
                      <ItemContent>
                        <ItemTitle>{turn.title}</ItemTitle>
                        <ItemDescription>
                          {intervalLabel(turn)}
                          {holder ? ` · ${holder}` : ""}
                        </ItemDescription>
                      </ItemContent>
                    </Link>
                  </Item>
                );
              })}
            </ItemGroup>
          </CardContent>
        </Card>
        <Card>
          {!turnSlug ? (
            <>
              <CardHeader>
                <CardTitle>Turn</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">Select a turn, or add a new one.</p>
              </CardContent>
            </>
          ) : selectedTurn ? (
            <TurnDetail
              key={selectedTurn.id}
              familyId={familyId}
              turn={selectedTurn}
              members={members.data ?? []}
              canEdit={canEdit}
              currentPersonId={me.data?.person.id ?? ""}
            />
          ) : (
            <CardContent>
              <p className="text-sm text-muted-foreground">Loading turn…</p>
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
