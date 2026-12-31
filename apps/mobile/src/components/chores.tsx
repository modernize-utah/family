import { currentHolderNames, dayLabel, isFinished, scheduleLabel, STATUS_LABELS, tracksCompletion, type ChoreRow, type ResponsibilityStatus, type Turn } from "@family/core";
import { Pressable, View } from "react-native";
import { openChore, todayKey } from "@/lib/chores";
import { useDismissReadyAlert, useReadyAlerts } from "@/lib/session";
import { Button, Card, Label, useColors } from "./ui";

export function Status({ status }: { status: ResponsibilityStatus }) {
  const c = useColors();
  const color = status === "overdue" ? c.danger : status === "ready" ? c.warn : isFinished(status) ? c.success : c.muted;
  return <Label style={{ color, fontSize: 14, lineHeight: 20, fontWeight: "600" }}>{STATUS_LABELS[status]}</Label>;
}

export const personLabel = (personId: string, name: string, viewerId: string) => (personId === viewerId ? "You" : name);

function Row({ turn, detail, status }: { turn: Turn; detail: string; status?: ResponsibilityStatus }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[turn.title, detail, status && STATUS_LABELS[status]].filter(Boolean).join(", ")}
      onPress={() => openChore(turn.id, turn.familyId)}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flex: 1 }}>
        <Label style={{ fontWeight: "600" }}>{turn.title}</Label>
        {detail ? <Label muted style={{ fontSize: 14, lineHeight: 20 }}>{detail}</Label> : null}
      </View>
      {status ? <Status status={status} /> : <Label muted>›</Label>}
    </Pressable>
  );
}

export function ChoreListRow({ row, viewerId, hidePeople }: { row: ChoreRow; viewerId: string; hidePeople?: boolean }) {
  const { turn, items, due, status } = row;
  const tracked = tracksCompletion(turn);
  const people = hidePeople ? "" : [...new Set(items.map((item) => personLabel(item.personId, item.personName, viewerId)))].join(", ");
  const progress = tracked && items.length > 1 ? `${items.filter((item) => isFinished(item.status)).length} of ${items.length} done` : "";
  const detail = [people, due ? dayLabel(due, todayKey()) : scheduleLabel(turn), progress].filter(Boolean).join(" · ");
  return <Row turn={turn} detail={detail} status={tracked ? status : undefined} />;
}

export function TurnListRow({ turn, viewerId }: { turn: Turn; viewerId: string }) {
  const [holder] = turn.currentAssignments;
  const who = turn.currentAssignments.length === 1 && holder.personId === viewerId ? "Your turn" : currentHolderNames(turn);
  return <Row turn={turn} detail={[who, scheduleLabel(turn)].filter(Boolean).join(" · ")} />;
}

export function ReadyAlerts() {
  const alerts = useReadyAlerts().data ?? [];
  const dismiss = useDismissReadyAlert();
  if (alerts.length === 0) return null;
  return (
    <Card>
      <Label heading>Ready for check</Label>
      {alerts.map((alert) => {
        const what = `${alert.personName}: ${alert.taskTitle ?? alert.title}`;
        return (
          <View key={alert.id} style={{ gap: 8 }}>
            <View>
              <Label style={{ fontWeight: "600" }}>{what}</Label>
              {alert.taskTitle ? <Label muted style={{ fontSize: 14, lineHeight: 20 }}>{alert.title}</Label> : null}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label="Review" accessibilityLabel={`Review ${what}`} onPress={() => openChore(alert.turnId, alert.familyId)} />
              <Button
                label="Dismiss"
                accessibilityLabel={`Dismiss ${what}`}
                secondary
                disabled={dismiss.isPending}
                onPress={() => dismiss.mutate({ familyId: alert.familyId, turnSlug: alert.turnId, taskId: alert.taskId, personId: alert.personId })}
              />
            </View>
          </View>
        );
      })}
      {dismiss.error ? <Label danger>{dismiss.error.message}</Label> : null}
    </Card>
  );
}
