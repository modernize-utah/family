"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HiOutlinePlus } from "react-icons/hi2";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useAddAssignmentComment,
  useAssignment,
  useAssignments,
  useCreateAssignment,
  useDismissAssignmentReminder,
  useSetAssignmentStatus,
  useUpdateAssignment,
} from "@/hooks/use-assignments";
import { useFamilies, useFamily, useFamilyMembers } from "@/hooks/use-families";
import { useMe } from "@/hooks/use-me";
import { personFullName } from "@/lib/slug";
import {
  ASSIGNMENT_PRIORITIES,
  ASSIGNMENT_STATUSES,
  ASSIGNMENT_TYPES,
  RECURRENCE_CADENCES,
  WEEKDAY_LABELS,
} from "@/server/assignments/constants";
import type { Assignment, AssignmentInput } from "@/server/assignments/types";
import type { FamilyMember } from "@/server/family/types";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

function memberName(member: FamilyMember) {
  return member.person.displayName || personFullName(member.person) || "Family member";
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

function AssignmentForm({
  members,
  currentPersonId,
  initial,
  pending,
  error,
  submitLabel,
  onSubmit,
}: {
  members: FamilyMember[];
  currentPersonId: string;
  initial?: Assignment;
  pending: boolean;
  error?: string;
  submitLabel: string;
  onSubmit: (input: AssignmentInput) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [deadline, setDeadline] = useState(toLocalInput(initial?.deadline ?? null));
  const [assignedToPersonId, setAssignedToPersonId] = useState(initial?.assignedToPersonId ?? currentPersonId);
  const [type, setType] = useState<string>(initial?.type ?? "action");
  const [priority, setPriority] = useState<string>(initial?.priority ?? "Normal");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [recurring, setRecurring] = useState(initial?.recurring ?? false);
  const [recurrenceCadence, setRecurrenceCadence] = useState<string>(initial?.recurrenceCadence || "weekly");
  const [recurrenceWeekday, setRecurrenceWeekday] = useState(String(initial?.recurrenceWeekday ?? 2));
  const [recurrenceTime, setRecurrenceTime] = useState(initial?.recurrenceTime || "20:00");
  const [reminderBeforeMinutes, setReminderBeforeMinutes] = useState(
    initial?.reminderBeforeMinutes != null ? String(initial.reminderBeforeMinutes) : "",
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSubmit({
      title,
      description,
      deadline: fromLocalInput(deadline),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      assignedToPersonId,
      type,
      priority,
      tags: tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      recurring,
      recurrenceCadence: recurring ? recurrenceCadence : "",
      recurrenceWeekday: recurring && recurrenceCadence === "weekly" ? Number(recurrenceWeekday) : null,
      recurrenceTime: recurring ? recurrenceTime : "",
      reminderBeforeMinutes: deadline && reminderBeforeMinutes ? Number(reminderBeforeMinutes) : null,
    });
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void handleSubmit(event)}>
      <div className="flex flex-col gap-1">
        <Label htmlFor="assignment-title">Title</Label>
        <Input id="assignment-title" value={title} onChange={(event) => setTitle(event.target.value)} required />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="assignment-description">Description</Label>
        <Textarea
          id="assignment-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="assignment-assignee">Assigned to</Label>
        <select
          id="assignment-assignee"
          className={selectClass}
          value={assignedToPersonId}
          onChange={(event) => setAssignedToPersonId(event.target.value)}
        >
          {members.map((member) => (
            <option key={member.personId} value={member.personId}>
              {memberName(member)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="assignment-type">Type</Label>
          <select id="assignment-type" className={selectClass} value={type} onChange={(event) => setType(event.target.value)}>
            {ASSIGNMENT_TYPES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="assignment-priority">Priority</Label>
          <select
            id="assignment-priority"
            className={selectClass}
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          >
            {ASSIGNMENT_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="assignment-deadline">Deadline (optional)</Label>
        <div className="flex gap-2">
          <Input
            id="assignment-deadline"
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
        <Label htmlFor="assignment-tags">Tags</Label>
        <Input
          id="assignment-tags"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          placeholder="chores, kitchen"
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={recurring} onChange={(event) => setRecurring(event.target.checked)} />
        Recurring assignment
      </label>
      {recurring ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="assignment-cadence">Repeats</Label>
            <select
              id="assignment-cadence"
              className={selectClass}
              value={recurrenceCadence}
              onChange={(event) => setRecurrenceCadence(event.target.value)}
            >
              {RECURRENCE_CADENCES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          {recurrenceCadence === "weekly" ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="assignment-weekday">Weekday</Label>
              <select
                id="assignment-weekday"
                className={selectClass}
                value={recurrenceWeekday}
                onChange={(event) => setRecurrenceWeekday(event.target.value)}
              >
                {WEEKDAY_LABELS.map((label, index) => (
                  <option key={label} value={index}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="flex flex-col gap-1">
            <Label htmlFor="assignment-time">Time</Label>
            <Input
              id="assignment-time"
              type="time"
              value={recurrenceTime}
              onChange={(event) => setRecurrenceTime(event.target.value)}
            />
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="assignment-reminder">Reminder</Label>
        <select
          id="assignment-reminder"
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
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}

function AssignmentDetail({
  familyId,
  assignment,
  currentPersonId,
  members,
}: {
  familyId: string;
  assignment: Assignment;
  currentPersonId: string;
  members: FamilyMember[];
}) {
  const update = useUpdateAssignment(familyId, assignment.id);
  const setStatus = useSetAssignmentStatus(familyId, assignment.id);
  const addComment = useAddAssignmentComment(familyId, assignment.id);
  const dismiss = useDismissAssignmentReminder();
  const [comment, setComment] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [editing, setEditing] = useState(false);
  const canEdit = assignment.assignedByPersonId === currentPersonId;

  return (
    <div className="flex flex-col gap-4">
      {assignment.reminderActive ? (
        <div className="rounded-lg border border-border bg-muted px-3 py-2 text-sm">
          <p className="font-medium">Reminder: {assignment.title}</p>
          <p className="text-muted-foreground">Due {formatDeadline(assignment.deadline)}</p>
          <Button
            type="button"
            size="sm"
            className="mt-2"
            disabled={dismiss.isPending}
            onClick={() => void dismiss.mutateAsync({ familyId, assignmentId: assignment.id })}
          >
            Dismiss alert
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{assignment.status}</Badge>
        <Badge variant="outline">{assignment.priority}</Badge>
        <Badge variant="outline">{assignment.type}</Badge>
        {assignment.tags.map((tag) => (
          <Badge key={tag} variant="outline">
            {tag}
          </Badge>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Assigned to {assignment.assignedToName} by {assignment.assignedByName}
      </p>
      <p className="text-sm">{assignment.description || "No description."}</p>
      <p className="text-sm">Deadline: {formatDeadline(assignment.deadline)}</p>
      {assignment.recurring ? (
        <p className="text-sm">
          Repeats {assignment.recurrenceCadence}
          {assignment.recurrenceCadence === "weekly" && assignment.recurrenceWeekday != null
            ? ` on ${WEEKDAY_LABELS[assignment.recurrenceWeekday]}`
            : ""}
          {assignment.recurrenceTime ? ` at ${assignment.recurrenceTime}` : ""}
        </p>
      ) : null}
      <p className="text-sm">Reminder: {reminderLabel(assignment.reminderBeforeMinutes)}</p>
      <div className="flex flex-col gap-1">
        <Label htmlFor="assignment-status">Status</Label>
        <select
          id="assignment-status"
          className={selectClass}
          value={assignment.status}
          onChange={(event) => void setStatus.mutateAsync(event.target.value)}
        >
          {ASSIGNMENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </div>
      {canEdit ? (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing((value) => !value)}>
            {editing ? "Close editor" : "Edit assignment"}
          </Button>
          {editing ? (
            <div className="mt-3">
              <AssignmentForm
                members={members}
                currentPersonId={currentPersonId}
                initial={assignment}
                pending={update.isPending}
                error={update.isError ? update.error.message : undefined}
                submitLabel="Save assignment"
                onSubmit={async (input) => {
                  await update.mutateAsync(input);
                  setEditing(false);
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <div>
        <h3 className="mb-2 text-sm font-semibold">Comments</h3>
        <div className="flex flex-col gap-3">
          {(assignment.comments ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No comments yet.</p>
          ) : (
            assignment.comments?.map((item) => (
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
            Email the other person
          </label>
          {addComment.isError ? <p className="text-sm text-destructive">{addComment.error.message}</p> : null}
          <Button type="submit" disabled={addComment.isPending || !comment.trim()}>
            Add comment
          </Button>
        </form>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Status history</h3>
        <ol className="flex flex-col gap-2">
          {(assignment.statusEvents ?? []).map((event) => (
            <li key={event.id} className="text-sm">
              {event.changedByName} changed {event.fromStatus || "new"} to {event.toStatus}{" "}
              <span className="text-muted-foreground">{new Date(event.createdAt).toLocaleString()}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function AssignmentsPanel({ assignmentId }: { assignmentId?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const box = searchParams.get("box") === "sent" ? "sent" : "mine";
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [sort, setSort] = useState("deadline");
  const [createOpen, setCreateOpen] = useState(false);
  const families = useFamilies();
  const defaultFamily = families.data?.find((family) => family.default) ?? families.data?.[0] ?? null;
  const familyId = defaultFamily?.id ?? "";
  const family = useFamily(familyId);
  const selected = useAssignment(assignmentId);
  const detailFamilyId = selected.data?.familyId || familyId;
  const members = useFamilyMembers(detailFamilyId);
  const createMembers = useFamilyMembers(familyId);
  const me = useMe();
  const assignments = useAssignments(familyId, { box, status, priority, sort });
  const create = useCreateAssignment(familyId);
  const currentPersonId = me.data?.person.id ?? "";
  const base = "/assignments";

  const boxHref = useMemo(
    () => ({
      mine: `${base}?box=mine`,
      sent: `${base}?box=sent`,
    }),
    [base],
  );

  if (
    families.isLoading ||
    family.isLoading ||
    members.isLoading ||
    createMembers.isLoading ||
    me.isLoading ||
    assignments.isLoading
  ) {
    return <p className="text-sm text-muted-foreground">Loading assignments…</p>;
  }
  if (!defaultFamily) {
    return <p className="text-sm text-muted-foreground">Create a family to use assignments.</p>;
  }
  if (families.isError || family.isError || !family.data) {
    return <p className="text-sm text-destructive">Family could not be loaded.</p>;
  }
  if (assignmentId && selected.isError) {
    return <p className="text-sm text-destructive">Assignment could not be loaded.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={box === "mine" ? "secondary" : "outline"} size="sm">
            <Link href={boxHref.mine}>My Assignments</Link>
          </Button>
          <Button asChild variant={box === "sent" ? "secondary" : "outline"} size="sm">
            <Link href={boxHref.sent}>Assignments Sent</Link>
          </Button>
        </div>
        <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
          <HiOutlinePlus aria-hidden />
          Add assignment
        </Button>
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
            <DialogTitle>Add assignment</DialogTitle>
            <DialogDescription>Create one for yourself or someone else in the family.</DialogDescription>
          </DialogHeader>
          <AssignmentForm
            key={createOpen ? "open" : "closed"}
            members={createMembers.data ?? []}
            currentPersonId={currentPersonId}
            pending={create.isPending}
            error={create.isError ? create.error.message : undefined}
            submitLabel="Create assignment"
            onSubmit={async (input) => {
              const result = await create.mutateAsync(input);
              setCreateOpen(false);
              router.push(`${base}/${result.assignment.id}?box=${box}`);
            }}
          />
        </DialogContent>
      </Dialog>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="filter-status">Status</Label>
          <select id="filter-status" className={selectClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {ASSIGNMENT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="filter-priority">Priority</Label>
          <select
            id="filter-priority"
            className={selectClass}
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          >
            <option value="">All priorities</option>
            {ASSIGNMENT_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="filter-sort">Sort</Label>
          <select id="filter-sort" className={selectClass} value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="deadline">Deadline</option>
            <option value="priority">Priority</option>
            <option value="status">Status</option>
          </select>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{box === "sent" ? "Assignments Sent" : "My Assignments"}</CardTitle>
            <CardDescription>Select an assignment to view details.</CardDescription>
          </CardHeader>
          <CardContent>
            <ItemGroup>
              {(assignments.data?.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">No assignments yet.</p>
              ) : null}
              {assignments.data?.map((assignment) => {
                const active = assignment.id === assignmentId;
                return (
                  <Item key={assignment.id} asChild variant={active ? "muted" : "outline"} size="sm">
                    <Link href={`${base}/${assignment.id}?box=${box}`}>
                      <ItemContent>
                        <ItemTitle>{assignment.title}</ItemTitle>
                        <ItemDescription>
                          {assignment.status} · {assignment.priority} · {formatDeadline(assignment.deadline)}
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
          <CardHeader>
            <CardTitle>{selected.data?.title ?? "Assignment"}</CardTitle>
            <CardDescription>
              {assignmentId
                ? "Update status, leave comments, and review history."
                : "Select an assignment to view details."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!assignmentId ? (
              <p className="text-sm text-muted-foreground">Select an assignment, or add a new one.</p>
            ) : selected.data ? (
              <AssignmentDetail
                familyId={selected.data.familySlug || selected.data.familyId}
                assignment={selected.data}
                currentPersonId={currentPersonId}
                members={members.data ?? []}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Loading assignment…</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
