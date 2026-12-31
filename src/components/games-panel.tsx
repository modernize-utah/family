"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dices } from "lucide-react";
import { GameJoinForm } from "@/components/game-join-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

type Scores = {
  history: Array<{
    id: string;
    displayName: string;
    score: number;
    placement: number;
    won: boolean;
    playerCount: number;
    playedAt: string;
  }>;
  standings: Array<{ personId: string; displayName: string; games: number; wins: number; points: number }>;
  totals: { games: number; wins: number; points: number };
};

function ScoreBlock({ title, scores }: { title: string; scores: Scores | undefined }) {
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{title} games</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{scores?.totals.games ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{title} wins</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{scores?.totals.wins ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{title} points</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{scores?.totals.points ?? 0}</CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{title} standings</CardTitle>
          <CardDescription>Long-term {title} scores for signed-in members.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(scores?.standings ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No finished games yet.</p>
          ) : (
            scores?.standings.map((row) => (
              <div key={row.personId} className="flex items-center justify-between text-sm">
                <span>{row.displayName}</span>
                <span className="text-muted-foreground">
                  {row.wins} wins · {row.points} pts · {row.games} games
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{title} recent results</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(scores?.history ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Finish a game to save your score.</p>
          ) : (
            scores?.history.map((row) => (
              <div key={row.id} className="flex items-center justify-between text-sm">
                <span>
                  {row.won ? "Won" : `Place ${row.placement}`} · {row.score} pts
                </span>
                <span className="text-muted-foreground">{new Date(row.playedAt).toLocaleString()}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}

export function GamesPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mindreaderScores = useQuery({
    queryKey: ["games", "mindreader", "scores"],
    queryFn: () => api<Scores>("/api/v1/games/mindreader/scores"),
  });
  const knowMeScores = useQuery({
    queryKey: ["games", "know-me", "scores"],
    queryFn: () => api<Scores>("/api/v1/games/know-me/scores"),
  });
  const createMindreader = useMutation({
    mutationFn: () => api<{ path: string }>("/api/v1/games/mindreader", { method: "POST" }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["games"] });
      router.push(created.path);
    },
  });
  const createKnowMe = useMutation({
    mutationFn: () => api<{ path: string }>("/api/v1/games/know-me", { method: "POST" }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["games"] });
      router.push(created.path);
    },
  });
  const fitwordScores = useQuery({
    queryKey: ["games", "fitword", "scores"],
    queryFn: () => api<Scores>("/api/v1/games/fitword/scores"),
  });
  const createFitword = useMutation({
    mutationFn: () => api<{ path: string }>("/api/v1/games/fitword", { method: "POST" }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["games"] });
      router.push(created.path);
    },
  });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Games</h1>
        <p className="text-sm text-muted-foreground">
          Host a game, or join with a 4-letter code. Guests can join without signing in.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Dices className="size-5" />
            Mindreader
          </CardTitle>
          <CardDescription>
            A Wavelength-style spectrum game. Host a lobby, share the 4-letter code or QR code, and play three rounds.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <Button onClick={() => createMindreader.mutate()} disabled={createMindreader.isPending}>
              {createMindreader.isPending ? "Hosting…" : "Host"}
            </Button>
            {createMindreader.error ? <p className="mt-2 text-sm text-destructive">{createMindreader.error.message}</p> : null}
          </div>
          <GameJoinForm idPrefix="mindreader-join" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Dices className="size-5" />
            Know Me?
          </CardTitle>
          <CardDescription>
            Answer personal questions, spot the true answers, vote most-likely, and guess who wrote each line.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <Button onClick={() => createKnowMe.mutate()} disabled={createKnowMe.isPending}>
              {createKnowMe.isPending ? "Hosting…" : "Host"}
            </Button>
            {createKnowMe.error ? <p className="mt-2 text-sm text-destructive">{createKnowMe.error.message}</p> : null}
          </div>
          <GameJoinForm idPrefix="know-me-join" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Dices className="size-5" />
            Fitword
          </CardTitle>
          <CardDescription>
            Write one word that fits three adjectives, then vote on the best fit. The host picks a Round 3 variant.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <Button onClick={() => createFitword.mutate()} disabled={createFitword.isPending}>
              {createFitword.isPending ? "Hosting…" : "Host"}
            </Button>
            {createFitword.error ? <p className="mt-2 text-sm text-destructive">{createFitword.error.message}</p> : null}
          </div>
          <GameJoinForm idPrefix="fitword-join" />
        </CardContent>
      </Card>
      <ScoreBlock title="Mindreader" scores={mindreaderScores.data} />
      <ScoreBlock title="Know Me?" scores={knowMeScores.data} />
      <ScoreBlock title="Fitword" scores={fitwordScores.data} />
    </div>
  );
}
