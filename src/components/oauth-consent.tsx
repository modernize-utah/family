"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export function OAuthConsent({ query, canApprove }: { query: string; canApprove: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(approve: boolean) {
    // Another site must not be able to trick a click through an embedded frame.
    if (window.self !== window.top) {
      setError("Open this page in its own window to continue.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { redirect } = await api<{ redirect: string }>("/api/oauth/authorize", {
        method: "POST",
        body: JSON.stringify({ query, approve }),
      });
      window.location.assign(redirect);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => decide(false)}>
          Cancel
        </Button>
        {canApprove ? (
          <Button type="button" disabled={busy} onClick={() => decide(true)}>
            Allow access
          </Button>
        ) : null}
      </div>
    </div>
  );
}
