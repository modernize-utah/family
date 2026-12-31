import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { useColors } from "@/components/ui";
import { AuthProvider, useAuth } from "@/lib/auth";
import { queryClient } from "@/lib/session";

function Routes() {
  const { signedIn } = useAuth();
  const c = useColors();
  if (signedIn === null) return null;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chore/[id]" options={{ headerShown: true, title: "", headerBackTitle: "Back", headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const dark = useColorScheme() === "dark";
  return (
    <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="auto" />
          <Routes />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
