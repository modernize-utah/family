"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dices } from "lucide-react";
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

export function GamesPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const scores = useQuery({
    queryKey: ["games", "mindreader", "scores"],
    queryFn: () => api<Scores>("/api/v1/games/mindreader/scores"),
  });
  const create = useMutation({
    mutationFn: () => api<{ path: string }>("/api/v1/games/mindreader", { method: "POST" }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["games"] });
      router.push(created.path);
    },
  });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Games</h1>
        <p className="text-sm text-muted-foreground">Play together with family members and guests. No guest login needed.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Dices className="size-5" />
            Mindreader
          </CardTitle>
          <CardDescription>
            A Wavelength-style spectrum game. Create a lobby, share the 4-letter code or QR code, and play three rounds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => create.mutate()} disabled={create.isPending}>
            {create.isPending ? "Creating…" : "Create Mindreader game"}
          </Button>
          {create.error ? <p className="mt-2 text-sm text-destructive">{create.error.message}</p> : null}
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Your games</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{scores.data?.totals.games ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Wins</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{scores.data?.totals.wins ?? 0}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Points</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{scores.data?.totals.points ?? 0}</CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Family standings</CardTitle>
          <CardDescription>Long-term Mindreader scores for signed-in members.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {(scores.data?.standings ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No finished games yet.</p>
          ) : (
            scores.data?.standings.map((row) => (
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
          <CardTitle>Recent results</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(scores.data?.history ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Finish a game to save your score.</p>
          ) : (
            scores.data?.history.map((row) => (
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
    </div>
  );
}
