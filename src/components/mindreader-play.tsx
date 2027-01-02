"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { MindreaderSpectrum } from "@/components/mindreader-spectrum";
import { StopGameButton, stopPlayGame } from "@/components/stop-game-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNow } from "@/hooks/use-now";
import { MINDREADER_PAIRS, MINDREADER_PROMPTS_PER_ROUND, mindreaderPath, normalizeGameCode } from "@/lib/mindreader";
import type { MindreaderState } from "@/server/games/types";

async function playRequest(code: string, init?: RequestInit): Promise<MindreaderState> {
  const response = await fetch(`/api/games/mindreader/${normalizeGameCode(code)}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json().catch(() => null)) as { error?: string; state?: MindreaderState } | null;
  if (!response.ok || !body?.state) {
    throw new Error(body?.error || "Request failed");
  }
  return body.state;
}

function remainingLabel(phaseEndsAt: string | null, now: number): string {
  if (!phaseEndsAt) {
    return "";
  }
  const seconds = Math.max(0, Math.ceil((new Date(phaseEndsAt).getTime() - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function firstUnansweredIndex(prompts: MindreaderState["cluePrompts"]): number {
  const index = prompts.findIndex((prompt) => !prompt.clue);
  return index === -1 ? prompts.length : index;
}

function PlayerName({
  name,
  color,
  suffix,
}: {
  name: string;
  color: string;
  suffix?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-block size-2.5 rounded-full" style={{ background: color }} />
      <span>
        {name}
        {suffix ?? ""}
      </span>
    </span>
  );
}

export function MindreaderPlay({ code }: { code: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const normalized = normalizeGameCode(code);
  const now = useNow(500).getTime();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { clue: string; left: string; right: string; target: number }>>({});
  const [guessDrafts, setGuessDrafts] = useState<Record<string, number>>({});
  const [clueIndex, setClueIndex] = useState(0);
  const [revealIndex, setRevealIndex] = useState(0);
  const [playKey, setPlayKey] = useState("");
  const joinUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return mindreaderPath(normalized);
    }
    return `${window.location.origin}${mindreaderPath(normalized)}`;
  }, [normalized]);
  const query = useQuery({
    queryKey: ["mindreader", normalized],
    queryFn: async () => {
      const next = await playRequest(normalized);
      const current = queryClient.getQueryData<MindreaderState>(["mindreader", normalized]);
      if (current && next.version < current.version) {
        return current;
      }
      return next;
    },
    refetchInterval: 1000,
  });
  const qr = useQuery({
    queryKey: ["mindreader-qr", joinUrl],
    queryFn: () => QRCode.toDataURL(joinUrl, { margin: 1, width: 180 }),
  });
  const action = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      playRequest(normalized, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async (next) => {
      setError("");
      const current = queryClient.getQueryData<MindreaderState>(["mindreader", normalized]);
      if (!current || next.version >= current.version) {
        queryClient.setQueryData(["mindreader", normalized], next);
      }
    },
    onError: (caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update the game"),
  });
  const state = query.data ?? null;
  const nextPlayKey = state ? `${state.phase}-${state.round}` : "";
  if (nextPlayKey && nextPlayKey !== playKey) {
    setPlayKey(nextPlayKey);
    setClueIndex(firstUnansweredIndex(state?.cluePrompts ?? []));
    setRevealIndex(state?.revealIndex ?? 0);
  }
  const guessPromptId = state?.guessPrompt?.id ?? null;
  const guessCenter = guessPromptId ? (guessDrafts[guessPromptId] ?? state?.guessDraft ?? 50) : 50;

  useEffect(() => {
    if (state?.rematchCode && state.rematchCode !== normalized) {
      router.push(mindreaderPath(state.rematchCode));
    }
  }, [normalized, router, state?.rematchCode]);

  async function act(body: Record<string, unknown>) {
    await action.mutateAsync(body).catch(() => undefined);
  }

  if (!state) {
    return (
      <main className="mx-auto max-w-3xl p-6 text-sm text-muted-foreground">
        {query.error instanceof Error ? query.error.message : error || "Loading Mindreader…"}
      </main>
    );
  }

  const cluePrompt = state.cluePrompts[Math.min(clueIndex, Math.max(state.cluePrompts.length - 1, 0))] ?? null;
  const clueDraft = cluePrompt
    ? (drafts[cluePrompt.id] ?? {
        clue: cluePrompt.clue,
        left: cluePrompt.leftLabel,
        right: cluePrompt.rightLabel,
        target: cluePrompt.targetCenter ?? 50,
      })
    : null;
  const cluesDone = state.cluePrompts.length > 0 && state.cluePrompts.every((prompt) => prompt.clue);
  const shownRevealIndex = state.hostControlsReveal ? state.revealIndex : revealIndex;
  const revealItem = state.reveal[Math.min(shownRevealIndex, Math.max(state.reveal.length - 1, 0))] ?? null;
  const guessTotal = MINDREADER_PROMPTS_PER_ROUND * Math.max(state.playerCount - 1, 1);
  const canBrowseReveal = !state.hostControlsReveal || Boolean(state.you?.isHost);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Mindreader</p>
          <h1 className="text-3xl font-semibold tracking-[0.3em]">{normalized}</h1>
        </div>
        {state.you?.isHost && state.phase !== "finished" ? (
          <StopGameButton
            pending={action.isPending}
            onStop={() => {
              void stopPlayGame(`/api/games/mindreader/${normalized}`)
                .then(() => router.push("/games"))
                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not stop the game"));
            }}
          />
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {!state.joined ? (
        <Card>
          <CardHeader>
            <CardTitle>Join this game</CardTitle>
            <CardDescription>Enter a name to play. Signed-in family members can join as themselves.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="guest-name">Display name</Label>
              <Input id="guest-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={24} />
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void act({ action: "join", displayName: name })}>Join</Button>
              <Button variant="outline" onClick={() => void act({ action: "join" })}>
                Join as myself
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {state.joined && state.phase === "lobby" ? (
        <Card>
          <CardHeader>
            <CardTitle>Lobby</CardTitle>
            <CardDescription>
              {state.playerCount} of 10 players. Share the code or QR code. The host starts when everyone is in.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {qr.data ? (
              // QR codes are generated as data URLs in the browser.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr.data} alt={`QR code for ${joinUrl}`} className="rounded-lg border bg-white p-2" />
            ) : null}
            <p className="break-all text-sm">{joinUrl}</p>
            <ul className="space-y-1 text-sm">
              {state.players.map((player) => (
                <li key={player.id}>
                  <PlayerName
                    name={player.displayName}
                    color={player.color}
                    suffix={`${player.isHost ? " · host" : ""}${player.you ? " · you" : ""}`}
                  />
                </li>
              ))}
            </ul>
            {state.you?.isHost ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="clue-seconds">Clue seconds</Label>
                  <Input
                    id="clue-seconds"
                    type="number"
                    defaultValue={state.clueSeconds}
                    onBlur={(event) => void act({ action: "settings", clueSeconds: Number(event.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="guess-seconds">Seconds per guess</Label>
                  <Input
                    id="guess-seconds"
                    type="number"
                    defaultValue={state.guessSeconds}
                    onBlur={(event) => void act({ action: "settings", guessSeconds: Number(event.target.value) })}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={state.hostControlsReveal}
                    onChange={(event) => void act({ action: "settings", hostControlsReveal: event.target.checked })}
                  />
                  Host moves through results for everyone
                </label>
                <Button onClick={() => void act({ action: "start" })} disabled={state.playerCount < 2}>
                  Start game
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Waiting for the host to start.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && state.phase === "clue" ? (
        <Card>
          <CardHeader>
            <CardTitle>Round {state.round}: write your clue</CardTitle>
            <CardDescription>
              Time left {remainingLabel(state.phaseEndsAt, now)}
              {state.cluePrompts.length
                ? ` · Clue ${Math.min(clueIndex, state.cluePrompts.length - 1) + 1} of ${state.cluePrompts.length}`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {cluesDone && clueIndex >= state.cluePrompts.length ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Your clues are in. The next stage starts when everyone is done.</p>
                <Button variant="outline" onClick={() => setClueIndex(0)}>
                  Review clues
                </Button>
              </div>
            ) : !cluePrompt || !clueDraft ? (
              <p className="text-sm text-muted-foreground">Waiting for the round to start.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex gap-2">
                  {state.cluePrompts.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`h-2.5 flex-1 rounded-full ${index === clueIndex ? "bg-primary" : item.clue ? "bg-primary/40" : "bg-muted"}`}
                      onClick={() => setClueIndex(index)}
                      aria-label={`Clue ${item.slot}`}
                    />
                  ))}
                </div>
                {state.round >= 2 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Left view"
                      value={clueDraft.left}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [cluePrompt.id]: { ...clueDraft, left: event.target.value },
                        }))
                      }
                    />
                    <Input
                      placeholder="Right view"
                      value={clueDraft.right}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [cluePrompt.id]: { ...clueDraft, right: event.target.value },
                        }))
                      }
                    />
                    <select
                      className="h-8 rounded-lg border bg-background px-2 text-sm sm:col-span-2"
                      value=""
                      onChange={(event) => {
                        const pair = MINDREADER_PAIRS[Number(event.target.value)];
                        if (!pair) {
                          return;
                        }
                        setDrafts((current) => ({
                          ...current,
                          [cluePrompt.id]: { ...clueDraft, left: pair[0], right: pair[1] },
                        }));
                      }}
                    >
                      <option value="">Pick a pair, or type your own</option>
                      {MINDREADER_PAIRS.map((pair, index) => (
                        <option key={pair.join("-")} value={index}>
                          {pair[0]} / {pair[1]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <MindreaderSpectrum
                  leftLabel={clueDraft.left || cluePrompt.leftLabel}
                  rightLabel={clueDraft.right || cluePrompt.rightLabel}
                  center={state.round === 3 ? clueDraft.target : (cluePrompt.targetCenter ?? 50)}
                  targetCenter={state.round === 3 ? clueDraft.target : (cluePrompt.targetCenter ?? 50)}
                  showTarget
                  interactive={state.round === 3}
                  onChange={(target) =>
                    setDrafts((current) => ({ ...current, [cluePrompt.id]: { ...clueDraft, target } }))
                  }
                />
                <Input
                  placeholder="Your clue"
                  value={clueDraft.clue}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [cluePrompt.id]: { ...clueDraft, clue: event.target.value },
                    }))
                  }
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={clueIndex === 0 || action.isPending}
                    onClick={() => setClueIndex((current) => Math.max(0, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={action.isPending}
                    onClick={() => {
                      void action
                        .mutateAsync({
                          action: "clue",
                          promptId: cluePrompt.id,
                          clue: clueDraft.clue,
                          leftLabel: clueDraft.left,
                          rightLabel: clueDraft.right,
                          targetCenter: clueDraft.target,
                        })
                        .then((next) => {
                          setClueIndex(firstUnansweredIndex(next.cluePrompts));
                        })
                        .catch(() => undefined);
                    }}
                  >
                    {clueIndex >= state.cluePrompts.length - 1 ? "Save clue" : "Save and next"}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && state.phase === "guess" ? (
        <Card>
          <CardHeader>
            <CardTitle>Round {state.round}: guess</CardTitle>
            <CardDescription>
              Time left {remainingLabel(state.phaseEndsAt, now)}
              {state.remainingGuesses ? ` · Guess ${guessTotal - state.remainingGuesses + 1} of ${guessTotal}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {state.guessPrompt ? (
              <>
                <p className="text-2xl font-semibold">{state.guessPrompt.clue || "(no clue)"}</p>
                <MindreaderSpectrum
                  leftLabel={state.guessPrompt.leftLabel}
                  rightLabel={state.guessPrompt.rightLabel}
                  center={guessCenter}
                  showTarget={false}
                  interactive
                  onChange={(center) => {
                    const promptId = state.guessPrompt?.id;
                    if (!promptId) {
                      return;
                    }
                    setGuessDrafts((current) => ({ ...current, [promptId]: center }));
                  }}
                />
                <Button
                  disabled={action.isPending}
                  onClick={() =>
                    void act({
                      action: "guess",
                      promptId: state.guessPrompt?.id,
                      center: guessCenter,
                      lock: true,
                    })
                  }
                >
                  Lock guess
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Your guesses are in. Results appear when everyone is done.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && (state.phase === "reveal" || state.phase === "finished") ? (
        <Card>
          <CardHeader>
            <CardTitle>{state.phase === "finished" ? "Final scores" : `Round ${state.round} reveal`}</CardTitle>
            {state.phase === "finished" ? (
              <CardDescription>Winner: {state.winners.join(", ") || "Tie"}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-1 text-sm">
              {state.players
                .slice()
                .sort((a, b) => b.score - a.score)
                .map((player) => (
                  <li key={player.id} className="flex justify-between">
                    <PlayerName name={player.displayName} color={player.color} />
                    <span>{player.score}</span>
                  </li>
                ))}
            </ul>
            {revealItem ? (
              <div className="space-y-3 rounded-xl border p-4">
                <p className="text-sm text-muted-foreground">
                  Result {Math.min(shownRevealIndex, state.reveal.length - 1) + 1} of {state.reveal.length}
                  {state.hostControlsReveal ? " · Host is controlling results" : ""}
                </p>
                <p className="text-lg font-semibold">{revealItem.prompt.clue || "(no clue)"}</p>
                <MindreaderSpectrum
                  leftLabel={revealItem.prompt.leftLabel}
                  rightLabel={revealItem.prompt.rightLabel}
                  center={revealItem.prompt.targetCenter ?? 50}
                  targetCenter={revealItem.prompt.targetCenter ?? 50}
                  showTarget
                  interactive={false}
                  guesses={revealItem.guesses.map((guess) => ({
                    id: guess.guesserId,
                    name: guess.guesserName,
                    color: guess.color,
                    center: guess.guessedCenter,
                    points: guess.points,
                  }))}
                  caption="The pie is the hidden target. Each named pointer is a guess."
                />
                {canBrowseReveal ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={shownRevealIndex === 0 || action.isPending}
                      onClick={() => {
                        const nextIndex = Math.max(0, shownRevealIndex - 1);
                        if (state.hostControlsReveal) {
                          void act({ action: "reveal", index: nextIndex });
                          return;
                        }
                        setRevealIndex(nextIndex);
                      }}
                    >
                      Previous result
                    </Button>
                    <Button
                      variant="outline"
                      disabled={shownRevealIndex >= state.reveal.length - 1 || action.isPending}
                      onClick={() => {
                        const nextIndex = Math.min(state.reveal.length - 1, shownRevealIndex + 1);
                        if (state.hostControlsReveal) {
                          void act({ action: "reveal", index: nextIndex });
                          return;
                        }
                        setRevealIndex(nextIndex);
                      }}
                    >
                      Next result
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Waiting for the host to show the next result.</p>
                )}
              </div>
            ) : null}
            {state.you?.isHost && state.phase === "reveal" ? (
              <Button onClick={() => void act({ action: "advance" })}>
                {state.round >= 3 ? "Finish game" : "Next round"}
              </Button>
            ) : null}
            {state.you?.isHost && state.phase === "finished" ? (
              <Button
                onClick={() => {
                  void fetch(`/api/games/mindreader/${normalized}`, {
                    method: "POST",
                    credentials: "include",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ action: "rematch" }),
                  })
                    .then(async (response) => {
                      const body = (await response.json()) as { path?: string; error?: string };
                      if (!response.ok || !body.path) {
                        throw new Error(body.error || "Could not start another game");
                      }
                      router.push(body.path);
                    })
                    .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not rematch"));
                }}
              >
                Play again
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
