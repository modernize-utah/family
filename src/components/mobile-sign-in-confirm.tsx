"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export function MobileSignInConfirm({ query, name }: { query: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);

  async function decide(approve: boolean) {
    if (window.self !== window.top) {
      setError("Open this page in its own window to continue.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { redirect } = await api<{ redirect: string }>("/api/mobile/authorize", {
        method: "POST",
        body: JSON.stringify({ query, approve }),
      });
      setTarget(redirect);
      window.location.assign(redirect);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
      setBusy(false);
    }
  }

  if (target) {
    return (
      <Button asChild>
        <a href={target}>Return to the app</a>
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
      <Button disabled={busy} onClick={() => decide(true)}>
        Continue as {name}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={() => decide(false)}>
        Cancel
      </Button>
    </div>
  );
}
