import { SignInError } from "@family/mobile-auth";
import { useState } from "react";
import { Image, View } from "react-native";
import { Button, Label, Screen } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function SignIn() {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (cause) {
      if (!(cause instanceof SignInError && cause.cancelled)) {
        setError(cause instanceof SignInError ? cause.message : "Could not reach Family. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, justifyContent: "center", padding: 28, gap: 16 }}>
        <Image source={require("../../assets/logo.png")} style={{ width: 96, height: 96, alignSelf: "center" }} accessibilityIgnoresInvertColors />
        <Label title style={{ textAlign: "center" }}>Family is Life</Label>
        <Label muted style={{ textAlign: "center", marginBottom: 12 }}>Sign in with your parent or child account.</Label>
        <Button label="Sign in" busy={busy} onPress={() => void start()} />
        {error ? <Label danger style={{ textAlign: "center" }}>{error}</Label> : null}
      </View>
    </Screen>
  );
}
