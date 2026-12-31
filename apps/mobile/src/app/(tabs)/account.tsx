import { Alert } from "react-native";
import { Button, Card, Label, Screen } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { usePush } from "@/lib/push";
import { openWebsite, useMe } from "@/lib/session";

export default function Account() {
  const { signOut } = useAuth();
  const me = useMe().data;
  const push = usePush();
  const pushError = push.toggle.error ?? push.test.error;

  return (
    <Screen>
      <Label title>Account</Label>
      {me ? (
        <Card>
          <Label heading>{me.profile.displayName || me.person.displayName}</Label>
          <Label muted>{me.person.username ?? me.person.email ?? ""}</Label>
        </Card>
      ) : null}
      {push.available ? (
        <Card>
          <Label heading>Notifications</Label>
          <Label muted>{push.enabled ? "Notifications are on for this device." : "Get messages, reminders, and requests on this device."}</Label>
          <Button label={push.enabled ? "Turn off" : "Turn on"} secondary={push.enabled} busy={push.toggle.isPending} onPress={() => push.toggle.mutate(!push.enabled)} />
          {push.enabled ? <Button label="Send a test" secondary busy={push.test.isPending} onPress={() => push.test.mutate()} /> : null}
          {pushError ? <Label danger>{pushError.message}</Label> : null}
        </Card>
      ) : null}
      <Button label="Settings on the website" secondary onPress={() => openWebsite("/settings")} />
      <Button
        label="Sign out"
        secondary
        onPress={() => Alert.alert("Sign out?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: () => void signOut() }])}
      />
    </Screen>
  );
}
