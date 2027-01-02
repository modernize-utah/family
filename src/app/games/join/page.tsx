import type { Metadata } from "next";
import { GameJoinForm } from "@/components/game-join-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const instant = false;

export const metadata: Metadata = {
  title: "Join a game",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function JoinGamePage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Join a game</h1>
        <p className="text-sm text-muted-foreground">Type the 4-letter code from the host. No login needed.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Game code</CardTitle>
          <CardDescription>Mindreader, Know Me?, Fitword, and Yahtzee all use the same join page.</CardDescription>
        </CardHeader>
        <CardContent>
          <GameJoinForm idPrefix="public-join" />
        </CardContent>
      </Card>
    </main>
  );
}
