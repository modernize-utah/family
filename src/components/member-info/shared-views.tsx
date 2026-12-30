"use client";

import { useQuery } from "@tanstack/react-query";
import { LockOpen, Printer } from "lucide-react";
import { useState, type FormEvent } from "react";
import { InfoSheet } from "@/components/member-info/info-display";
import { InfoCards, InfoViewer } from "@/components/member-info/info-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useSharedWithMe } from "@/hooks/use-member-info";
import { api } from "@/lib/api";
import type { InfoEntry, RevealedInfo, SharedInfoView } from "@/lib/member-info/types";

export function SharedWithMe() {
  const shared = useSharedWithMe();
  const [open, setOpen] = useState<InfoEntry | null>(null);
  if (shared.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!shared.data) return <p className="text-sm text-destructive">Shared information could not be loaded.</p>;
  const groups = shared.data.filter((g) => g.entries.length);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">Information from families who list you as an emergency contact.</p>
      {!groups.length ? <p className="text-sm text-muted-foreground">Nothing has been shared with you yet.</p> : null}
      {groups.map((g) => (
        <Card key={g.personId}>
          <CardHeader>
            <CardTitle>{g.name}</CardTitle>
            <CardDescription>{g.familyName}</CardDescription>
          </CardHeader>
          <CardContent><InfoCards entries={g.entries} onOpen={setOpen} /></CardContent>
        </Card>
      ))}
      {open ? <InfoViewer entry={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

export function CareView({ token }: { token: string }) {
  const view = useQuery({
    queryKey: ["care", token],
    queryFn: async (): Promise<SharedInfoView | null> => {
      const response = await fetch(`/api/care/${token}`, { credentials: "omit", cache: "no-store" });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Could not load");
      return (await response.json()) as SharedInfoView;
    },
    retry: 2,
    refetchOnWindowFocus: false,
  });
  const [code, setCode] = useState("");
  const [revealed, setRevealed] = useState<Record<string, RevealedInfo> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ revealed: Record<string, RevealedInfo> }>(`/api/care/${token}/reveal`, { method: "POST", credentials: "omit", body: JSON.stringify({ code }) });
      setRevealed(result.revealed);
      setCode("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (view.isLoading) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  if (!view.data && view.isError) {
    return (
      <main id="main" className="mx-auto flex w-full max-w-md flex-col gap-3 p-6">
        <h1 className="text-xl font-semibold">This information could not be loaded</h1>
        <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
        <Button type="button" className="w-fit" disabled={view.isFetching} onClick={() => void view.refetch()}>Try again</Button>
      </main>
    );
  }
  if (!view.data) {
    return (
      <main id="main" className="mx-auto flex w-full max-w-md flex-col gap-2 p-6">
        <h1 className="text-xl font-semibold">This link is not available</h1>
        <p className="text-sm text-muted-foreground">It may have expired or been turned off. Ask the person who sent it for a new one.</p>
      </main>
    );
  }
  const { label, expiresAt, includeSecure, groups } = view.data;
  return (
    <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{label}</h1>
          <p className="text-sm text-muted-foreground">Available until {new Date(expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
        </div>
        <Button type="button" variant="outline" className="print:hidden" onClick={() => window.print()}><Printer aria-hidden /> Print</Button>
      </header>
      {includeSecure && !revealed ? (
        <form onSubmit={(e) => void unlock(e)} className="flex flex-col gap-2 rounded-xl border p-4 print:hidden">
          <label htmlFor="care-code" className="text-sm font-medium">Enter the access code to see secure details</label>
          <div className="flex gap-2">
            <Input id="care-code" type="password" autoComplete="off" required value={code} onChange={(e) => setCode(e.target.value)} />
            <Button type="submit" disabled={busy}><LockOpen aria-hidden /> Unlock</Button>
          </div>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        </form>
      ) : null}
      {!groups.length ? <p className="text-sm text-muted-foreground">There is nothing to show on this link anymore.</p> : null}
      {groups.map((g) => (
        <section key={g.personId} className="flex flex-col gap-3">
          <h2 className="border-b pb-2 text-xl font-semibold">{g.name}</h2>
          <InfoSheet entries={g.entries} revealed={revealed ?? undefined} />
        </section>
      ))}
    </main>
  );
}
