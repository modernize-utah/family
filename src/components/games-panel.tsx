"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dices } from "lucide-react";
import { GameJoinForm } from "@/components/game-join-form";
import { StopGameButton } from "@/components/stop-game-button";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { OpenFamilyGame } from "@/lib/games";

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
      <div className="grid gap-2 md:grid-cols-3">
        <Card size="sm">
          <CardHeader>
            <CardTitle>{title} games</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-semibold">{scores?.totals.games ?? 0}</CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardTitle>{title} wins</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-semibold">{scores?.totals.wins ?? 0}</CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardTitle>{title} points</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-semibold">{scores?.totals.points ?? 0}</CardContent>
        </Card>
      </div>
      <Card size="sm">
        <CardHeader>
          <CardTitle>{title} standings</CardTitle>
          <CardDescription>Long-term {title} scores for signed-in members.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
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
      <Card size="sm">
        <CardHeader>
          <CardTitle>{title} recent results</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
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

function GameCard({
  title,
  description,
  pending,
  error,
  onHost,
}: {
  title: string;
  description: string;
  pending: boolean;
  error: Error | null;
  onHost: () => void;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Dices className="size-4" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          <Button size="sm" onClick={onHost} disabled={pending}>
            {pending ? "Hosting…" : "Host"}
          </Button>
        </CardAction>
      </CardHeader>
      {error ? <CardContent className="text-sm text-destructive">{error.message}</CardContent> : null}
    </Card>
  );
}

export function GamesPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const openGames = useQuery({
    queryKey: ["games", "open"],
    queryFn: () => api<{ games: OpenFamilyGame[] }>("/api/v1/games/open"),
    refetchInterval: 8000,
  });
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
  const yahtzeeScores = useQuery({
    queryKey: ["games", "yahtzee", "scores"],
    queryFn: () => api<Scores>("/api/v1/games/yahtzee/scores"),
  });
  const createYahtzee = useMutation({
    mutationFn: (mode: "host" | "players") =>
      api<{ path: string }>("/api/v1/games/yahtzee", { method: "POST", body: JSON.stringify({ mode }) }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["games"] });
      router.push(created.path);
    },
  });
  const stopGame = useMutation({
    mutationFn: (gameId: string) => api<{ stopped: boolean }>(`/api/v1/games/${gameId}/stop`, { method: "POST" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["games"] });
    },
  });
  const lobbies = openGames.data?.games ?? [];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Games</h1>
        <p className="text-sm text-muted-foreground">
          Host a game, or join with a 4-letter code. Guests can join without signing in.
        </p>
      </div>
      {lobbies.length > 0 ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Open games</CardTitle>
            <CardDescription>Join or open a family game that is still going. Remove a game to stop it.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {lobbies.map((game) => (
              <div key={game.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-muted">
                <Link href={game.path} className="flex min-w-0 flex-1 items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="font-medium">{game.title}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {game.hostName} hosting · {game.playerCount} {game.playerCount === 1 ? "player" : "players"}
                      {game.status === "playing" ? " · playing" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-medium text-primary">{game.status === "playing" ? "Open" : "Join"}</span>
                </Link>
                <StopGameButton
                  label="Remove"
                  pending={stopGame.isPending}
                  onStop={() => stopGame.mutate(game.id)}
                />
              </div>
            ))}
            {stopGame.error ? <p className="px-2 text-sm text-destructive">{stopGame.error.message}</p> : null}
          </CardContent>
        </Card>
      ) : null}
      <Card size="sm">
        <CardHeader>
          <CardTitle>Join with a code</CardTitle>
        </CardHeader>
        <CardContent>
          <GameJoinForm idPrefix="games-join" compact />
        </CardContent>
      </Card>
      <GameCard
        title="Mindreader"
        description="A Wavelength-style spectrum game. Host a lobby, share the 4-letter code or QR code, and play three rounds."
        pending={createMindreader.isPending}
        error={createMindreader.error}
        onHost={() => createMindreader.mutate()}
      />
      <GameCard
        title="Know Me?"
        description="Answer personal questions, spot the true answers, vote most-likely, and guess who wrote each line."
        pending={createKnowMe.isPending}
        error={createKnowMe.error}
        onHost={() => createKnowMe.mutate()}
      />
      <GameCard
        title="Fitword"
        description="Write one word that fits three adjectives, then vote on the best fit. The host picks a Round 3 variant."
        pending={createFitword.isPending}
        error={createFitword.error}
        onHost={() => createFitword.mutate()}
      />
      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Dices className="size-4" />
            Yahtzee
          </CardTitle>
          <CardDescription>
            Keep a live score card. The scorekeeper can add family members or guests, or each player can join with a
            4-letter code and fill in their own scores.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => createYahtzee.mutate("host")} disabled={createYahtzee.isPending}>
            {createYahtzee.isPending ? "Hosting…" : "Scorekeeper card"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => createYahtzee.mutate("players")}
            disabled={createYahtzee.isPending}
          >
            Everyone scores
          </Button>
          {createYahtzee.error ? <p className="basis-full text-sm text-destructive">{createYahtzee.error.message}</p> : null}
        </CardContent>
      </Card>
      <ScoreBlock title="Mindreader" scores={mindreaderScores.data} />
      <ScoreBlock title="Know Me?" scores={knowMeScores.data} />
      <ScoreBlock title="Fitword" scores={fitwordScores.data} />
      <ScoreBlock title="Yahtzee" scores={yahtzeeScores.data} />
    </div>
  );
}
