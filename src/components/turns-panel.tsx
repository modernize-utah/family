"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HiOutlineArrowRight, HiOutlinePencil, HiOutlinePlus, HiOutlineTrash, HiOutlineXMark } from "react-icons/hi2";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { PillInput } from "@/components/ui/pill-input";
import { Textarea } from "@/components/ui/textarea";
import {
  draftsFromTasks,
  ResponsibilityTaskFields,
  tasksFromDrafts,
  type DraftTask,
} from "@/components/responsibility-task-fields";
import {
  useAddTurnComment,
  useAdvanceTurn,
  useCheckTurnChecklistItem,
  useCheckTurnTask,
  useCompleteTurn,
  useReviewTurnTask,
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
import { participantPillLabel } from "@/lib/participant-label";
import { nextMatchingDate, reminderOptionsFor } from "@/lib/responsibility-schedule";
import { personFullName } from "@/lib/slug";
import { canManageFamilyMembers } from "@/server/family/constants";
import {
  DAILY_WHEN_LABELS,
  INTERVAL_LABELS,
  MONTH_LABELS,
  RESPONSIBILITY_INTERVALS,
  RESPONSIBILITY_PRIORITIES,
  TURN_INTERVALS,
  WEEKDAY_LABELS,
  intervalDisplay,
  type TurnKind,
} from "@/server/turns/constants";
import type { Turn, TurnInput } from "@/server/turns/types";
import type { FamilyMember } from "@/server/family/types";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

type TurnsView = "turns" | "responsibilities";

function memberName(member: FamilyMember) {
  return member.person.displayName || personFullName(member.person) || "Family member";
}

function personFirstName(personName: string, members: FamilyMember[], personId: string) {
  const givenName = members.find((member) => member.personId === personId)?.person.givenName?.trim();
  if (givenName) {
    return givenName;
  }
  return personName.trim().split(/\s+/)[0] || personName;
}

function taskHasDetails(task: Turn["tasks"][number]) {
  return Boolean(task.instructions.trim()) || task.checklist.length > 0;
}

function intervalLabel(turn: Turn) {
  return intervalDisplay(turn.interval, turn.intervalLabel);
}

function whenLabel(turn: Turn): string {
  if (turn.whenValue == null) {
    return "";
  }
  if (turn.interval === "daily") {
    return DAILY_WHEN_LABELS[turn.whenValue] ?? "";
  }
  if (turn.interval === "weekly") {
    return WEEKDAY_LABELS[turn.whenValue] ?? "";
  }
  if (turn.interval === "monthly") {
    return `Day ${turn.whenValue}`;
  }
  if (turn.interval === "yearly") {
    return MONTH_LABELS[turn.whenValue - 1] ?? "";
  }
  return "";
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

function toDateInput(value: string | null): string {
  if (!value) {
    return "";
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatGoal(value: string | null): string {
  if (!value) {
    return "No goal";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "No goal" : date.toLocaleDateString();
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
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const startingInterval = initial?.interval ?? "weekly";
  const startingWhen =
    initial?.whenValue != null
      ? String(initial.whenValue)
      : initial?.weekday != null
        ? String(initial.weekday)
        : initial
          ? ""
          : String(new Date().getDay());
  const [interval, setInterval] = useState(startingInterval);
  const [customInterval, setCustomInterval] = useState(initial?.intervalLabel ?? "");
  const [whenValue, setWhenValue] = useState(startingWhen);
  const [nextDate, setNextDate] = useState(
    initial?.nextDate ??
      nextMatchingDate({
        interval: startingInterval,
        whenValue: startingWhen === "" ? null : Number(startingWhen),
        timeZone,
      }) ??
      "",
  );
  const [trackIfDone, setTrackIfDone] = useState(initial?.trackIfDone ?? responsibility);
  const [requiresCheck, setRequiresCheck] = useState(initial?.requiresCheck ?? false);
  const [trackCompletion, setTrackCompletion] = useState(initial?.trackCompletion ?? false);
  const [rotate, setRotate] = useState(initial?.rotate ?? true);
  const [participantPersonIds, setParticipantPersonIds] = useState(
    initial?.participants.map((participant) => participant.personId) ?? [],
  );
  const [tasks, setTasks] = useState<DraftTask[]>(initial?.tasks ? draftsFromTasks(initial.tasks) : []);
  const [deadline, setDeadline] = useState(toDateInput(initial?.deadline ?? null));
  const [priority, setPriority] = useState(initial?.priority ?? "Normal");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [reminderBeforeMinutes, setReminderBeforeMinutes] = useState(
    initial?.reminderBeforeMinutes != null ? String(initial.reminderBeforeMinutes) : "",
  );
  const reminderOptions = reminderOptionsFor({
    interval,
    whenValue: whenValue === "" ? null : Number(whenValue),
    nextDate: nextDate || null,
    deadline: deadline || null,
  });

  function defaultWhenValue(nextInterval: string): string {
    const now = new Date();
    if (nextInterval === "daily") {
      return "0";
    }
    if (nextInterval === "weekly" || nextInterval === "other") {
      return String(now.getDay());
    }
    if (nextInterval === "monthly") {
      return String(now.getDate());
    }
    if (nextInterval === "yearly") {
      return String(now.getMonth() + 1);
    }
    return "";
  }

  function applySchedule(nextInterval: string, nextWhen: string) {
    const resolvedWhen = nextWhen || (nextInterval === "once" ? "" : defaultWhenValue(nextInterval));
    setInterval(nextInterval as Turn["interval"]);
    setWhenValue(resolvedWhen);
    setReminderBeforeMinutes("");
    if (nextInterval === "once") {
      setNextDate("");
      return;
    }
    const filled = nextMatchingDate({
      interval: nextInterval,
      whenValue: resolvedWhen === "" ? null : Number(resolvedWhen),
      timeZone,
    });
    setNextDate(filled ?? "");
    setDeadline("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const when = whenValue === "" ? null : Number(whenValue);
    await onSubmit({
      title,
      description: responsibility ? "" : description,
      interval,
      intervalLabel: customInterval,
      weekday: interval === "weekly" ? when : null,
      whenValue: responsibility ? when : interval === "weekly" ? when : null,
      nextDate: interval === "once" ? null : nextDate || null,
      trackCompletion: responsibility ? trackIfDone || requiresCheck : trackCompletion,
      trackIfDone: responsibility ? trackIfDone : trackCompletion,
      requiresCheck: responsibility ? requiresCheck : false,
      kind: viewKind(view),
      rotate: responsibility ? rotate : true,
      participantPersonIds,
      slotNames: [],
      tasks: responsibility ? tasksFromDrafts(tasks) : [],
      deadline: responsibility && interval === "once" ? deadline || null : null,
      timeZone,
      priority: responsibility ? priority : "Normal",
      tags: responsibility
        ? tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean)
        : [],
      reminderBeforeMinutes: responsibility && reminderBeforeMinutes ? Number(reminderBeforeMinutes) : null,
    });
  }

  const intervalOptions = responsibility ? RESPONSIBILITY_INTERVALS : TURN_INTERVALS.filter((value) => value !== "once");
  const participantOptions = members.map((member) => ({
    value: member.personId,
    label: responsibility ? participantPillLabel(member) : memberName(member),
  }));

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void handleSubmit(event)}>
      <div className={`grid gap-3 ${responsibility ? "sm:grid-cols-[1fr_10rem]" : ""}`}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-title">Title</Label>
          <Input id="turn-title" value={title} onChange={(event) => setTitle(event.target.value)} required />
        </div>
        {responsibility ? (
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
        ) : null}
      </div>
      {responsibility ? null : (
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-description">Description</Label>
          <Textarea
            id="turn-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      )}
      {responsibility ? <ResponsibilityTaskFields tasks={tasks} onChange={setTasks} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-interval">Interval</Label>
          <select
            id="turn-interval"
            className={selectClass}
            value={interval}
            onChange={(event) => applySchedule(event.target.value, "")}
          >
            {intervalOptions.map((value) => (
              <option key={value} value={value}>
                {INTERVAL_LABELS[value]}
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
        {interval === "once" ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <Label htmlFor="turn-deadline">Goal</Label>
            <Input
              id="turn-deadline"
              type="date"
              value={deadline}
              onChange={(event) => {
                setDeadline(event.target.value);
                if (!event.target.value) {
                  setReminderBeforeMinutes("");
                }
              }}
            />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="turn-when">When</Label>
              {interval === "monthly" ? (
                <Input
                  id="turn-when"
                  type="number"
                  min={1}
                  max={31}
                  value={whenValue}
                  onChange={(event) => applySchedule(interval, event.target.value)}
                  required={responsibility}
                />
              ) : (
                <select
                  id="turn-when"
                  className={selectClass}
                  value={whenValue}
                  onChange={(event) => applySchedule(interval, event.target.value)}
                  required={responsibility}
                >
                  <option value="">Choose</option>
                  {interval === "daily"
                    ? DAILY_WHEN_LABELS.map((label, index) => (
                        <option key={label} value={index}>
                          {label}
                        </option>
                      ))
                    : null}
                  {interval === "weekly" || interval === "other"
                    ? WEEKDAY_LABELS.map((label, index) => (
                        <option key={label} value={index}>
                          {label}
                        </option>
                      ))
                    : null}
                  {interval === "yearly"
                    ? MONTH_LABELS.map((label, index) => (
                        <option key={label} value={index + 1}>
                          {label}
                        </option>
                      ))
                    : null}
                </select>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="turn-next-date">Next date</Label>
              <Input
                id="turn-next-date"
                type="date"
                value={nextDate}
                onChange={(event) => setNextDate(event.target.value)}
              />
            </div>
          </>
        )}
      </div>
      {responsibility ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="turn-reminder">Reminder</Label>
          <select
            id="turn-reminder"
            className={selectClass}
            value={reminderOptions.some((option) => String(option.minutes) === reminderBeforeMinutes) ? reminderBeforeMinutes : ""}
            disabled={reminderOptions.length === 0}
            onChange={(event) => setReminderBeforeMinutes(event.target.value)}
          >
            <option value="">None</option>
            {reminderOptions.map((option) => (
              <option key={option.minutes} value={option.minutes}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="turn-participants">Participants</Label>
        <PillInput
          id="turn-participants"
          options={participantOptions}
          value={participantPersonIds}
          onChange={setParticipantPersonIds}
          placeholder="Add person"
        />
      </div>
      {responsibility ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="turn-tags">Tags</Label>
            <Input
              id="turn-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="chores, kitchen"
            />
          </div>
          <label className="flex items-center gap-2 self-end text-sm">
            <input type="checkbox" checked={rotate} onChange={(event) => setRotate(event.target.checked)} />
            Rotate who is responsible each interval
          </label>
        </div>
      ) : null}
      {responsibility && !rotate ? (
        <p className="text-sm text-muted-foreground">
          Keep the same people responsible and record whether the tasks were done for this interval.
        </p>
      ) : null}
      {responsibility && rotate && tasksFromDrafts(tasks).length > 1 ? (
        <p className="text-sm text-muted-foreground">
          Each participant takes a task in order. Next interval, each person moves to the next task.
        </p>
      ) : null}
      {responsibility ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={trackIfDone} onChange={(event) => setTrackIfDone(event.target.checked)} />
            Track if Done
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={requiresCheck}
              onChange={(event) => setRequiresCheck(event.target.checked)}
            />
            Requires Check
          </label>
        </div>
      ) : (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={trackCompletion}
            onChange={(event) => setTrackCompletion(event.target.checked)}
          />
          Track whether the current turn was done, the date, and who checked it
        </label>
      )}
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

function assignedTasksFor(turn: Turn, personId: string) {
  const taskIds = turn.currentAssignments
    .filter((assignment) => assignment.personId === personId && assignment.taskId)
    .map((assignment) => assignment.taskId);
  if (taskIds.length === 0) {
    return turn.tasks;
  }
  return turn.tasks.filter((task) => taskIds.includes(task.id));
}

function responsibilityTaskCards(turn: Turn) {
  const cards: Array<{ personId: string; personName: string; task: Turn["tasks"][number] }> = [];
  const seen = new Set<string>();
  for (const assignment of turn.currentAssignments) {
    const tasks = assignment.taskId
      ? turn.tasks.filter((task) => task.id === assignment.taskId)
      : assignedTasksFor(turn, assignment.personId);
    for (const task of tasks) {
      const key = `${assignment.personId}-${task.id}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      cards.push({ personId: assignment.personId, personName: assignment.personName, task });
    }
  }
  return cards;
}

function currentHolderNames(turn: Turn) {
  return [...new Set(turn.currentAssignments.map((assignment) => assignment.personName))].join(", ");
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

function checklistItemChecked(turn: Turn, itemId: string, personId: string) {
  return turn.checklistChecks.find(
    (item) => item.itemId === itemId && item.roundNumber === turn.roundNumber && item.personId === personId && item.done,
  );
}

function checklistOverrideKey(personId: string, itemId: string) {
  return `${personId}:${itemId}`;
}

function checklistItemDone(
  turn: Turn,
  itemId: string,
  personId: string,
  optimistic: Record<string, boolean>,
) {
  const key = checklistOverrideKey(personId, itemId);
  if (Object.prototype.hasOwnProperty.call(optimistic, key)) {
    return optimistic[key];
  }
  return Boolean(checklistItemChecked(turn, itemId, personId));
}

function taskChecklistComplete(
  turn: Turn,
  task: Turn["tasks"][number],
  personId: string,
  optimistic: Record<string, boolean> = {},
) {
  return task.checklist.every((item) => checklistItemDone(turn, item.id, personId, optimistic));
}

function ResponsibilityTasks({
  turn,
  members,
  currentPersonId,
  canHelp,
}: {
  turn: Turn;
  members: FamilyMember[];
  currentPersonId: string;
  canHelp: boolean;
}) {
  const check = useCheckTurnTask(turn.familyId, turn.slug);
  const checklist = useCheckTurnChecklistItem(turn.familyId, turn.slug);
  const review = useReviewTurnTask(turn.familyId, turn.slug);
  const [openCard, setOpenCard] = useState<{ personId: string; taskId: string } | null>(null);
  const [reviewCard, setReviewCard] = useState<{ personId: string; taskId: string } | null>(null);
  const [reviewChecks, setReviewChecks] = useState<Record<string, boolean>>({});
  const [optimisticChecklist, setOptimisticChecklist] = useState<Record<string, boolean>>({});
  if (turn.tasks.length === 0) {
    return null;
  }

  const cards = responsibilityTaskCards(turn);
  const openTask = openCard ? cards.find((card) => card.personId === openCard.personId && card.task.id === openCard.taskId) : null;
  const reviewing = reviewCard
    ? cards.find((card) => card.personId === reviewCard.personId && card.task.id === reviewCard.taskId)
    : null;
  const openFirstName = openTask ? personFirstName(openTask.personName, members, openTask.personId) : "";
  const reviewFirstName = reviewing ? personFirstName(reviewing.personName, members, reviewing.personId) : "";
  const openAssignee = openTask ? currentPersonId === openTask.personId : false;
  const openCanCheckItems = Boolean(openTask && (openAssignee || canHelp));
  const openRecorded = openTask ? recordedTaskCheck(turn, openTask.task.id, openTask.personId) : undefined;
  const openCanMarkDone = Boolean(openTask && turn.trackIfDone && (openAssignee || canHelp));
  const openChecklistReady = openTask
    ? taskChecklistComplete(turn, openTask.task, openTask.personId, optimisticChecklist)
    : false;
  const reviewCheckedIds = reviewing
    ? reviewing.task.checklist.filter((item) => reviewChecks[item.id]).map((item) => item.id)
    : [];
  const reviewAllChecked = reviewing ? reviewing.task.checklist.every((item) => Boolean(reviewChecks[item.id])) : false;

  function setChecklistItem(personId: string, itemId: string, done: boolean) {
    const key = checklistOverrideKey(personId, itemId);
    setOptimisticChecklist((current) => ({ ...current, [key]: done }));
    void checklist.mutateAsync({ itemId, personId, done }).catch(() => {
      setOptimisticChecklist((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {cards.map((card) => {
        const recorded = recordedTaskCheck(turn, card.task.id, card.personId);
        const assignee = currentPersonId === card.personId;
        const checker = currentPersonId !== card.personId;
        const canMarkDone = turn.trackIfDone && (assignee || canHelp);
        const canVerify = turn.requiresCheck && checker;
        const checklistReady = taskChecklistComplete(turn, card.task, card.personId, optimisticChecklist);
        const firstName = personFirstName(card.personName, members, card.personId);
        const hasDetails = taskHasDetails(card.task);
        return (
          <div
            key={`${card.personId}-${card.task.id}`}
            className={`rounded-lg border px-3 py-2 ${hasDetails ? "cursor-pointer" : ""}`}
            onClick={() => {
              if (hasDetails) {
                setOpenCard({ personId: card.personId, taskId: card.task.id });
              }
            }}
          >
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <span>{firstName}</span>
              <HiOutlineArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{card.task.title}</span>
            </p>
            <div
              className="mt-1.5 flex flex-wrap items-center gap-2"
              onClick={(event) => event.stopPropagation()}
            >
              {turn.trackIfDone ? (
                <Button
                  type="button"
                  size="sm"
                  variant={recorded?.done ? "outline" : "default"}
                  disabled={!canMarkDone || check.isPending || (!recorded?.done && !checklistReady)}
                  onClick={() => {
                    void check.mutateAsync({
                      taskId: card.task.id,
                      personId: card.personId,
                      done: !recorded?.done,
                    });
                  }}
                >
                  {recorded?.done ? "Undo" : "Ready for Check"}
                </Button>
              ) : null}
              {turn.requiresCheck ? (
                <Button
                  type="button"
                  size="sm"
                  variant={recorded?.verified ? "outline" : "default"}
                  disabled={!canVerify || review.isPending}
                  onClick={() => {
                    setOpenCard(null);
                    setReviewChecks({});
                    setReviewCard({ personId: card.personId, taskId: card.task.id });
                  }}
                >
                  Check
                </Button>
              ) : null}
            </div>
            {recorded?.done || recorded?.verified ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {recorded?.verified
                  ? `Checked${recorded.verifiedByName ? ` by ${recorded.verifiedByName}` : ""}`
                  : "Ready for check"}
              </p>
            ) : null}
          </div>
        );
      })}
      {check.error ? <p className="text-sm text-destructive">{check.error.message}</p> : null}
      {checklist.error ? <p className="text-sm text-destructive">{checklist.error.message}</p> : null}
      {review.error ? <p className="text-sm text-destructive">{review.error.message}</p> : null}
      <Dialog
        open={Boolean(openTask)}
        onOpenChange={(open) => {
          if (!open) {
            setOpenCard(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-1.5">
              <span>{openFirstName}</span>
              <HiOutlineArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{openTask?.task.title}</span>
            </DialogTitle>
            <DialogDescription>
              {openTask?.task.instructions.trim() && openTask.task.checklist.length > 0
                ? "Instructions and checklist for this task."
                : openTask?.task.instructions.trim()
                  ? "Instructions for this task."
                  : "Checklist for this task."}
            </DialogDescription>
          </DialogHeader>
          {openTask?.task.instructions.trim() ? (
            <p className="text-sm whitespace-pre-wrap">{openTask.task.instructions}</p>
          ) : null}
          {openTask && openTask.task.checklist.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1.5">
              {openTask.task.checklist.map((item) => {
                const itemDone = checklistItemDone(turn, item.id, openTask.personId, optimisticChecklist);
                return (
                  <li key={item.id}>
                    <label className={`flex items-start gap-2 ${openCanCheckItems ? "cursor-pointer" : ""}`}>
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={itemDone}
                        disabled={!openCanCheckItems}
                        aria-label={`Check ${item.title} for ${openTask.task.title}`}
                        onChange={(event) => {
                          setChecklistItem(openTask.personId, item.id, event.target.checked);
                        }}
                      />
                      <span className="text-sm">{item.title}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <DialogFooter className="mt-4">
            {turn.trackIfDone && openTask ? (
              <Button
                type="button"
                size="sm"
                variant={openRecorded?.done ? "outline" : "default"}
                disabled={!openCanMarkDone || check.isPending || (!openRecorded?.done && !openChecklistReady)}
                onClick={() => {
                  void check.mutateAsync({
                    taskId: openTask.task.id,
                    personId: openTask.personId,
                    done: !openRecorded?.done,
                  });
                  if (!openRecorded?.done) {
                    setOpenCard(null);
                  }
                }}
              >
                {openRecorded?.done ? "Undo" : "Ready for Check"}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="outline" onClick={() => setOpenCard(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(reviewing)}
        onOpenChange={(open) => {
          if (!open) {
            setReviewCard(null);
            setReviewChecks({});
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-1.5">
              <span>{reviewFirstName}</span>
              <HiOutlineArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{reviewing?.task.title}</span>
            </DialogTitle>
            <DialogDescription>Check off each item that looks right.</DialogDescription>
          </DialogHeader>
          {reviewing && reviewing.task.checklist.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {reviewing.task.checklist.map((item) => (
                <li key={item.id}>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={Boolean(reviewChecks[item.id])}
                      aria-label={`Review ${item.title} for ${reviewing.task.title}`}
                      onChange={(event) => {
                        setReviewChecks((current) => ({ ...current, [item.id]: event.target.checked }));
                      }}
                    />
                    <span className="text-sm">{item.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">This task has no checklist items.</p>
          )}
          <DialogFooter className="mt-4">
            {reviewing && reviewAllChecked ? (
              <Button
                type="button"
                size="sm"
                disabled={review.isPending}
                onClick={() => {
                  void review
                    .mutateAsync({
                      taskId: reviewing.task.id,
                      personId: reviewing.personId,
                      checkedItemIds: reviewCheckedIds,
                      approved: true,
                    })
                    .then(() => {
                      setReviewCard(null);
                      setReviewChecks({});
                    });
                }}
              >
                Approved
              </Button>
            ) : null}
            {reviewing && reviewing.task.checklist.length > 0 && !reviewAllChecked ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={review.isPending}
                onClick={() => {
                  const unchecked = reviewing.task.checklist.filter((item) => !reviewChecks[item.id]);
                  setOptimisticChecklist((current) => {
                    const next = { ...current };
                    for (const item of unchecked) {
                      next[checklistOverrideKey(reviewing.personId, item.id)] = false;
                    }
                    return next;
                  });
                  void review
                    .mutateAsync({
                      taskId: reviewing.task.id,
                      personId: reviewing.personId,
                      checkedItemIds: reviewCheckedIds,
                      approved: false,
                    })
                    .then(() => {
                      setReviewCard(null);
                      setReviewChecks({});
                    });
                }}
              >
                Fix Issues
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setReviewCard(null);
                setReviewChecks({});
              }}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
        {!responsibility && turn.description ? <CardDescription>{turn.description}</CardDescription> : null}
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
      <CardContent className={`flex flex-col ${responsibility ? "gap-3" : "gap-4"}`}>
        {turn.reminderActive ? (
          <div className="rounded-lg border border-border bg-muted px-3 py-2 text-sm">
            <p className="font-medium">Reminder: {turn.title}</p>
            <p className="text-muted-foreground">
              Due {turn.interval === "once" ? formatGoal(turn.deadline) : turn.nextDate || "soon"}
            </p>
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{turn.priority}</Badge>
                {turn.tags.map((tag) => (
                  <Badge key={tag} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                {intervalLabel(turn)}
                {whenLabel(turn) ? ` · ${whenLabel(turn)}` : ""}
                {turn.interval === "once"
                  ? ` · Goal: ${formatGoal(turn.deadline)}`
                  : turn.nextDate
                    ? ` · Next date: ${turn.nextDate}`
                    : ""}
                {` · Reminder: ${reminderLabel(turn.reminderBeforeMinutes)}`}
              </p>
            </div>
            {showHeaderNext ? (
              <Button type="button" size="sm" disabled={advance.isPending} onClick={() => void advance.mutateAsync()}>
                {nextLabel}
              </Button>
            ) : null}
          </div>
        ) : null}

        {showHeaderNext && !responsibility ? (
          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={advance.isPending} onClick={() => void advance.mutateAsync()}>
              {nextLabel}
            </Button>
          </div>
        ) : null}

        {responsibility ? (
          <ResponsibilityTasks
            turn={turn}
            members={members}
            currentPersonId={currentPersonId}
            canHelp={canHelp}
          />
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
              const assignee = currentPersonId === assignment.personId;
              return (
                <div key={assignment.personId} className="rounded-lg border px-3 py-2">
                  <p className="text-sm font-medium">{personFirstName(assignment.personName, members, assignment.personId)}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {turn.trackIfDone ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={complete.isPending || (!assignee && !canHelp)}
                        onClick={() => {
                          void complete.mutateAsync({
                            personId: assignment.personId,
                            done: !recorded?.done,
                          });
                        }}
                      >
                        {recorded?.done ? "Undo" : "Ready for Check"}
                      </Button>
                    ) : null}
                    {turn.requiresCheck ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={complete.isPending || assignee}
                        onClick={() => {
                          void complete.mutateAsync({
                            personId: assignment.personId,
                            done: true,
                            verified: true,
                          });
                        }}
                      >
                        Check
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })
          : null}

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
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{responsibility ? "Add responsibility" : "Add turn"}</DialogTitle>
            <DialogDescription>
              {responsibility
                ? "Give someone a responsibility, add tasks with instructions or a checklist, and track when they are done."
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
                const holder = currentHolderNames(turn);
                return (
                  <Item key={turn.id} asChild variant={active ? "muted" : "outline"} size="sm">
                    <Link href={viewPath(view, turn.slug)}>
                      <ItemContent>
                        <ItemTitle>{turn.title}</ItemTitle>
                        <ItemDescription>
                          {intervalLabel(turn)}
                          {turn.rotate ? (holder ? ` · ${holder}` : "") : holder ? ` · ${holder}` : ""}
                          {turn.interval === "once" && turn.deadline ? ` · ${formatGoal(turn.deadline)}` : ""}
                          {turn.interval !== "once" && turn.nextDate ? ` · ${turn.nextDate}` : ""}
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
