"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { StopGameButton, stopPlayGame } from "@/components/stop-game-button";
import QRCode from "qrcode";
import { YahtzeeScorecard } from "@/components/yahtzee-scorecard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { yahtzeeModeLabel, yahtzeePath, type YahtzeeScoreCategory } from "@/lib/yahtzee";
import { normalizeGameCode } from "@/lib/mindreader";
import type { YahtzeeState } from "@/server/games/yahtzee-types";

async function playRequest(code: string, init?: RequestInit): Promise<YahtzeeState> {
  const response = await fetch(`/api/games/yahtzee/${normalizeGameCode(code)}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json().catch(() => null)) as { error?: string; state?: YahtzeeState } | null;
  if (!response.ok || !body?.state) {
    throw new Error(body?.error || "Request failed");
  }
  return body.state;
}

export function YahtzeePlay({ code }: { code: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const normalized = normalizeGameCode(code);
  const [error, setError] = useState("");
  const [guestName, setGuestName] = useState("");
  const [joinName, setJoinName] = useState("");
  const joinUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return yahtzeePath(normalized);
    }
    return `${window.location.origin}${yahtzeePath(normalized)}`;
  }, [normalized]);
  const query = useQuery({
    queryKey: ["yahtzee", normalized],
    queryFn: () => playRequest(normalized),
    refetchInterval: 1500,
  });
  const qr = useQuery({
    queryKey: ["yahtzee-qr", joinUrl],
    queryFn: () => QRCode.toDataURL(joinUrl, { margin: 1, width: 160 }),
  });
  const action = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      playRequest(normalized, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (state) => {
      setError("");
      queryClient.setQueryData(["yahtzee", normalized], state);
    },
    onError: (caught) => {
      setError(caught instanceof Error ? caught.message : "Request failed");
    },
  });
  const state = query.data;

  if (query.isLoading) {
    return <p className="min-h-screen bg-[#070b16] p-6 text-sm text-slate-400">Loading score card…</p>;
  }
  if (query.error || !state) {
    return (
      <p className="min-h-screen bg-[#070b16] p-6 text-sm text-red-400">
        {query.error instanceof Error ? query.error.message : "Game not found"}
      </p>
    );
  }

  const seatedIds = new Set(state.players.map((player) => player.personId).filter(Boolean));
  const availableMembers = state.familyMembers.filter((member) => !seatedIds.has(member.personId));
  const needsJoin = state.mode === "players" && !state.joined && state.status !== "finished";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-4 bg-[#070b16] p-4 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Yahtzee</h1>
          <p className="text-sm text-muted-foreground">
            {yahtzeeModeLabel(state.mode)} · code {state.code}
            {state.status === "finished" ? " · finished" : ""}
          </p>
        </div>
        {state.canFinish ? (
          <div className="flex flex-wrap gap-2">
            <StopGameButton
              pending={action.isPending}
              onStop={() => {
                void stopPlayGame(`/api/games/yahtzee/${normalized}`)
                  .then(() => router.push("/games"))
                  .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not stop the game"));
              }}
            />
            <Button size="sm" variant="outline" onClick={() => action.mutate({ action: "finish" })} disabled={action.isPending}>
              Finish game
            </Button>
          </div>
        ) : null}
      </div>

      {state.mode === "players" || state.you?.isHost ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>{state.mode === "players" ? "Join with this code" : "Share this card"}</CardTitle>
            <CardDescription>
              {state.mode === "players"
                ? "Each player joins with the 4-letter code and fills in their own scores."
                : "The scorekeeper fills in every column. Anyone with the code can watch."}
              {state.canRenamePlayers ? " Click a name on the card to change it." : ""}
              {state.canReorderPlayers ? " Drag a name or use the arrows to change column order." : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-4">
            <p className="text-3xl font-semibold tracking-[0.35em]">{state.code}</p>
            {qr.data ? (
              // QR codes are generated as data URLs in the browser.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr.data} alt={`QR code for ${state.code}`} className="size-24 rounded-md bg-white p-1" />
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {needsJoin ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Join this score card</CardTitle>
            <CardDescription>Guests enter a first name. Signed-in family members can join with a blank name.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                action.mutate({ action: "join", displayName: joinName });
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="yahtzee-join-name">First name</Label>
                <Input
                  id="yahtzee-join-name"
                  value={joinName}
                  onChange={(event) => setJoinName(event.target.value)}
                  maxLength={24}
                  placeholder="Your first name"
                />
              </div>
              <Button type="submit" disabled={action.isPending}>
                Join
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {state.canManagePlayers ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Players</CardTitle>
            <CardDescription>
              Add family members by first name, or guests by the name you choose. Click a name on the card to change it.
              Drag a name or use the arrows to change column order. You fill in every score.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {availableMembers.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {availableMembers.map((member) => (
                  <Button
                    key={member.personId}
                    size="sm"
                    variant="outline"
                    onClick={() => action.mutate({ action: "add-member", personId: member.personId })}
                    disabled={action.isPending}
                  >
                    Add {member.displayName}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Every family member is already on the card.</p>
            )}
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                action.mutate({ action: "add-member", displayName: guestName });
                setGuestName("");
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="yahtzee-guest-name">Guest first name</Label>
                <Input
                  id="yahtzee-guest-name"
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                  maxLength={24}
                  placeholder="Guest first name"
                />
              </div>
              <Button type="submit" size="sm" disabled={action.isPending || !guestName.trim()}>
                Add guest
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {state.status === "finished" && state.winners.length > 0 ? (
        <p className="text-sm font-medium">
          {state.winners.length === 1 ? `${state.winners[0]} wins` : `${state.winners.join(" and ")} tie`}
        </p>
      ) : null}

      <YahtzeeScorecard
        players={state.players}
        canReorder={state.canReorderPlayers}
        onScore={(playerId, category: YahtzeeScoreCategory, value) =>
          action.mutate({ action: "score", playerId, category, value })
        }
        onRemove={(playerId) => action.mutate({ action: "remove-player", playerId })}
        onReorder={(playerIds) => action.mutate({ action: "reorder", playerIds })}
        onRename={(playerId, displayName) => action.mutate({ action: "rename", playerId, displayName })}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </main>
  );
}
