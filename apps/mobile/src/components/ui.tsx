import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type TextInputProps, type TextProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const light = { bg: "#F4F5F7", card: "#FFFFFF", text: "#0B111D", muted: "#5B6475", border: "#DDE1E8", accent: "#0B111D", onAccent: "#FFFFFF", danger: "#B42318", success: "#067647", warn: "#9A5B00" };
const dark = { bg: "#0B111D", card: "#151D2E", text: "#F4F5F7", muted: "#A3ADBF", border: "#283349", accent: "#F4F5F7", onAccent: "#0B111D", danger: "#FF8A80", success: "#6CE9A6", warn: "#FEC84B" };

export const useColors = () => (useColorScheme() === "dark" ? dark : light);

export function Screen({ children, onRefresh, scroll = true, stacked }: { children: ReactNode; onRefresh?: () => Promise<unknown>; scroll?: boolean; stacked?: boolean }) {
  const c = useColors();
  return (
    <SafeAreaView edges={[stacked ? "bottom" : "top", "left", "right"]} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.screen}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={onRefresh ? <RefreshControl refreshing={false} onRefresh={() => void onRefresh()} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Label({ muted, title, heading, danger, style, ...props }: TextProps & { muted?: boolean; title?: boolean; heading?: boolean; danger?: boolean }) {
  const c = useColors();
  return (
    <Text
      accessibilityRole={title || heading ? "header" : danger ? "alert" : undefined}
      {...props}
      style={[{ color: danger ? c.danger : muted ? c.muted : c.text, fontSize: 16, lineHeight: 22 }, title && styles.title, heading && styles.heading, style]}
    />
  );
}

export function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>{children}</View>;
}

export function Button({ label, onPress, secondary, disabled, busy, accessibilityLabel }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; busy?: boolean; accessibilityLabel?: string }) {
  const c = useColors();
  const color = secondary ? c.text : c.onAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: secondary ? "transparent" : c.accent, borderColor: secondary ? c.border : c.accent, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
      ]}
    >
      {busy ? <ActivityIndicator color={color} /> : <Text style={{ color, fontSize: 16, fontWeight: "600" }}>{label}</Text>}
    </Pressable>
  );
}

export function Checkbox({ label, checked, onChange, disabled, strike, accessibilityLabel }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; strike?: boolean; accessibilityLabel?: string }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}
    >
      <View style={[styles.box, { borderColor: checked ? c.accent : c.muted, backgroundColor: checked ? c.accent : "transparent" }]}>
        {checked ? <Text style={{ color: c.onAccent, fontWeight: "700" }}>✓</Text> : null}
      </View>
      <Label muted={strike && checked} style={{ flex: 1, textDecorationLine: strike && checked ? "line-through" : "none" }}>{label}</Label>
    </Pressable>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>;
}

export function Input(props: TextInputProps) {
  const c = useColors();
  return <TextInput placeholderTextColor={c.muted} {...props} style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }, props.style]} />;
}

export function Loading() {
  const c = useColors();
  return <ActivityIndicator style={{ marginTop: 48 }} color={c.muted} />;
}

export function Problem({ error, retry }: { error: Error; retry: () => unknown }) {
  return (
    <Card>
      <Label danger>{error.message || "Something went wrong."}</Label>
      <Button label="Try again" secondary onPress={() => void retry()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 16, paddingBottom: 48 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700" },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  button: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  box: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
