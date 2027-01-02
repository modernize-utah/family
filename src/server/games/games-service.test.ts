import type { Actor } from "@/server/auth/actor";
import { MINDREADER_STALE_SAVE } from "@/server/db/game-records";
import { hashGameCode, hashGameSecret } from "@/server/games/crypto";
import { createGamesService, type GamesRepository } from "@/server/games/games-service";
import type { GameSnapshot, MemberScoreRow } from "@/server/games/types";
import { ConflictError } from "@/server/tenancy/errors";
import { playerColor } from "@/lib/mindreader";

function memoryStore(): GamesRepository & { scores: MemberScoreRow[]; snapshot: GameSnapshot | null } {
  const scores: MemberScoreRow[] = [];
  let snapshot: GameSnapshot | null = null;
  return {
    scores,
    get snapshot() {
      return snapshot;
    },
    async findByCodeHash(hash) {
      return snapshot?.game.codeHash === hash ? structuredClone(snapshot) : null;
    },
    async codeTaken(hash) {
      return snapshot?.game.codeHash === hash;
    },
    async create(_userId, input) {
      snapshot = {
        game: {
          id: "game_1",
          familyId: input.familyId,
          hostPersonId: input.hostPersonId,
          gameType: "mindreader",
          codeHash: input.codeHash,
          status: "lobby",
          clueSeconds: 300,
          guessSeconds: 30,
          round2Format: "a",
          round: 0,
          phase: "lobby",
          hostControlsReveal: false,
          revealIndex: 0,
          phaseEndsAt: null,
          version: 1,
          rematchCode: "",
          scoresRecorded: false,
          expiresAt: input.expiresAt.toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        players: [
          {
            id: "player_host",
            gameId: "game_1",
            familyId: input.familyId,
            personId: input.hostPersonId,
            displayName: input.hostName,
            tokenHash: input.hostTokenHash,
            isHost: true,
            score: 0,
            joinOrder: 1,
          },
        ],
        prompts: [],
        guesses: [],
      };
      return structuredClone(snapshot);
    },
    async save(hash, next, expectedVersion) {
      if (snapshot?.game.codeHash !== hash) {
        throw new Error("missing game");
      }
      if (snapshot.game.version !== expectedVersion) {
        throw new ConflictError(MINDREADER_STALE_SAVE);
      }
      snapshot = structuredClone(next);
    },
    async insertScores(_hash, rows) {
      scores.push(...rows);
    },
    async listScores() {
      return scores;
    },
    async listOpen() {
      if (!snapshot || (snapshot.game.status !== "lobby" && snapshot.game.status !== "playing")) {
        return [];
      }
      const host = snapshot.players.find((player) => player.isHost);
      return [
        {
          id: snapshot.game.id,
          gameType: "mindreader" as const,
          title: "Mindreader",
          hostName: host?.displayName ?? "Host",
          playerCount: snapshot.players.length,
          code: "ABCD",
          path: "/games/mindreader/ABCD",
          status: snapshot.game.status === "playing" ? ("playing" as const) : ("lobby" as const),
          createdAt: snapshot.game.createdAt,
        },
      ];
    },
    async stopOpen(_userId, _familyIds, gameId) {
      if (!snapshot || snapshot.game.id !== gameId) {
        return false;
      }
      if (snapshot.game.status !== "lobby" && snapshot.game.status !== "playing") {
        return false;
      }
      snapshot.game.status = "expired";
      snapshot.game.phase = "finished";
      return true;
    },
    async readAttempt() {
      return null;
    },
    async writeAttempt() {},
  };
}

const actor: Actor = { tenantId: "tenant_1", userId: "user_1", method: "session" };

describe("Mindreader service", () => {
  it("hides targets until reveal and records member scores only", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const games = createGamesService(store, {
      findPersonId: async () => "person_1",
      findPersonName: async () => "Ada",
      listFamilyIds: async () => ["family_1"],
      defaultFamilyId: async () => "family_1",
      now: () => now,
      random: () => 0.5,
    });
    const created = await games.createMindreader(actor);
    const hostToken = created.token;
    const guest = await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, hostToken);
    const started = await games.publicState(created.code, hostToken);
    expect(started.phase).toBe("clue");
    expect(started.cluePrompts).toHaveLength(3);
    expect(started.cluePrompts[0]?.targetCenter).not.toBeNull();
    for (const prompt of started.cluePrompts) {
      await games.submitClue(created.code, hostToken, { promptId: prompt.id, clue: `Ada ${prompt.slot}` });
    }
    const guestState = await games.publicState(created.code, guest.token);
    expect(guestState.phase).toBe("clue");
    for (const prompt of guestState.cluePrompts) {
      await games.submitClue(created.code, guest.token, { promptId: prompt.id, clue: `Sam ${prompt.slot}` });
    }
    const guessing = await games.publicState(created.code, guest.token);
    expect(guessing.phase).toBe("guess");
    expect(guessing.guessPrompt?.targetCenter).toBeNull();
    expect(guessing.guessPrompt?.authorName).toBe("");
    expect(guessing.guessPrompt?.authorId).toBe("");
    expect(guessing.players.map((player) => player.color)).toEqual([playerColor(1), playerColor(2)]);
    const cursor = guest.token;
    let view = guessing;
    const firstGuessOrder = [];
    while (view.guessPrompt) {
      firstGuessOrder.push(view.guessPrompt.id);
      view = await games.submitGuess(created.code, cursor, {
        promptId: view.guessPrompt.id,
        center: 50,
        lock: true,
      });
    }
    view = await games.publicState(created.code, hostToken);
    while (view.guessPrompt) {
      view = await games.submitGuess(created.code, hostToken, {
        promptId: view.guessPrompt.id,
        center: 50,
        lock: true,
      });
    }
    expect(view.phase).toBe("reveal");
    expect(view.reveal[0]?.prompt.targetCenter).not.toBeNull();
    expect(view.reveal.every((item) => item.prompt.authorName === "")).toBe(true);
    expect(view.reveal[0]?.guesses[0]?.color).toBeTruthy();
    expect(firstGuessOrder).toHaveLength(3);
    for (const nextRound of [2, 3]) {
      await games.advance(created.code, hostToken);
      const hostClues = await games.publicState(created.code, hostToken);
      expect(hostClues.round).toBe(nextRound);
      for (const prompt of hostClues.cluePrompts) {
        await games.submitClue(created.code, hostToken, {
          promptId: prompt.id,
          clue: `round ${hostClues.round}`,
          leftLabel: "Hot",
          rightLabel: "Cold",
          targetCenter: 40,
        });
      }
      const guestClues = await games.publicState(created.code, guest.token);
      for (const prompt of guestClues.cluePrompts) {
        await games.submitClue(created.code, guest.token, {
          promptId: prompt.id,
          clue: `guest ${guestClues.round}`,
          leftLabel: "Hot",
          rightLabel: "Cold",
          targetCenter: 60,
        });
      }
      let next = await games.publicState(created.code, hostToken);
      while (next.guessPrompt) {
        next = await games.submitGuess(created.code, hostToken, { promptId: next.guessPrompt.id, center: 50, lock: true });
      }
      next = await games.publicState(created.code, guest.token);
      while (next.guessPrompt) {
        next = await games.submitGuess(created.code, guest.token, { promptId: next.guessPrompt.id, center: 50, lock: true });
      }
    }
    await games.advance(created.code, hostToken);
    const finished = await games.publicState(created.code, hostToken);
    expect(finished.phase).toBe("finished");
    expect(store.scores).toHaveLength(1);
    expect(store.scores[0]?.personId).toBe("person_1");
    expect(hashGameSecret(hostToken)).toBe(store.snapshot?.players[0]?.tokenHash);
    expect(store.snapshot?.game.codeHash).toBe(hashGameCode(created.code));
  });

  it("refuses to start with one player and auto-locks an empty clue on timeout", async () => {
    const store = memoryStore();
    let now = new Date("2026-12-31T12:00:00Z");
    const games = createGamesService(store, {
      findPersonId: async () => "person_1",
      findPersonName: async () => "Ada",
      listFamilyIds: async () => ["family_1"],
      defaultFamilyId: async () => "family_1",
      now: () => now,
      random: () => 0,
    });
    const created = await games.createMindreader(actor);
    await expect(games.start(created.code, created.token)).rejects.toThrow("Need at least 2 players");
    await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, created.token);
    now = new Date(now.getTime() + 301_000);
    const timedOut = await games.publicState(created.code, created.token);
    expect(timedOut.phase).toBe("guess");
    const hostPrompts = store.snapshot?.prompts.filter((prompt) => prompt.authorId === "player_host") ?? [];
    expect(hostPrompts.every((prompt) => prompt.clue === "")).toBe(true);
  });

  it("does not play a Know Me? code as Mindreader", async () => {
    const store = memoryStore();
    const games = createGamesService(store, {
      findPersonId: async () => "person_1",
      findPersonName: async () => "Ada",
      listFamilyIds: async () => ["family_1"],
      defaultFamilyId: async () => "family_1",
      now: () => new Date("2026-12-31T12:00:00Z"),
      random: () => 0,
    });
    const created = await games.createMindreader(actor);
    if (store.snapshot) {
      store.snapshot.game.gameType = "know-me";
    }
    await expect(games.publicState(created.code, created.token)).rejects.toThrow("Game not found");
  });

  it("lists family lobbies that have not started", async () => {
    const store = memoryStore();
    const games = createGamesService(store, {
      findPersonId: async () => "person_1",
      findPersonName: async () => "Ada",
      listFamilyIds: async () => ["family_1"],
      defaultFamilyId: async () => "family_1",
      now: () => new Date("2026-12-31T12:00:00Z"),
      random: () => 0,
    });
    const created = await games.createMindreader(actor);
    await expect(games.listOpen(actor)).resolves.toEqual({
      games: [
        expect.objectContaining({
          title: "Mindreader",
          hostName: "Ada",
          playerCount: 1,
        }),
      ],
    });
    await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, created.token);
    await expect(games.listOpen(actor)).resolves.toEqual({
      games: [expect.objectContaining({ title: "Mindreader", status: "playing", playerCount: 2 })],
    });
    await games.stopOpen(actor, "game_1");
    await expect(games.listOpen(actor)).resolves.toEqual({ games: [] });
    await expect(games.publicState(created.code, created.token)).rejects.toThrow("Game not found");
  });

  it("hides clue authors, keeps player colors, and lets the host sync results", async () => {
    const store = memoryStore();
    const games = createGamesService(store, {
      findPersonId: async () => "person_1",
      findPersonName: async () => "Ada",
      listFamilyIds: async () => ["family_1"],
      defaultFamilyId: async () => "family_1",
      now: () => new Date("2026-12-31T12:00:00Z"),
      random: () => 0.5,
    });
    const created = await games.createMindreader(actor);
    const guest = await games.join(created.code, { displayName: "Sam" });
    const third = await games.join(created.code, { displayName: "Rio" });
    await games.updateSettings(created.code, created.token, { hostControlsReveal: true });
    await games.start(created.code, created.token);
    const hostClues = await games.publicState(created.code, created.token);
    expect(hostClues.players.map((player) => player.color)).toEqual([playerColor(1), playerColor(2), playerColor(3)]);
    for (const token of [created.token, guest.token, third.token]) {
      const clues = await games.publicState(created.code, token);
      for (const prompt of clues.cluePrompts) {
        await games.submitClue(created.code, token, { promptId: prompt.id, clue: `clue ${prompt.slot}` });
      }
    }
    const guessing = await games.publicState(created.code, guest.token);
    expect(guessing.phase).toBe("guess");
    expect(guessing.guessPrompt?.authorName).toBe("");
    const guestAgain = await games.publicState(created.code, guest.token);
    expect(guestAgain.guessPrompt?.id).toBe(guessing.guessPrompt?.id);
    for (const token of [created.token, guest.token, third.token]) {
      let view = await games.publicState(created.code, token);
      while (view.guessPrompt) {
        view = await games.submitGuess(created.code, token, {
          promptId: view.guessPrompt.id,
          center: token === created.token ? 0 : 100,
          lock: true,
        });
      }
    }
    const reveal = await games.publicState(created.code, guest.token);
    expect(reveal.phase).toBe("reveal");
    expect(reveal.hostControlsReveal).toBe(true);
    expect(reveal.revealIndex).toBe(0);
    expect(reveal.reveal.every((item) => item.prompt.authorName === "")).toBe(true);
    expect(reveal.reveal[0]?.guesses.every((guess) => guess.guesserName && guess.color)).toBe(true);
    const moved = await games.setRevealIndex(created.code, created.token, 2);
    expect(moved.revealIndex).toBe(2);
    const guestReveal = await games.publicState(created.code, guest.token);
    expect(guestReveal.revealIndex).toBe(2);
    await expect(games.setRevealIndex(created.code, guest.token, 1)).rejects.toThrow("Only the host can change the result");
  });
});
