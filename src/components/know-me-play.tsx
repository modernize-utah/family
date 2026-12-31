"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useNow } from "@/hooks/use-now";
import { knowMePath, normalizeGameCode } from "@/lib/know-me";
import type { KnowMeState } from "@/server/games/know-me-types";

async function playRequest(code: string, init?: RequestInit): Promise<KnowMeState> {
  const response = await fetch(`/api/games/know-me/${normalizeGameCode(code)}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json().catch(() => null)) as { error?: string; state?: KnowMeState } | null;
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

function promptSaved(prompt: KnowMeState["answerPrompts"][number]): boolean {
  if (prompt.kind === "scale") {
    return prompt.scaleValue != null;
  }
  if (prompt.kind === "most-likely") {
    return Boolean(prompt.pickedPlayerId);
  }
  return Boolean(prompt.answerText);
}

function draftMatchesSaved(
  prompt: KnowMeState["answerPrompts"][number],
  draft: { text: string; scale: number; picked: string },
): boolean {
  if (prompt.kind === "scale") {
    return prompt.scaleValue === draft.scale;
  }
  if (prompt.kind === "most-likely") {
    return prompt.pickedPlayerId === draft.picked;
  }
  return prompt.answerText === draft.text.trim();
}

export function KnowMePlay({ code }: { code: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const normalized = normalizeGameCode(code);
  const now = useNow(500).getTime();
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { text: string; scale: number; picked: string }>>({});
  const [savingPromptId, setSavingPromptId] = useState("");
  const joinUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return knowMePath(normalized);
    }
    return `${window.location.origin}${knowMePath(normalized)}`;
  }, [normalized]);
  const query = useQuery({
    queryKey: ["know-me", normalized],
    queryFn: async () => {
      const next = await playRequest(normalized);
      const current = queryClient.getQueryData<KnowMeState>(["know-me", normalized]);
      if (current && next.version < current.version) {
        return current;
      }
      return next;
    },
    refetchInterval: 1000,
  });
  const qr = useQuery({
    queryKey: ["know-me-qr", joinUrl],
    queryFn: () => QRCode.toDataURL(joinUrl, { margin: 1, width: 180 }),
  });
  const action = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      playRequest(normalized, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async (next) => {
      setError("");
      const current = queryClient.getQueryData<KnowMeState>(["know-me", normalized]);
      if (!current || next.version >= current.version) {
        queryClient.setQueryData(["know-me", normalized], next);
      }
    },
    onError: (caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update the game"),
  });
  const state = query.data ?? null;

  useEffect(() => {
    if (state?.rematchCode && state.rematchCode !== normalized) {
      router.push(knowMePath(state.rematchCode));
    }
  }, [normalized, router, state?.rematchCode]);

  async function act(body: Record<string, unknown>) {
    await action.mutateAsync(body).catch(() => undefined);
  }

  if (!state) {
    return (
      <main className="mx-auto max-w-3xl p-6 text-sm text-muted-foreground">
        {query.error instanceof Error ? query.error.message : error || "Loading Know Me?…"}
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
      <div>
        <p className="text-sm text-muted-foreground">Know Me?</p>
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
                  <Label htmlFor="answer-seconds">Answer seconds</Label>
                  <Input
                    id="answer-seconds"
                    type="number"
                    defaultValue={state.answerSeconds}
                    onBlur={(event) => void act({ action: "settings", answerSeconds: Number(event.target.value) })}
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
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="round2-format">Round 2 format</Label>
                  <select
                    id="round2-format"
                    className="h-8 w-full rounded-lg border bg-background px-2 text-sm"
                    value={state.round2Format}
                    onChange={(event) => void act({ action: "settings", round2Format: event.target.value })}
                  >
                    <option value="a">A · Most likely and a 1-10 rating</option>
                    <option value="b">B · Two most-likely votes</option>
                    <option value="c">C · Two 1-10 ratings</option>
                  </select>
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

      {state.joined && state.phase === "answer" ? (
        <Card>
          <CardHeader>
            <CardTitle>Round {state.round}: answer</CardTitle>
            <CardDescription>Time left {remainingLabel(state.phaseEndsAt, now)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {state.answerPrompts.length > 0 && state.answerPrompts.every(promptSaved) ? (
              <p className="text-sm text-muted-foreground">Saved. Waiting for the other players.</p>
            ) : null}
            {state.answerPrompts.map((prompt) => {
              const draft = drafts[prompt.id] ?? {
                text: prompt.answerText,
                scale: prompt.scaleValue ?? 5,
                picked: prompt.pickedPlayerId ?? "",
              };
              const saved = promptSaved(prompt) && draftMatchesSaved(prompt, draft);
              const saving = savingPromptId === prompt.id;
              return (
                <div key={prompt.id} className="space-y-3 rounded-xl border p-4">
                  <p className="text-sm font-medium">{prompt.text}</p>
                  {prompt.kind === "obscure" || prompt.kind === "who-wrote" ? (
                    <Input
                      placeholder="Your answer"
                      value={draft.text}
                      maxLength={80}
                      onChange={(event) =>
                        setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, text: event.target.value } }))
                      }
                    />
                  ) : null}
                  {prompt.kind === "scale" ? (
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{prompt.scaleLow}</span>
                        <span>{draft.scale}</span>
                        <span>{prompt.scaleHigh}</span>
                      </div>
                      <Slider
                        min={1}
                        max={10}
                        step={1}
                        value={[draft.scale]}
                        onValueChange={(value) =>
                          setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, scale: value[0] ?? 5 } }))
                        }
                      />
                    </div>
                  ) : null}
                  {prompt.kind === "most-likely" ? (
                    <div className="flex flex-wrap gap-2">
                      {state.players.map((player) => (
                        <Button
                          key={player.id}
                          variant={draft.picked === player.id ? "default" : "outline"}
                          onClick={() =>
                            setDrafts((current) => ({ ...current, [prompt.id]: { ...draft, picked: player.id } }))
                          }
                        >
                          {player.displayName}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  <div className="flex items-center gap-3">
                    <Button
                      disabled={saving || action.isPending}
                      onClick={() => {
                        setSavingPromptId(prompt.id);
                        void act({
                          action: "answer",
                          promptId: prompt.id,
                          text: draft.text,
                          scaleValue: draft.scale,
                          pickedPlayerId: draft.picked,
                        }).finally(() => setSavingPromptId(""));
                      }}
                    >
                      {saving ? "Saving…" : saved ? "Saved" : "Save answer"}
                    </Button>
                    {saved ? <p className="text-sm text-muted-foreground">Saved</p> : null}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {state.joined && state.preparing ? (
        <Card>
          <CardHeader>
            <CardTitle>Preparing questions</CardTitle>
            <CardDescription>Writing decoy answers. This should only take a moment.</CardDescription>
          </CardHeader>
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
                {state.guessPrompt.kind === "obscure" ? (
                  <>
                    <p className="text-sm text-muted-foreground">{state.guessPrompt.authorName}</p>
                    <p className="text-xl font-semibold">{state.guessPrompt.text}</p>
                    <div className="grid gap-2">
                      {state.guessPrompt.choices.map((choice) => (
                        <Button
                          key={choice}
                          variant="outline"
                          onClick={() =>
                            void act({
                              action: "guess",
                              promptId: state.guessPrompt?.id,
                              targetPlayerId: state.guessPrompt?.authorId,
                              choiceText: choice,
                            })
                          }
                        >
                          {choice}
                        </Button>
                      ))}
                    </div>
                  </>
                ) : null}
                {state.guessPrompt.kind === "scale" ? (
                  <>
                    <p className="text-xl font-semibold">{state.guessPrompt.text}</p>
                    <p className="text-sm text-muted-foreground">Who rated themselves highest?</p>
                    <div className="flex flex-wrap gap-2">
                      {state.players.map((player) => (
                        <Button
                          key={player.id}
                          variant="outline"
                          onClick={() =>
                            void act({
                              action: "guess",
                              promptId: state.guessPrompt?.id,
                              pickedPlayerId: player.id,
                            })
                          }
                        >
                          {player.displayName}
                        </Button>
                      ))}
                    </div>
                  </>
                ) : null}
                {state.guessPrompt.kind === "who-wrote" ? (
                  <>
                    <p className="text-xl font-semibold">{state.guessPrompt.text}</p>
                    <p className="text-sm text-muted-foreground">
                      Who wrote:{" "}
                      {state.guessPrompt.answers.find((answer) => answer.targetPlayerId === state.guessPrompt?.authorId)
                        ?.text || "this answer"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {state.players
                        .filter((player) => player.id !== state.you?.id)
                        .map((player) => (
                          <Button
                            key={player.id}
                            variant="outline"
                            onClick={() =>
                              void act({
                                action: "guess",
                                promptId: state.guessPrompt?.id,
                                targetPlayerId: state.guessPrompt?.authorId,
                                pickedPlayerId: player.id,
                              })
                            }
                          >
                            {player.displayName}
                          </Button>
                        ))}
                    </div>
                  </>
                ) : null}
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
              <div key={item.promptId + item.authorName} className="space-y-2 rounded-xl border p-4">
                <p className="text-sm text-muted-foreground">{item.authorName || "Everyone"}</p>
                <p className="font-medium">{item.text}</p>
                {item.trueAnswer ? <p className="text-sm">True answer: {item.trueAnswer}</p> : null}
                {item.votes.length > 0 ? (
                  <ul className="text-sm">
                    {item.votes.map((vote) => (
                      <li key={vote.playerName}>
                        {vote.playerName} picked {vote.pickedName}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.ratings.length > 0 ? (
                  <ul className="text-sm">
                    {item.ratings.map((rating) => (
                      <li key={rating.playerName}>
                        {rating.playerName}: {rating.value ?? "—"}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.guesses.length > 0 ? (
                  <ul className="text-sm">
                    {item.guesses.map((guess) => (
                      <li key={`${guess.guesserName}-${guess.choice}`}>
                        {guess.guesserName}: {guess.choice || "(no guess)"} · {guess.points} pts
                      </li>
                    ))}
                  </ul>
                ) : null}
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
                  void fetch(`/api/games/know-me/${normalized}`, {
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
