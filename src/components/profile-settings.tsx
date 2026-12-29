"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

type ThemeOption = (typeof THEME_OPTIONS)[number]["value"];

function isThemeOption(value: string | undefined): value is ThemeOption {
  return value === "light" || value === "dark" || value === "system";
}

function subscribe() {
  return () => {};
}

function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function ProfileSettings() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const selected = mounted && isThemeOption(theme) ? theme : "dark";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        <CardDescription>Choose how Family looks on this device.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex max-w-xs flex-col gap-1.5">
          <Label htmlFor="theme">Theme</Label>
          <select
            id="theme"
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
            value={selected}
            disabled={!mounted}
            onChange={(event) => setTheme(event.target.value)}
          >
            {THEME_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </CardContent>
    </Card>
  );
}
