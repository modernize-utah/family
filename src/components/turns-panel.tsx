"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HiOutlinePencil, HiOutlinePlus, HiOutlineTrash, HiOutlineXMark } from "react-icons/hi2";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useAddTurnComment,
  useAdvanceTurn,
  useCheckTurnTask,
  useCompleteTurn,
  useCreateTurn,
  useDeleteTurn,
  useDismissResponsibilityReminder,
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
import { RESPONSIBILITY_PRIORITIES, TURN_INTERVALS, WEEKDAY_LABELS, type TurnKind } from "@/server/turns/constants";
import type { Turn, TurnInput } from "@/server/turns/types";
import type { FamilyMember } from "@/server/family/types";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

type TurnsView = "turns" | "responsibilities";

function memberName(member: FamilyMember) {
  return member.person.displayName || personFullName(member.person) || "Family member";
}

function intervalLabel(turn: Turn) {
  if (turn.interval === "other") {
    return turn.intervalLabel || "Other";
  }
  return turn.interval;
}

function viewKind(view: TurnsView): TurnKind {
  return view === "responsibilities" ? "responsibility" : "turn";
}

function viewPath(view: TurnsView, slug?: string) {
  const base = view === "responsibilities" ? "/responsibilities" : "/turns";
  return slug ? `${base}/${slug}` : base;
}

function itemPath(turn: Turn) {
  return viewPath(turn.kind === "responsibility" ? "responsibilities" : "turns", turn.slug);
}

function toLocalInput(value: string | null): string {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatDeadline(value: string | null): string {
  if (!value) {
    return "No deadline";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "No deadline" : date.toLocaleString();
}

function reminderLabel(minutes: number | null): string {
  if (minutes == null) {
    return "No reminder";
  }
  if (minutes % 10080 === 0) {
    return `${minutes / 10080} week${minutes === 10080 ? "" : "s"} before`;
  }
  if (minutes % 1440 === 0) {
    return `${minutes / 1440} day${minutes === 1440 ? "" : "s"} before`;
  }
  if (minutes % 60 === 0) {
    return `${minutes / 60} hour${minutes === 60 ? "" : "s"} before`;
  }
  return `${minutes} minutes before`;
}

function TurnForm({
  members,
  initial,
  pending,
  error,
  submitLabel,
  view,
  onSubmit,
}: {
  members: FamilyMember[];
  initial?: Turn;
  pending: boolean;
  error?: string;
  submitLabel: string;
  view: TurnsView;
  onSubmit: (input: TurnInput) => Promise<void>;
}) {
  const responsibility = view === "responsibilities";
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [interval, setInterval] = useState(initial?.interval ?? "weekly");
  const [customInterval, setCustomInterval] = useState(initial?.intervalLabel ?? "");
  const [weekday, setWeekday] = useState(initial?.weekday != null ? String(initial.weekday) : "");
  const [nextDate, setNextDate] = useState(initial?.nextDate ?? "");
  const [trackCompletion, setTrackCompletion] = useState(initial?.trackCompletion ?? responsibility);
  const [rotate, setRotate] = useState(initial?.rotate ?? true);
  const [participantPersonIds, setParticipantPersonIds] = useState(
    initial?.participants.map((participant) => participant.personId) ?? [],
  );
  const [taskTitles, setTaskTitles] = useState(initial?.tasks.map((task) => task.title).join("\n") ?? "");
  const [deadline, setDeadline] = useState(toLocalInput(initial?.deadline ?? null));
  const [priority, setPriority] = useState(initial?.priority ?? "Normal");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [reminderBeforeMinutes, setReminderBeforeMinutes] = useState(
    initial?.reminderBeforeMinutes != null ? String(initial.reminderBeforeMinutes) : "",
  );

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
      kind: viewKind(view),
      rotate: responsibility ? rotate : true,
      participantPersonIds,
      slotNames: [],
      taskTitles: responsibility
        ? taskTitles
            .split("\n")
            .map((name) => name.trim())
            .filter(Boolean)
        : [],
      deadline: responsibility ? fromLocalInput(deadline) : null,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      priority: responsibility ? priority : "Normal",
      tags: responsibility
        ? tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean)
        : [],
      reminderBeforeMinutes: responsibility && deadline && reminderBeforeMinutes ? Number(reminderBeforeMinutes) : null,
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
      {responsibility ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-tasks">Tasks, one per line</Label>
          <Textarea
            id="turn-tasks"
            value={taskTitles}
            onChange={(event) => setTaskTitles(event.target.value)}
            placeholder="Wipe the sink&#10;Take out the trash"
          />
        </div>
      ) : null}
      {responsibility ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={rotate} onChange={(event) => setRotate(event.target.checked)} />
          Rotate who is responsible each interval
        </label>
      ) : null}
      {responsibility && !rotate ? (
        <p className="text-sm text-muted-foreground">
          Keep the same people responsible and record whether the tasks were done for this interval.
        </p>
      ) : null}
      {responsibility ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor="turn-priority">Priority</Label>
            <select
              id="turn-priority"
              className={selectClass}
              value={priority}
              onChange={(event) => setPriority(event.target.value as Turn["priority"])}
            >
              {RESPONSIBILITY_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="turn-deadline">Deadline (optional)</Label>
            <div className="flex gap-2">
              <Input
                id="turn-deadline"
                type="datetime-local"
                value={deadline}
                onChange={(event) => {
                  const next = event.target.value;
                  setDeadline(next);
                  if (!next) {
                    setReminderBeforeMinutes("");
                  }
                }}
              />
              {deadline ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeadline("");
                    setReminderBeforeMinutes("");
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="turn-tags">Tags</Label>
            <Input
              id="turn-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="chores, kitchen"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="turn-reminder">Reminder</Label>
            <select
              id="turn-reminder"
              className={selectClass}
              value={reminderBeforeMinutes}
              disabled={!deadline}
              onChange={(event) => setReminderBeforeMinutes(event.target.value)}
            >
              <option value="">None</option>
              <option value="15">15 minutes before</option>
              <option value="60">1 hour before</option>
              <option value="1440">1 day before</option>
              <option value="10080">1 week before</option>
            </select>
            {!deadline ? <p className="text-xs text-muted-foreground">Add a deadline to set a reminder.</p> : null}
          </div>
        </>
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={trackCompletion}
          onChange={(event) => setTrackCompletion(event.target.checked)}
        />
        Track whether the current {responsibility ? "responsibility" : "turn"} was done, the date, and who checked it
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

function recordedTaskCheck(turn: Turn, taskId: string, personId: string) {
  return turn.taskChecks.find(
    (item) => item.taskId === taskId && item.roundNumber === turn.roundNumber && item.personId === personId,
  );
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

function ResponsibilityTasks({
  turn,
  currentPersonId,
  canHelp,
}: {
  turn: Turn;
  currentPersonId: string;
  canHelp: boolean;
}) {
  const check = useCheckTurnTask(turn.familyId, turn.slug);
  if (turn.tasks.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {turn.currentAssignments.map((assignment) => (
        <div key={assignment.personId} className="rounded-lg border p-3">
          <p className="text-sm font-medium">{assignment.personName}</p>
          <p className="text-xs text-muted-foreground">
            {turn.rotate ? "Responsible this interval" : "Responsible"}
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {turn.tasks.map((task) => {
              const recorded = recordedTaskCheck(turn, task.id, assignment.personId);
              const canCheck = currentPersonId === assignment.personId || canHelp;
              return (
                <li key={`${assignment.personId}-${task.id}`} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={Boolean(recorded?.done)}
                    disabled={!canCheck || check.isPending}
                    aria-label={`Mark ${task.title} done for ${assignment.personName}`}
                    onChange={(event) => {
                      void check.mutateAsync({
                        taskId: task.id,
                        personId: assignment.personId,
                        done: event.target.checked,
                      });
                    }}
                  />
                  <div>
                    <p className="text-sm">{task.title}</p>
                    {recorded?.done ? (
                      <p className="text-xs text-muted-foreground">
                        Checked
                        {recorded.checkedByName ? ` by ${recorded.checkedByName}` : ""}
                        {formatCheckedAt(recorded.checkedAt) ? ` · ${formatCheckedAt(recorded.checkedAt)}` : ""}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {check.error ? <p className="text-sm text-destructive">{check.error.message}</p> : null}
    </div>
  );
}

function ResponsibilityComments({ familyId, turn }: { familyId: string; turn: Turn }) {
  const addComment = useAddTurnComment(familyId, turn.slug);
  const [comment, setComment] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(false);

  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">Comments</h3>
      <div className="flex flex-col gap-3">
        {turn.comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No comments yet.</p>
        ) : (
          turn.comments.map((item) => (
            <article key={item.id} className="rounded-lg border border-border px-3 py-2">
              <p className="text-sm">
                <span className="font-semibold">{item.authorName}</span>{" "}
                <span className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</span>
              </p>
              <p className="text-sm whitespace-pre-wrap">{item.body}</p>
            </article>
          ))
        )}
      </div>
      <form
        className="mt-3 flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void addComment.mutateAsync({ body: comment, notifyEmail }).then(() => {
            setComment("");
            setNotifyEmail(false);
          });
        }}
      >
        <Textarea
          aria-label="Comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Add a comment"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={notifyEmail} onChange={(event) => setNotifyEmail(event.target.checked)} />
          Email the people responsible
        </label>
        {addComment.isError ? <p className="text-sm text-destructive">{addComment.error.message}</p> : null}
        <Button type="submit" disabled={addComment.isPending || !comment.trim()}>
          Add comment
        </Button>
      </form>
    </div>
  );
}

function TurnDetail({
  familyId,
  turn,
  members,
  canEdit,
  canHelp,
  currentPersonId,
  view,
}: {
  familyId: string;
  turn: Turn;
  members: FamilyMember[];
  canEdit: boolean;
  canHelp: boolean;
  currentPersonId: string;
  view: TurnsView;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const update = useUpdateTurn(familyId, turn.slug);
  const remove = useDeleteTurn(familyId, turn.slug);
  const advance = useAdvanceTurn(familyId, turn.slug);
  const skip = useSkipTurn(familyId, turn.slug);
  const goTo = useGotoTurn(familyId, turn.slug);
  const complete = useCompleteTurn(familyId, turn.slug);
  const dismiss = useDismissResponsibilityReminder();
  const slotted = turn.slots.length > 0;
  const rotating = turn.rotate;
  const holder = turn.currentAssignments[0];
  const responsibility = view === "responsibilities";
  const actionError =
    advance.error?.message || skip.error?.message || goTo.error?.message || complete.error?.message;
  const nextLabel = rotating ? "Next" : "Next interval";
  const showHeaderNext = responsibility || slotted || !rotating;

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
              aria-label={editing ? "Close editor" : `Edit ${responsibility ? "responsibility" : "turn"}`}
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? <HiOutlineXMark aria-hidden /> : <HiOutlinePencil aria-hidden />}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-destructive"
              aria-label={`Delete ${responsibility ? "responsibility" : "turn"}`}
              disabled={remove.isPending}
              onClick={() => {
                void remove.mutateAsync().then(() => router.push(viewPath(view)));
              }}
            >
              <HiOutlineTrash aria-hidden />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {turn.reminderActive ? (
          <div className="rounded-lg border border-border bg-muted px-3 py-2 text-sm">
            <p className="font-medium">Reminder: {turn.title}</p>
            <p className="text-muted-foreground">Due {formatDeadline(turn.deadline)}</p>
            <Button
              type="button"
              size="sm"
              className="mt-2"
              disabled={dismiss.isPending}
              onClick={() => void dismiss.mutateAsync({ familyId, turnSlug: turn.slug })}
            >
              Dismiss alert
            </Button>
          </div>
        ) : null}
        {editing ? (
          <TurnForm
            members={members}
            initial={turn}
            pending={update.isPending}
            error={update.isError ? update.error.message : undefined}
            submitLabel={responsibility ? "Save responsibility" : "Save turn"}
            view={view}
            onSubmit={async (input) => {
              await update.mutateAsync(input);
              setEditing(false);
            }}
          />
        ) : null}

        {responsibility ? (
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{turn.priority}</Badge>
            {turn.tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </div>
        ) : null}
        {responsibility ? <p className="text-sm">Deadline: {formatDeadline(turn.deadline)}</p> : null}
        {responsibility ? <p className="text-sm">Reminder: {reminderLabel(turn.reminderBeforeMinutes)}</p> : null}

        {showHeaderNext ? (
          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={advance.isPending} onClick={() => void advance.mutateAsync()}>
              {nextLabel}
            </Button>
          </div>
        ) : null}

        {!rotating ? (
          <p className="text-sm text-muted-foreground">
            The same people stay responsible. Record whether the tasks were done for this interval.
          </p>
        ) : null}

        {responsibility ? (
          <ResponsibilityTasks turn={turn} currentPersonId={currentPersonId} canHelp={canHelp} />
        ) : (
          <ul className="flex flex-col gap-2">
            {turn.currentAssignments.map((assignment, index) => {
              const recorded = recordedCompletion(turn, assignment);
              const canCheck = slotted && currentPersonId !== assignment.personId;
              const showRowAdvance = rotating && !slotted;
              return (
                <li key={`${assignment.slotId ?? "turn"}-${assignment.personId}-${index}`} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      {assignment.slotName ? (
                        <p className="text-sm font-medium">{assignment.slotName}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">{rotating ? "Current" : "Assigned"}</p>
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
                    {showRowAdvance ? (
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
        )}

        {responsibility && turn.tasks.length === 0
          ? turn.currentAssignments.map((assignment) => {
              const recorded = recordedCompletion(turn, assignment);
              return (
                <div key={assignment.personId} className="rounded-lg border p-3">
                  <p className="text-sm font-medium">{assignment.personName}</p>
                  {turn.trackCompletion ? (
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
                </div>
              );
            })
          : null}

        {responsibility && rotating ? (
          <TurnGotoForm
            participants={turn.participants}
            holderPersonId={holder?.personId ?? ""}
            pending={goTo.isPending}
            onGoto={async (personId) => {
              await goTo.mutateAsync(personId);
            }}
          />
        ) : null}

        {rotating && !slotted && !responsibility ? (
          <TurnGotoForm
            participants={turn.participants}
            holderPersonId={holder?.personId ?? ""}
            pending={goTo.isPending}
            onGoto={async (personId) => {
              await goTo.mutateAsync(personId);
            }}
          />
        ) : null}

        {responsibility ? <ResponsibilityComments familyId={familyId} turn={turn} /> : null}

        {actionError ? <p className="text-sm text-destructive">{actionError}</p> : null}
      </CardContent>
    </>
  );
}

export function TurnsPanel({ turnSlug, view = "turns" }: { turnSlug?: string; view?: TurnsView }) {
  const router = useRouter();
  const families = useFamilies();
  const defaultFamily = families.data?.find((family) => family.default) ?? families.data?.[0] ?? null;
  const familyId = defaultFamily?.id ?? "";
  const members = useFamilyMembers(familyId);
  const me = useMe();
  const kind = viewKind(view);
  const turns = useTurns(familyId, kind);
  const selected = useTurn(familyId, turnSlug);
  const create = useCreateTurn(familyId);
  const [createOpen, setCreateOpen] = useState(false);
  const currentMember = members.data?.find((member) => member.personId === me.data?.person.id);
  const editor = Boolean(currentMember && canManageFamilyMembers(currentMember));
  const responsibility = view === "responsibilities";
  const canCreate = responsibility || editor;

  const selectedTurn = selected.data;
  const list = useMemo(() => turns.data ?? [], [turns.data]);
  const canEditSelected = Boolean(
    selectedTurn && (editor || (responsibility && selectedTurn.createdByPersonId === me.data?.person.id)),
  );

  useEffect(() => {
    if (selectedTurn && selectedTurn.kind !== kind) {
      router.replace(itemPath(selectedTurn));
    }
  }, [kind, router, selectedTurn]);

  if (families.isLoading || members.isLoading || me.isLoading || turns.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading {responsibility ? "responsibilities" : "turns"}…</p>;
  }
  if (!defaultFamily) {
    return (
      <p className="text-sm text-muted-foreground">
        Create a family to use {responsibility ? "responsibilities" : "turns"}.
      </p>
    );
  }
  if (turns.isError) {
    return (
      <p className="text-sm text-destructive">
        {responsibility ? "Responsibilities" : "Turns"} could not be loaded.
      </p>
    );
  }
  if (turnSlug && selected.isError) {
    return (
      <p className="text-sm text-destructive">
        {responsibility ? "Responsibility" : "Turn"} could not be loaded.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {responsibility
            ? `Responsibilities for ${defaultFamily.name}.`
            : `Rotations for ${defaultFamily.name}.`}
        </p>
        {canCreate ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <HiOutlinePlus aria-hidden />
            {responsibility ? "Add responsibility" : "Add turn"}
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
            <DialogTitle>{responsibility ? "Add responsibility" : "Add turn"}</DialogTitle>
            <DialogDescription>
              {responsibility
                ? "Give someone a responsibility, add the tasks to finish, and let them check each task off."
                : "Build a rotation for prayer, Family Home Evening, or any other family turn."}
            </DialogDescription>
          </DialogHeader>
          <TurnForm
            key={createOpen ? "open" : "closed"}
            members={members.data ?? []}
            pending={create.isPending}
            error={create.isError ? create.error.message : undefined}
            submitLabel={responsibility ? "Create responsibility" : "Create turn"}
            view={view}
            onSubmit={async (input) => {
              const result = await create.mutateAsync(input);
              setCreateOpen(false);
              router.push(viewPath(view, result.turn.slug));
            }}
          />
        </DialogContent>
      </Dialog>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{responsibility ? "Responsibilities" : "Turns"}</CardTitle>
            <CardDescription>
              {responsibility
                ? "Select a responsibility to check off tasks."
                : "Select a turn to see whose turn it is."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ItemGroup>
              {list.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {responsibility ? "No responsibilities yet." : "No turns yet."}
                </p>
              ) : null}
              {list.map((turn) => {
                const active = turn.slug === turnSlug;
                const holder = turn.currentAssignments[0]?.personName;
                return (
                  <Item key={turn.id} asChild variant={active ? "muted" : "outline"} size="sm">
                    <Link href={viewPath(view, turn.slug)}>
                      <ItemContent>
                        <ItemTitle>{turn.title}</ItemTitle>
                        <ItemDescription>
                          {intervalLabel(turn)}
                          {turn.rotate ? (holder ? ` · ${holder}` : "") : holder ? ` · ${holder}` : ""}
                          {turn.deadline ? ` · ${formatDeadline(turn.deadline)}` : ""}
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
                <CardTitle>{responsibility ? "Responsibility" : "Turn"}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  {responsibility
                    ? "Select a responsibility, or add a new one."
                    : "Select a turn, or add a new one."}
                </p>
              </CardContent>
            </>
          ) : selectedTurn && selectedTurn.kind === kind ? (
            <TurnDetail
              key={selectedTurn.id}
              familyId={familyId}
              turn={selectedTurn}
              members={members.data ?? []}
              canEdit={canEditSelected}
              canHelp={editor}
              currentPersonId={me.data?.person.id ?? ""}
              view={view}
            />
          ) : (
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Loading {responsibility ? "responsibility" : "turn"}…
              </p>
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
