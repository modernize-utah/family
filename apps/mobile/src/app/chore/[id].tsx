import {
  canDismissReminder,
  canSkipTurn,
  checklistItemDone,
  choreActions,
  dayLabel,
  dueDay,
  recordedCompletion,
  recordedTaskCheck,
  responsibilityItems,
  rotationOrder,
  scheduleLabel,
  taskChecklistComplete,
  tracksCompletion,
  type ResponsibilityItem,
  type Turn,
  type TurnAssignment,
} from "@family/core";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { personLabel, Status } from "@/components/chores";
import { Actions, Button, Card, Checkbox, Label, Loading, Problem, Screen, useColors } from "@/components/ui";
import { todayKey, useChore, useViewer } from "@/lib/chores";
import {
  openWebsite,
  useAdvanceTurn,
  useCheckTurnChecklistItem,
  useCheckTurnTask,
  useCompleteTurn,
  useDismissResponsibilityReminder,
  useGotoTurn,
  useReviewTurnTask,
  useSkipTurn,
} from "@/lib/session";

const small = { fontSize: 14, lineHeight: 20 };
const confirm = (title: string, message: string, action: string, run: () => void) =>
  Alert.alert(title, message, [{ text: "Cancel", style: "cancel" }, { text: action, onPress: run }]);

type Viewer = { id: string; canHelp: boolean };

function Review({ item, onClose }: { item: ResponsibilityItem; onClose: () => void }) {
  const c = useColors();
  const { turn, personId } = item;
  const task = item.task!;
  const review = useReviewTurnTask(turn.familyId, turn.id);
  const [checked, setChecked] = useState<string[]>([]);
  const all = task.checklist.every((entry) => checked.includes(entry.id));
  const finished = taskChecklistComplete(turn, task, personId);
  const started = item.status === "ready" || task.checklist.some((entry) => checklistItemDone(turn, entry.id, personId, {}));
  const submit = (approved: boolean) =>
    review.mutate({ taskId: task.id, personId, checkedItemIds: checked, approved }, { onSuccess: onClose });

  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
      <Label muted>{task.checklist.length ? "Check off each item that looks right." : `Approve ${item.personName}'s work?`}</Label>
      {task.checklist.map((entry) => (
        <Checkbox
          key={entry.id}
          label={entry.title}
          accessibilityLabel={`Review ${entry.title}`}
          checked={checked.includes(entry.id)}
          onChange={(on) => setChecked((current) => (on ? [...current, entry.id] : current.filter((id) => id !== entry.id)))}
        />
      ))}
      {!finished ? <Label muted style={small}>{item.personName} needs to finish the checklist before this can be approved.</Label> : null}
      {review.error ? <Label danger>{review.error.message}</Label> : null}
      <Actions>
        {all ? (
          <Button label="Approve" disabled={!finished} busy={review.isPending} onPress={() => submit(true)} />
        ) : started ? (
          <Button label="Send back to fix" busy={review.isPending} onPress={() => submit(false)} />
        ) : (
          <Button label="Approve" disabled onPress={() => undefined} />
        )}
        {!task.checklist.length && item.status === "ready" ? (
          <Button label="Send back to fix" secondary disabled={review.isPending} onPress={() => submit(false)} />
        ) : null}
        <Button label="Cancel" secondary onPress={onClose} />
      </Actions>
    </View>
  );
}

function ChoreItem({ item, viewer }: { item: ResponsibilityItem; viewer: Viewer }) {
  const { turn, task, personId, status } = item;
  const complete = useCompleteTurn(turn.familyId, turn.id);
  const check = useCheckTurnTask(turn.familyId, turn.id);
  const checklist = useCheckTurnChecklistItem(turn.familyId, turn.id);
  const [reviewing, setReviewing] = useState(false);
  const actions = choreActions(item, viewer.id, viewer.canHelp);
  const record = task ? recordedTaskCheck(turn, task.id, personId) : undefined;
  const completion = task ? undefined : recordedCompletion(turn, { slotId: null, slotName: null, personId, personName: item.personName });
  const done = Boolean(record?.done || completion?.done);
  const ready = !task || taskChecklistComplete(turn, task, personId);
  const busy = complete.isPending || check.isPending;
  const error = complete.error ?? check.error ?? checklist.error;
  const who = personLabel(personId, item.personName, viewer.id);
  const name = task?.title ?? turn.title;
  const checker = record?.verifiedByName ?? completion?.checkedByName;
  const toggleLabel = done ? "Undo" : turn.requiresCheck ? "Ready for check" : "Mark done";

  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Label heading>{task ? task.title : who}</Label>
          {task ? <Label muted style={small}>{who}</Label> : null}
        </View>
        {tracksCompletion(turn) ? <Status status={status} /> : null}
      </View>
      {status === "checked" && checker ? <Label muted style={small}>Checked by {checker}</Label> : null}
      {task?.instructions.trim() ? <Label>{task.instructions.trim()}</Label> : null}
      {task && task.checklist.length > 0 && !reviewing ? (
        <View>
          {task.checklist.map((entry) => (
            <Checkbox
              key={entry.id}
              label={entry.title}
              checked={checklistItemDone(turn, entry.id, personId, {})}
              disabled={!actions.editChecklist || checklist.isPending}
              onChange={(on) => checklist.mutate({ itemId: entry.id, personId, done: on })}
            />
          ))}
        </View>
      ) : null}
      {error ? <Label danger>{error.message}</Label> : null}
      {reviewing && task ? (
        <Review item={item} onClose={() => setReviewing(false)} />
      ) : actions.toggle || actions.check ? (
        <>
          {actions.toggle && !done && !ready ? <Label muted style={small}>Finish the checklist first.</Label> : null}
          <Actions>
            {actions.check ? (
              <Button
                label="Check"
                accessibilityLabel={`Check ${name} for ${item.personName}`}
                secondary={Boolean(task && turn.trackIfDone && status !== "ready")}
                busy={!task && busy}
                onPress={() => (task ? setReviewing(true) : complete.mutate({ personId, done: true, verified: true }))}
              />
            ) : null}
            {actions.toggle ? (
              <Button
                label={toggleLabel}
                accessibilityLabel={`${toggleLabel}: ${name}`}
                secondary={done || actions.check}
                disabled={checklist.isPending || (!done && !ready)}
                busy={busy}
                onPress={() => (task ? check.mutate({ taskId: task.id, personId, done: !done }) : complete.mutate({ personId, done: !done }))}
              />
            ) : null}
          </Actions>
        </>
      ) : null}
      {!task && turn.requiresCheck && personId === viewer.id && status !== "checked" ? (
        <Label muted style={small}>Someone else needs to check this off.</Label>
      ) : null}
    </Card>
  );
}

function Reminder({ turn, viewerId }: { turn: Turn; viewerId: string }) {
  const dismiss = useDismissResponsibilityReminder();
  const due = dueDay(turn);
  return (
    <Card>
      <Label heading>Reminder</Label>
      <Label muted>{due ? `Due: ${dayLabel(due, todayKey())}` : "Due soon"}</Label>
      {dismiss.error ? <Label danger>{dismiss.error.message}</Label> : null}
      {canDismissReminder(turn, viewerId) ? (
        <Button label="Dismiss reminder" secondary busy={dismiss.isPending} onPress={() => dismiss.mutate({ familyId: turn.familyId, turnSlug: turn.id })} />
      ) : null}
    </Card>
  );
}

function Responsibility({ turn, viewer }: { turn: Turn; viewer: Viewer }) {
  const advance = useAdvanceTurn(turn.familyId, turn.id);
  const today = todayKey();
  const due = dueDay(turn);
  const items = responsibilityItems(turn, today).sort((a, b) => Number(b.personId === viewer.id) - Number(a.personId === viewer.id));
  const facts = [scheduleLabel(turn), due && `Due: ${dayLabel(due, today)}`, turn.priority !== "Normal" && `${turn.priority} priority`, ...turn.tags];

  return (
    <>
      <View style={{ gap: 4 }}>
        <Label title>{turn.title}</Label>
        <Label muted>{facts.filter(Boolean).join(" · ")}</Label>
        {turn.description ? <Label>{turn.description}</Label> : null}
      </View>
      {turn.reminderActive ? <Reminder turn={turn} viewerId={viewer.id} /> : null}
      {items.map((item) => <ChoreItem key={`${item.key}:${turn.roundNumber}`} item={item} viewer={viewer} />)}
      {advance.error ? <Label danger>{advance.error.message}</Label> : null}
      {turn.interval !== "once" ? (
        <Button
          label="Start next interval"
          secondary
          busy={advance.isPending}
          onPress={() =>
            confirm("Start the next interval?", turn.rotate ? "This moves on to the next date and the next person." : "This moves on to the next date and clears progress.", "Start", () => advance.mutate())
          }
        />
      ) : null}
      {turn.comments.length > 0 ? (
        <Card>
          <Label heading>Comments</Label>
          {turn.comments.map((comment) => (
            <View key={comment.id}>
              <Label muted style={small}>{comment.authorName} · {new Date(comment.createdAt).toLocaleDateString()}</Label>
              <Label>{comment.body}</Label>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function Holder({ turn, assignment, viewerId }: { turn: Turn; assignment: TurnAssignment; viewerId: string }) {
  const complete = useCompleteTurn(turn.familyId, turn.id);
  const recorded = recordedCompletion(turn, assignment);
  const slotted = turn.slots.length > 0;
  const done = Boolean(recorded?.done);
  const label = done ? "Mark not done" : "Mark done";
  return (
    <Card>
      <View>
        <Label muted style={small}>{assignment.slotName ?? (turn.rotate ? "Current turn" : "Assigned")}</Label>
        <Label heading>{personLabel(assignment.personId, assignment.personName, viewerId)}</Label>
        {recorded ? (
          <Label muted style={small}>
            {[done ? "Done" : "Not done", recorded.completedOn && dayLabel(recorded.completedOn.slice(0, 10), todayKey()), recorded.checkedByName && `checked by ${recorded.checkedByName}`].filter(Boolean).join(" · ")}
          </Label>
        ) : null}
      </View>
      {complete.error ? <Label danger>{complete.error.message}</Label> : null}
      {turn.trackCompletion && !(slotted && assignment.personId === viewerId) ? (
        <Button
          label={label}
          secondary
          busy={complete.isPending}
          onPress={() => complete.mutate({ slotId: assignment.slotId, personId: assignment.personId, done: !done, completedOn: done ? null : todayKey() })}
        />
      ) : null}
    </Card>
  );
}

function Rotation({ turn, viewer }: { turn: Turn; viewer: Viewer }) {
  const advance = useAdvanceTurn(turn.familyId, turn.id);
  const skip = useSkipTurn(turn.familyId, turn.id);
  const goTo = useGotoTurn(turn.familyId, turn.id);
  const [holder] = turn.currentAssignments;
  const simple = turn.rotate && turn.slots.length === 0;
  const busy = advance.isPending || skip.isPending || goTo.isPending;
  const error = advance.error ?? skip.error ?? goTo.error;
  const run = (action: () => void) => {
    advance.reset();
    skip.reset();
    goTo.reset();
    action();
  };
  const upcoming = simple ? rotationOrder(turn).slice(1) : [];

  return (
    <>
      <View style={{ gap: 4 }}>
        <Label title>{turn.title}</Label>
        <Label muted>{scheduleLabel(turn)}</Label>
        {turn.description ? <Label>{turn.description}</Label> : null}
      </View>
      {turn.currentAssignments.map((assignment) => (
        <Holder key={`${assignment.slotId}:${assignment.personId}`} turn={turn} assignment={assignment} viewerId={viewer.id} />
      ))}
      {error ? <Label danger>{error.message}</Label> : null}
      <Button label={turn.rotate ? "Next turn" : "Next interval"} busy={advance.isPending} disabled={busy} onPress={() => run(() => advance.mutate())} />
      {simple && holder && canSkipTurn(turn) ? (
        <Button label={`Skip ${holder.personName}`} secondary busy={skip.isPending} disabled={busy} onPress={() => run(() => skip.mutate(holder.personId))} />
      ) : null}
      {upcoming.length > 0 ? (
        <Card>
          <Label heading>Up next</Label>
          {upcoming.map((person) => (
            <View key={person.personId} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Label style={{ flex: 1 }}>{personLabel(person.personId, person.name, viewer.id)}</Label>
              <Button
                label="Give turn"
                accessibilityLabel={`Give turn to ${person.name}`}
                secondary
                disabled={busy}
                onPress={() => confirm(`Give this turn to ${person.name}?`, "The rotation continues from there.", "Give turn", () => run(() => goTo.mutate(person.personId)))}
              />
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

export default function ChoreDetail() {
  const { id, family } = useLocalSearchParams<{ id: string; family?: string }>();
  const chore = useChore(id, family);
  const viewer = useViewer(chore.turn?.familyId ?? family ?? "");
  const turn = chore.turn;
  const error = chore.error ?? viewer.error;
  const refresh = () => Promise.all([chore.refresh(), viewer.refresh()]);
  const responsibility = turn?.kind !== "turn";

  return (
    <Screen stacked onRefresh={refresh}>
      <Stack.Screen options={{ title: turn ? (responsibility ? "Responsibility" : "Turn") : "" }} />
      {turn && !viewer.loading ? (
        <>
          {responsibility ? <Responsibility turn={turn} viewer={viewer} /> : <Rotation turn={turn} viewer={viewer} />}
          <Button label="Open on the website" secondary onPress={() => openWebsite(`/${responsibility ? "responsibilities" : "turns"}/${turn.slug}`)} />
        </>
      ) : error ? (
        <Problem error={error} retry={refresh} />
      ) : (
        <Loading />
      )}
    </Screen>
  );
}
