import { choresDueNow } from "@family/core";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { ChoreListRow, ReadyAlerts, TurnListRow } from "@/components/chores";
import { Button, Card, Label, Loading, Problem, Screen } from "@/components/ui";
import { todayKey } from "@/lib/chores";
import { openWebsite, useDefaultFamily, useMe, useTurns } from "@/lib/session";

function Summary({ familyId, viewerId }: { familyId: string; viewerId: string }) {
  const chores = useTurns(familyId, "responsibility");
  const turns = useTurns(familyId, "turn");
  if (chores.error || turns.error) {
    return <Problem error={(chores.error ?? turns.error)!} retry={() => Promise.all([chores.refetch(), turns.refetch()])} />;
  }
  if (!chores.data || !turns.data) return null;
  const due = choresDueNow(chores.data, todayKey(), viewerId);
  const mine = turns.data.filter((turn) => turn.currentAssignments.some((assignment) => assignment.personId === viewerId));
  return (
    <>
      {chores.data.length > 0 ? (
        <Card>
          <Label heading>Due now</Label>
          {due.length === 0 ? <Label muted>You're all caught up.</Label> : null}
          {due.slice(0, 5).map((row) => <ChoreListRow key={row.turn.id} row={row} viewerId={viewerId} hidePeople />)}
          {due.length > 5 ? <Button label={`See all ${due.length}`} secondary onPress={() => router.navigate("/chores")} /> : null}
        </Card>
      ) : null}
      {mine.length > 0 ? (
        <Card>
          <Label heading>It's your turn</Label>
          {mine.map((turn) => <TurnListRow key={turn.id} turn={turn} viewerId={viewerId} />)}
        </Card>
      ) : null}
    </>
  );
}

export default function Home() {
  const me = useMe();
  const family = useDefaultFamily();
  const client = useQueryClient();
  const refresh = () => Promise.all([me.refetch(), family.refetch(), client.invalidateQueries({ predicate: (query) => query.queryKey[0] === "responsibilities" || query.queryKey[2] === "turns" })]);
  const error = me.error ?? family.error;

  if (!me.data || family.data === undefined) {
    return <Screen>{error ? <Problem error={error} retry={refresh} /> : <Loading />}</Screen>;
  }
  const { profile, person, onboardingComplete } = me.data;
  const name = profile.preferredName || profile.givenName || profile.displayName;

  return (
    <Screen onRefresh={refresh}>
      <Label title>{name ? `Hi, ${name}` : "Welcome"}</Label>
      {!onboardingComplete || !family.data ? (
        <Card>
          <Label heading>Finish setting up</Label>
          <Label muted>{onboardingComplete ? "Create or join a family on the website, then come back here." : "Complete your profile on the website, then come back here."}</Label>
          <Button label="Open the website" onPress={() => openWebsite(onboardingComplete ? "/families" : "/onboarding")} />
          <Button label="I've finished" secondary onPress={() => void refresh()} />
        </Card>
      ) : (
        <>
          <ReadyAlerts />
          <Summary familyId={family.data.id} viewerId={person.id} />
          <Card>
            <Label muted>Your family</Label>
            <Label heading>{family.data.name}</Label>
            {family.data.description ? <Label muted>{family.data.description}</Label> : null}
            <Button label="View chores" onPress={() => router.navigate("/chores")} />
            <Button label="View lists" secondary onPress={() => router.navigate("/lists")} />
          </Card>
        </>
      )}
    </Screen>
  );
}
