"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { MindreaderSpectrum } from "@/components/mindreader-spectrum";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNow } from "@/hooks/use-now";
import { MINDREADER_PAIRS, mindreaderPath, normalizeGameCode } from "@/lib/mindreader";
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

export function MindreaderPlay({ code }: { code: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const normalized = normalizeGameCode(code);
  const now = useNow(500).getTime();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { clue: string; left: string; right: string; target: number }>>({});
  const [guessCenter, setGuessCenter] = useState(50);
  const [guessPromptId, setGuessPromptId] = useState<string | null>(null);
  const joinUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return mindreaderPath(normalized);
    }
    return `${window.location.origin}${mindreaderPath(normalized)}`;
  }, [normalized]);
  const query = useQuery({
    queryKey: ["mindreader", normalized],
    queryFn: () => playRequest(normalized),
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
      queryClient.setQueryData(["mindreader", normalized], next);
    },
    onError: (caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update the game"),
  });
  const state = query.data ?? null;

  if (state?.guessPrompt?.id && state.guessPrompt.id !== guessPromptId) {
    setGuessPromptId(state.guessPrompt.id);
    setGuessCenter(state.guessDraft ?? 50);
  }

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

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div>
        <p className="text-sm text-muted-foreground">Mindreader</p>
        <h1 className="text-3xl font-semibold tracking-[0.3em]">{normalized}</h1>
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
                  {player.displayName}
                  {player.isHost ? " · host" : ""}
                  {player.you ? " · you" : ""}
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
            <CardTitle>
              Round {state.round}: write your clues
            </CardTitle>
            <CardDescription>Time left {remainingLabel(state.phaseEndsAt, now)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {state.cluePrompts.map((prompt) => {
              const draft = drafts[prompt.id] ?? {
                clue: prompt.clue,
                left: prompt.leftLabel,
                right: prompt.rightLabel,
                target: prompt.targetCenter ?? 50,
              };
              return (
                <div key={prompt.id} className="space-y-3 rounded-xl border p-4">
                  <p className="text-sm font-medium">Clue {prompt.slot}</p>
                  {state.round >= 2 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        placeholder="Left view"
                        value={draft.left}
                        onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, left: event.target.value } }))}
                      />
                      <Input
                        placeholder="Right view"
                        value={draft.right}
                        onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, right: event.target.value } }))}
                      />
                      <select
                        className="h-8 rounded-lg border bg-background px-2 text-sm sm:col-span-2"
                        defaultValue=""
                        onChange={(event) => {
                          const pair = MINDREADER_PAIRS[Number(event.target.value)];
                          if (!pair) {
                            return;
                          }
                          setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, left: pair[0], right: pair[1] } }));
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
                    leftLabel={draft.left || prompt.leftLabel}
                    rightLabel={draft.right || prompt.rightLabel}
                    center={state.round === 3 ? draft.target : (prompt.targetCenter ?? 50)}
                    showTarget
                    interactive={state.round === 3}
                    onChange={(target) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, target } }))}
                  />
                  <Input
                    placeholder="Your clue"
                    value={draft.clue}
                    onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, clue: event.target.value } }))}
                  />
                  <Button
                    onClick={() =>
                      void act({
                        action: "clue",
                        promptId: prompt.id,
                        clue: draft.clue,
                        leftLabel: draft.left,
                        rightLabel: draft.right,
                        targetCenter: draft.target,
                      })
                    }
                  >
                    {prompt.clue ? "Update clue" : "Save clue"}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && state.phase === "guess" ? (
        <Card>
          <CardHeader>
            <CardTitle>Round {state.round}: guess</CardTitle>
            <CardDescription>
              Time left {remainingLabel(state.phaseEndsAt, now)}
              {state.remainingGuesses ? ` · ${state.remainingGuesses} guesses left` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {state.guessPrompt ? (
              <>
                <p className="text-sm text-muted-foreground">{state.guessPrompt.authorName}&apos;s clue</p>
                <p className="text-xl font-semibold">{state.guessPrompt.clue || "(no clue)"}</p>
                <MindreaderSpectrum
                  leftLabel={state.guessPrompt.leftLabel}
                  rightLabel={state.guessPrompt.rightLabel}
                  center={guessCenter}
                  showTarget={false}
                  interactive
                  onChange={setGuessCenter}
                />
                <Button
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
              <p className="text-sm text-muted-foreground">Waiting for the other players to finish guessing.</p>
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
                    <span>{player.displayName}</span>
                    <span>{player.score}</span>
                  </li>
                ))}
            </ul>
            {state.reveal.map((item) => (
              <div key={item.prompt.id} className="space-y-2 rounded-xl border p-4">
                <p className="text-sm text-muted-foreground">
                  {item.prompt.authorName}: {item.prompt.clue || "(no clue)"}
                </p>
                <MindreaderSpectrum
                  leftLabel={item.prompt.leftLabel}
                  rightLabel={item.prompt.rightLabel}
                  center={item.prompt.targetCenter ?? 50}
                  showTarget
                  interactive={false}
                  caption="This was the hidden target."
                />
                <ul className="text-sm">
                  {item.guesses.map((guess) => (
                    <li key={`${guess.promptId}-${guess.guesserId}`}>
                      {guess.guesserName}: {guess.points} pts
                    </li>
                  ))}
                </ul>
              </div>
            ))}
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
