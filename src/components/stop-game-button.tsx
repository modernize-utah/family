"use client";

import { Button } from "@/components/ui/button";

export function confirmStopGame(): boolean {
  return window.confirm("Stop this game and remove it from open games? Scores will not be saved.");
}

export async function stopPlayGame(path: string): Promise<void> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "stop" }),
  });
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    throw new Error(body?.error || "Could not stop the game");
  }
}

export function StopGameButton({
  pending,
  onStop,
  label = "Stop game",
}: {
  pending?: boolean;
  onStop: () => void;
  label?: string;
}) {
  return (
    <Button
      size="sm"
      variant="destructive"
      disabled={pending}
      onClick={() => {
        if (confirmStopGame()) {
          onStop();
        }
      }}
    >
      {label}
    </Button>
  );
}
