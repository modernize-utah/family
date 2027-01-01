"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isGameCode, normalizeGameCode } from "@/lib/games";

export function GameJoinForm({
  idPrefix = "game",
  compact = false,
}: {
  idPrefix?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const inputId = `${idPrefix}-code`;

  async function join() {
    const normalized = normalizeGameCode(code);
    if (!isGameCode(normalized)) {
      setError("Enter a 4-letter game code");
      return;
    }
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/games/join/${normalized}`, { credentials: "include" });
      const body = (await response.json().catch(() => null)) as { error?: string; path?: string } | null;
      if (!response.ok || !body?.path) {
        throw new Error(body?.error || "Game not found");
      }
      router.push(body.path);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Game not found");
      setPending(false);
    }
  }

  return (
    <form
      className={compact ? "flex flex-wrap items-end gap-2" : "flex flex-col gap-3"}
      onSubmit={(event) => {
        event.preventDefault();
        void join();
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={inputId}>4-letter code</Label>
        <Input
          id={inputId}
          value={code}
          onChange={(event) => setCode(normalizeGameCode(event.target.value).slice(0, 4))}
          maxLength={4}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          autoComplete="off"
          placeholder="ABCD"
          className={compact ? "h-8 w-28 tracking-[0.3em] uppercase" : "max-w-40 tracking-[0.3em] uppercase"}
        />
      </div>
      <div>
        <Button type="submit" size={compact ? "sm" : "default"} disabled={pending}>
          {pending ? "Joining…" : "Join"}
        </Button>
      </div>
      {error ? <p className={compact ? "basis-full text-sm text-destructive" : "text-sm text-destructive"}>{error}</p> : null}
    </form>
  );
}
