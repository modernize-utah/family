"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { StopGameButton, stopPlayGame } from "@/components/stop-game-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNow } from "@/hooks/use-now";
import { FITWORD_ROUND3_VARIANTS, fitwordPath, normalizeGameCode } from "@/lib/fitword";
import type { FitwordState } from "@/server/games/fitword-types";

const VARIANT_LABELS: Record<(typeof FITWORD_ROUND3_VARIANTS)[number], string> = {
  judge: "Author as judge",
  "guess-author": "Guess the author",
  reverse: "Reverse adjectives",
  targeted: "Targeted player",
  constraint: "Word constraint",
};

async function playRequest(code: string, init?: RequestInit): Promise<FitwordState> {
  const response = await fetch(`/api/games/fitword/${normalizeGameCode(code)}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json().catch(() => null)) as { error?: string; state?: FitwordState } | null;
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

function AdjectiveChips({ one, two, three }: { one: string; two: string; three: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {[one, two, three].filter(Boolean).map((adjective) => (
        <span key={adjective} className="rounded-full border px-3 py-1 text-sm font-medium">
          {adjective}
        </span>
      ))}
    </div>
  );
}

export function FitwordPlay({ code }: { code: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const normalized = normalizeGameCode(code);
  const now = useNow(500).getTime();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { word: string; a1: string; a2: string; a3: string }>>({});
  const joinUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return fitwordPath(normalized);
    }
    return `${window.location.origin}${fitwordPath(normalized)}`;
  }, [normalized]);
  const query = useQuery({
    queryKey: ["fitword", normalized],
    queryFn: () => playRequest(normalized),
    refetchInterval: 1000,
  });
  const qr = useQuery({
    queryKey: ["fitword-qr", joinUrl],
    queryFn: () => QRCode.toDataURL(joinUrl, { margin: 1, width: 180 }),
  });
  const action = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      playRequest(normalized, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async (next) => {
      setError("");
      queryClient.setQueryData(["fitword", normalized], next);
    },
    onError: (caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update the game"),
  });
  const state = query.data ?? null;

  useEffect(() => {
    if (state?.rematchCode && state.rematchCode !== normalized) {
      router.push(fitwordPath(state.rematchCode));
    }
  }, [normalized, router, state?.rematchCode]);

  async function act(body: Record<string, unknown>) {
    await action.mutateAsync(body).catch(() => undefined);
  }

  if (!state) {
    return (
      <main className="mx-auto max-w-3xl p-6 text-sm text-muted-foreground">
        {query.error instanceof Error ? query.error.message : error || "Loading Fitword…"}
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Fitword</p>
          <h1 className="text-3xl font-semibold tracking-[0.3em]">{normalized}</h1>
        </div>
        {state.you?.isHost && state.phase !== "finished" ? (
          <StopGameButton
            pending={action.isPending}
            onStop={() => {
              void stopPlayGame(`/api/games/fitword/${normalized}`)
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
                  {player.displayName}
                  {player.isHost ? " · host" : ""}
                  {player.you ? " · you" : ""}
                </li>
              ))}
            </ul>
            {state.you?.isHost ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="write-seconds">Write seconds</Label>
                  <Input
                    id="write-seconds"
                    type="number"
                    defaultValue={state.writeSeconds}
                    onBlur={(event) => void act({ action: "settings", writeSeconds: Number(event.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="vote-seconds">Seconds per vote</Label>
                  <Input
                    id="vote-seconds"
                    type="number"
                    defaultValue={state.voteSeconds}
                    onBlur={(event) => void act({ action: "settings", voteSeconds: Number(event.target.value) })}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="round3-variant">Round 3 variant</Label>
                  <select
                    id="round3-variant"
                    className="h-8 w-full rounded-lg border bg-background px-2 text-sm"
                    value={state.round3Variant}
                    onChange={(event) => void act({ action: "settings", round3Variant: event.target.value })}
                  >
                    {FITWORD_ROUND3_VARIANTS.map((variant) => (
                      <option key={variant} value={variant}>
                        {VARIANT_LABELS[variant]}
                      </option>
                    ))}
                  </select>
                </div>
                <Button onClick={() => void act({ action: "start" })} disabled={state.playerCount < 2}>
                  Start game
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Waiting for the host to start. Round 3: {VARIANT_LABELS[state.round3Variant]}.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && (state.phase === "write" || state.phase === "answer") ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Round {state.round}: {state.phase === "write" ? (state.round === 1 ? "write a fitting word" : "write adjectives") : "write a fitting word"}
            </CardTitle>
            <CardDescription>Time left {remainingLabel(state.phaseEndsAt, now)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {state.writePrompts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Waiting for the other players.</p>
            ) : (
              state.writePrompts.map((prompt) => {
                const draft = drafts[prompt.id] ?? {
                  word: prompt.word,
                  a1: prompt.adjective1,
                  a2: prompt.adjective2,
                  a3: prompt.adjective3,
                };
                const writingAdjectives = state.phase === "write" && state.round > 1;
                return (
                  <div key={prompt.id} className="space-y-3 rounded-xl border p-4">
                    <p className="text-sm font-medium">
                      Prompt {prompt.slot}
                      {prompt.seedWord ? ` · ${prompt.seedWord}` : ""}
                      {prompt.constraintText ? ` · must be a ${prompt.constraintText}` : ""}
                      {prompt.targetPlayerName && state.round === 3 ? ` · for ${prompt.targetPlayerName}` : ""}
                    </p>
                    {writingAdjectives ? (
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          placeholder="Adjective 1"
                          value={draft.a1}
                          maxLength={24}
                          onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, a1: event.target.value } }))}
                        />
                        <Input
                          placeholder="Adjective 2"
                          value={draft.a2}
                          maxLength={24}
                          onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, a2: event.target.value } }))}
                        />
                        <Input
                          placeholder="Adjective 3"
                          value={draft.a3}
                          maxLength={24}
                          onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, a3: event.target.value } }))}
                        />
                      </div>
                    ) : (
                      <>
                        {prompt.seedWord ? <p className="text-lg font-semibold">{prompt.seedWord}</p> : <AdjectiveChips one={prompt.adjective1} two={prompt.adjective2} three={prompt.adjective3} />}
                        <Input
                          placeholder="One word that fits"
                          value={draft.word}
                          maxLength={32}
                          onChange={(event) => setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, word: event.target.value } }))}
                        />
                      </>
                    )}
                    <Button
                      onClick={() =>
                        void act(
                          writingAdjectives
                            ? {
                                action: "write",
                                promptId: prompt.id,
                                adjective1: draft.a1,
                                adjective2: draft.a2,
                                adjective3: draft.a3,
                              }
                            : state.phase === "answer"
                              ? { action: "answer", promptId: prompt.id, word: draft.word }
                              : { action: "write", promptId: prompt.id, word: draft.word },
                        )
                      }
                    >
                      Save
                    </Button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && (state.phase === "vote" || state.phase === "judge") ? (
        <Card>
          <CardHeader>
            <CardTitle>Round {state.round}: {state.phase === "judge" ? "pick the best word" : "vote"}</CardTitle>
            <CardDescription>
              Time left {remainingLabel(state.phaseEndsAt, now)}
              {state.remainingVotes ? ` · ${state.remainingVotes} left` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {state.votePrompt ? (
              <>
                {state.votePrompt.seedWord ? <p className="text-lg font-semibold">{state.votePrompt.seedWord}</p> : <AdjectiveChips one={state.votePrompt.adjective1} two={state.votePrompt.adjective2} three={state.votePrompt.adjective3} />}
                {state.votePrompt.constraintText ? (
                  <p className="text-sm text-muted-foreground">Must be a {state.votePrompt.constraintText}.</p>
                ) : null}
                <div className="grid gap-2">
                  {state.votePrompt.ballots.map((ballot) => (
                    <Button
                      key={ballot.id}
                      variant="outline"
                      className="justify-start"
                      onClick={() => void act({ action: "vote", promptId: state.votePrompt?.id, answerId: ballot.id })}
                    >
                      {ballot.text}
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Waiting for the other players to finish.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && state.phase === "identify" ? (
        <Card>
          <CardHeader>
            <CardTitle>Round {state.round}: who wrote it?</CardTitle>
            <CardDescription>
              Time left {remainingLabel(state.phaseEndsAt, now)}
              {state.remainingVotes ? ` · ${state.remainingVotes} left` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {state.identifyPrompt ? (
              <>
                <AdjectiveChips
                  one={state.identifyPrompt.adjective1}
                  two={state.identifyPrompt.adjective2}
                  three={state.identifyPrompt.adjective3}
                />
                <p className="text-xl font-semibold">{state.identifyPrompt.text}</p>
                <div className="grid gap-2">
                  {state.identifyPrompt.players.map((player) => (
                    <Button
                      key={player.id}
                      variant="outline"
                      className="justify-start"
                      onClick={() =>
                        void act({
                          action: "identify",
                          promptId: state.identifyPrompt?.promptId,
                          answerId: state.identifyPrompt?.answerId,
                          pickedPlayerId: player.id,
                        })
                      }
                    >
                      {player.displayName}
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Waiting for the other players to finish.</p>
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
              <div key={item.promptId} className="space-y-2 rounded-xl border p-4">
                <p className="text-sm text-muted-foreground">
                  {item.adjectiveAuthorName}
                  {item.seedWord ? ` · ${item.seedWord}` : ""}
                  {item.constraintText ? ` · ${item.constraintText}` : ""}
                </p>
                {item.seedWord ? null : <AdjectiveChips one={item.adjective1} two={item.adjective2} three={item.adjective3} />}
                <ul className="text-sm">
                  {item.answers.map((answer) => (
                    <li key={answer.answerId}>
                      {answer.word} · {answer.authorName} · {answer.votes} votes
                      {answer.bonus ? " · winner" : ""}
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
                  void fetch(`/api/games/fitword/${normalized}`, {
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
