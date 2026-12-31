import { choreRows } from "@family/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { ChoreListRow, ReadyAlerts, TurnListRow } from "@/components/chores";
import { Button, Card, Label, Loading, Problem, Screen, useColors } from "@/components/ui";
import { todayKey } from "@/lib/chores";
import { openWebsite, useDefaultFamily, useMe, useTurns } from "@/lib/session";

function Filter({ mine, onChange }: { mine: boolean; onChange: (mine: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {[false, true].map((value) => {
        const selected = mine === value;
        return (
          <Pressable
            key={String(value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(value)}
            style={{ minHeight: 40, paddingHorizontal: 16, justifyContent: "center", borderRadius: 20, borderWidth: 1, borderColor: selected ? c.accent : c.border, backgroundColor: selected ? c.accent : "transparent" }}
          >
            <Label style={{ fontSize: 14, fontWeight: "600", color: selected ? c.onAccent : c.text }}>{value ? "Mine" : "Everyone"}</Label>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Chores() {
  const client = useQueryClient();
  const [mine, setMine] = useState(false);
  const viewerId = useMe().data?.person.id ?? "";
  const family = useDefaultFamily();
  const familyId = family.data?.id ?? "";
  const chores = useTurns(familyId, "responsibility");
  const turns = useTurns(familyId, "turn");
  const error = family.error ?? chores.error ?? turns.error;
  const refresh = () =>
    familyId ? Promise.all([chores.refetch(), turns.refetch(), client.invalidateQueries({ queryKey: ["responsibilities"] })]) : family.refetch();
  const rows = choreRows(chores.data ?? [], todayKey(), mine ? viewerId : undefined);

  return (
    <Screen onRefresh={refresh}>
      <Label title>Chores</Label>
      {error && !(chores.data && turns.data) ? <Problem error={error} retry={refresh} /> : null}
      {family.isPending || (familyId && (chores.isPending || turns.isPending)) ? <Loading /> : null}
      {family.data === null ? <Label muted>Join a family to see its chores and turns.</Label> : null}
      <ReadyAlerts />
      {chores.data && turns.data ? (
        <>
          {chores.data.length > 0 ? <Filter mine={mine} onChange={setMine} /> : null}
          <Card>
            <Label heading>Responsibilities</Label>
            {rows.length === 0 ? <Label muted>{mine ? "Nothing is assigned to you right now." : "No responsibilities yet."}</Label> : null}
            {rows.map((row) => <ChoreListRow key={row.turn.id} row={row} viewerId={viewerId} hidePeople={mine} />)}
          </Card>
          <Card>
            <Label heading>Turns</Label>
            {turns.data.length === 0 ? <Label muted>No turns yet.</Label> : null}
            {turns.data.map((turn) => <TurnListRow key={turn.id} turn={turn} viewerId={viewerId} />)}
          </Card>
          <Button label="Add or edit on the website" secondary onPress={() => openWebsite("/responsibilities")} />
        </>
      ) : null}
    </Screen>
  );
}
