import { router } from "expo-router";
import { Button, Card, Label, Loading, Problem, Screen } from "@/components/ui";
import { openWebsite, useDefaultFamily, useMe } from "@/lib/session";

export default function Home() {
  const me = useMe();
  const family = useDefaultFamily();
  const refresh = () => Promise.all([me.refetch(), family.refetch()]);
  const error = me.error ?? family.error;

  if (!me.data || family.data === undefined) {
    return <Screen>{error ? <Problem error={error} retry={refresh} /> : <Loading />}</Screen>;
  }
  const { profile, onboardingComplete } = me.data;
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
        <Card>
          <Label muted>Your family</Label>
          <Label heading>{family.data.name}</Label>
          {family.data.description ? <Label muted>{family.data.description}</Label> : null}
          <Button label="View lists" onPress={() => router.navigate("/lists")} />
        </Card>
      )}
    </Screen>
  );
}
