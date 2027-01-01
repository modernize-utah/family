import type { Actor } from "@/server/auth/actor";
import { fallbackKnowMeAi } from "@/server/games/know-me-ai";
import { createKnowMeService, type KnowMeRepository } from "@/server/games/know-me-service";
import type { KnowMeSnapshot } from "@/server/games/know-me-types";
import type { MemberScoreRow } from "@/server/games/types";
import { ConflictError } from "@/server/tenancy/errors";

function memoryStore(): KnowMeRepository & { scores: MemberScoreRow[]; snapshot: KnowMeSnapshot | null } {
  const scores: MemberScoreRow[] = [];
  let snapshot: KnowMeSnapshot | null = null;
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
          gameType: "know-me",
          codeHash: input.codeHash,
          status: "lobby",
          clueSeconds: 300,
          guessSeconds: 20,
          round2Format: "a",
          decoySource: "generated",
          round: 0,
          phase: "lobby",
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
        answers: [],
        guesses: [],
      };
      return structuredClone(snapshot);
    },
    async save(hash, next, expectedVersion) {
      if (snapshot?.game.codeHash !== hash) {
        throw new Error("missing game");
      }
      if (snapshot.game.version !== expectedVersion) {
        throw new ConflictError("The game changed. Try again.");
      }
      snapshot = structuredClone(next);
    },
    async insertScores(_hash, rows) {
      scores.push(...rows);
    },
    async listScores() {
      return scores;
    },
    async readAttempt() {
      return null;
    },
    async writeAttempt() {},
    async countRecentDecoys() {
      return 0;
    },
  };
}

const actor: Actor = { tenantId: "tenant_1", userId: "user_1", method: "session" };

function deps(now: Date) {
  return {
    findPersonId: async () => "person_1",
    findPersonName: async () => "Ada",
    listFamilyIds: async () => ["family_1"],
    defaultFamilyId: async () => "family_1",
    now: () => now,
    random: () => 0.3,
    ai: fallbackKnowMeAi,
  };
}

describe("Know Me service", () => {
  it("hides answers until reveal, scores guesses, and records member scores only", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const games = createKnowMeService(store, deps(now));
    const created = await games.createKnowMe(actor);
    await games.updateSettings(created.code, created.token, { round2Format: "a" });
    const guest = await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, created.token);
    const started = await games.publicState(created.code, created.token);
    expect(started.phase).toBe("answer");
    expect(started.answerPrompts).toHaveLength(3);
    const guestStart = await games.publicState(created.code, guest.token);
    expect(guestStart.answerPrompts).toHaveLength(3);
    expect(guestStart.answerPrompts[0]?.text).not.toBe(started.answerPrompts[0]?.text);

    await games.submitAnswers(
      created.code,
      created.token,
      started.answerPrompts.map((prompt) => ({ promptId: prompt.id, text: `Ada ${prompt.slot}` })),
    );
    await games.submitAnswers(
      created.code,
      guest.token,
      guestStart.answerPrompts.map((prompt) => ({ promptId: prompt.id, text: `Sam ${prompt.slot}` })),
    );

    let guessing = await games.publicState(created.code, guest.token);
    expect(guessing.phase).toBe("guess");
    expect(guessing.reveal).toEqual([]);
    expect(guessing.answerPrompts).toEqual([]);
    expect(guessing.guessPrompt?.choices).toHaveLength(4);
    expect(guessing.guessPrompt?.choices.some((choice) => choice.startsWith("Ada"))).toBe(true);
    const hostGuessing = await games.publicState(created.code, created.token);
    expect(hostGuessing.guessPrompt?.authorId).not.toBe(hostGuessing.you?.id);
    expect(hostGuessing.reveal).toEqual([]);

    while (guessing.guessPrompt) {
      const truth = guessing.guessPrompt.choices.find((choice) => choice.startsWith("Ada")) ?? guessing.guessPrompt.choices[0];
      guessing = await games.submitGuess(created.code, guest.token, {
        promptId: guessing.guessPrompt.id,
        targetPlayerId: guessing.guessPrompt.authorId,
        choiceText: truth,
      });
    }
    let hostGuess = await games.publicState(created.code, created.token);
    while (hostGuess.guessPrompt) {
      hostGuess = await games.submitGuess(created.code, created.token, {
        promptId: hostGuess.guessPrompt.id,
        targetPlayerId: hostGuess.guessPrompt.authorId,
        choiceText: hostGuess.guessPrompt.choices[0],
      });
    }
    expect(hostGuess.phase).toBe("reveal");
    expect(hostGuess.reveal[0]?.trueAnswer).toBeTruthy();

    await games.advance(created.code, created.token);
    const round2Host = await games.publicState(created.code, created.token);
    expect(round2Host.round).toBe(2);
    expect(round2Host.answerPrompts).toHaveLength(2);
    const guestId = round2Host.players.find((player) => player.displayName === "Sam")?.id ?? "";
    const hostId = round2Host.you?.id ?? "";
    await games.submitAnswers(
      created.code,
      created.token,
      round2Host.answerPrompts.map((prompt) =>
        prompt.kind === "most-likely"
          ? { promptId: prompt.id, pickedPlayerId: guestId }
          : { promptId: prompt.id, scaleValue: 4 },
      ),
    );
    await games.submitAnswers(
      created.code,
      guest.token,
      round2Host.answerPrompts.map((prompt) =>
        prompt.kind === "most-likely"
          ? { promptId: prompt.id, pickedPlayerId: guestId }
          : { promptId: prompt.id, scaleValue: 9 },
      ),
    );
    let scaleGuess = await games.publicState(created.code, created.token);
    expect(scaleGuess.phase).toBe("guess");
    expect(scaleGuess.guessPrompt?.kind).toBe("scale");
    while (scaleGuess.guessPrompt) {
      scaleGuess = await games.submitGuess(created.code, created.token, {
        promptId: scaleGuess.guessPrompt.id,
        pickedPlayerId: guestId,
      });
    }
    let guestScale = await games.publicState(created.code, guest.token);
    while (guestScale.guessPrompt) {
      guestScale = await games.submitGuess(created.code, guest.token, {
        promptId: guestScale.guessPrompt.id,
        pickedPlayerId: guestId,
      });
    }
    expect(guestScale.phase).toBe("reveal");

    await games.advance(created.code, created.token);
    const round3 = await games.publicState(created.code, created.token);
    expect(round3.round).toBe(3);
    await games.submitAnswers(created.code, created.token, [
      { promptId: round3.answerPrompts[0]?.id ?? "", text: "Ada Saturday" },
    ]);
    await games.submitAnswers(created.code, guest.token, [
      { promptId: round3.answerPrompts[0]?.id ?? "", text: "Sam Saturday" },
    ]);
    let who = await games.publicState(created.code, created.token);
    expect(who.phase).toBe("guess");
    while (who.guessPrompt) {
      who = await games.submitGuess(created.code, created.token, {
        promptId: who.guessPrompt.id,
        targetPlayerId: who.guessPrompt.authorId,
        pickedPlayerId: guestId,
      });
    }
    let guestWho = await games.publicState(created.code, guest.token);
    while (guestWho.guessPrompt) {
      guestWho = await games.submitGuess(created.code, guest.token, {
        promptId: guestWho.guessPrompt.id,
        targetPlayerId: guestWho.guessPrompt.authorId,
        pickedPlayerId: hostId,
      });
    }
    await games.advance(created.code, created.token);
    const finished = await games.publicState(created.code, created.token);
    expect(finished.phase).toBe("finished");
    expect(store.scores).toHaveLength(1);
    expect(store.scores[0]?.personId).toBe("person_1");
  });

  it("refuses to start with one player, keeps host-only settings, and times out empty answers", async () => {
    const store = memoryStore();
    let now = new Date("2026-12-31T12:00:00Z");
    const games = createKnowMeService(store, {
      ...deps(now),
      now: () => now,
    });
    const created = await games.createKnowMe(actor);
    await expect(games.start(created.code, created.token)).rejects.toThrow("Need at least 2 players");
    const guest = await games.join(created.code, { displayName: "Sam" });
    await expect(games.updateSettings(created.code, guest.token, { round2Format: "b" })).rejects.toThrow(
      "Only the host can change settings",
    );
    await games.start(created.code, created.token);
    now = new Date(now.getTime() + 301_000);
    const timedOut = await games.publicState(created.code, created.token);
    expect(["prepare", "guess", "reveal"]).toContain(timedOut.phase);
  });

  it("keeps a saved answer after a stale poll and retries a conflicting save", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const games = createKnowMeService(store, deps(now));
    const created = await games.createKnowMe(actor);
    const guest = await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, created.token);
    const started = await games.publicState(created.code, created.token);
    const prompt = started.answerPrompts[0];
    expect(prompt).toBeTruthy();

    const stale = structuredClone(store.snapshot);
    await games.submitAnswers(
      created.code,
      created.token,
      started.answerPrompts.map((row) => ({ promptId: row.id, text: row.id === prompt?.id ? "A brass key" : `Ada ${row.slot}` })),
    );
    await expect(store.save(stale?.game.codeHash ?? "", stale as KnowMeSnapshot, stale?.game.version ?? 0)).rejects.toThrow(
      "The game changed. Try again.",
    );
    const afterStale = await games.publicState(created.code, created.token);
    expect(afterStale.answerPrompts[0]?.answerText).toBe("A brass key");

    let conflicts = 1;
    const originalSave = store.save.bind(store);
    store.save = async (hash, next, expectedVersion) => {
      if (conflicts > 0) {
        conflicts -= 1;
        throw new ConflictError("The game changed. Try again.");
      }
      await originalSave(hash, next, expectedVersion);
    };
    const guestStart = await games.publicState(created.code, guest.token);
    const saved = await games.submitAnswers(
      created.code,
      guest.token,
      guestStart.answerPrompts.map((row, index) => ({ promptId: row.id, text: index === 0 ? "A paper boat" : `Sam ${row.slot}` })),
    );
    expect(saved.phase).toBe("guess");
    expect(store.snapshot?.answers.some((answer) => answer.text === "A paper boat")).toBe(true);
  });

  it("asks to rewrite only unsafe answers and still saves when screening is unavailable", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const unsafe = createKnowMeService(store, {
      ...deps(now),
      ai: { ...fallbackKnowMeAi, safeForPlayers: async () => "unsafe" },
    });
    const created = await unsafe.createKnowMe(actor);
    await unsafe.join(created.code, { displayName: "Sam" });
    await unsafe.start(created.code, created.token);
    const started = await unsafe.publicState(created.code, created.token);
    await expect(
      unsafe.submitAnswers(
        created.code,
        created.token,
        started.answerPrompts.map((prompt) => ({ promptId: prompt.id, text: "Soccer" })),
      ),
    ).rejects.toThrow("Please rewrite that answer");

    const unavailableStore = memoryStore();
    const unavailable = createKnowMeService(unavailableStore, {
      ...deps(now),
      ai: { ...fallbackKnowMeAi, safeForPlayers: async () => "unavailable" },
    });
    const second = await unavailable.createKnowMe(actor);
    await unavailable.join(second.code, { displayName: "Sam" });
    await unavailable.start(second.code, second.token);
    const secondStart = await unavailable.publicState(second.code, second.token);
    const saved = await unavailable.submitAnswers(
      second.code,
      second.token,
      secondStart.answerPrompts.map((prompt) => ({ promptId: prompt.id, text: `Soccer ${prompt.slot}` })),
    );
    expect(saved.answerPrompts[0]?.answerText).toBe("Soccer 1");
  });

  it("lets the host require player-written wrong answers and uses them as choices", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const games = createKnowMeService(store, deps(now));
    const created = await games.createKnowMe(actor);
    const guest = await games.join(created.code, { displayName: "Sam" });
    await expect(games.updateSettings(created.code, guest.token, { decoySource: "player" })).rejects.toThrow(
      "Only the host can change settings",
    );
    await games.updateSettings(created.code, created.token, { decoySource: "player" });
    await games.start(created.code, created.token);
    const started = await games.publicState(created.code, created.token);
    expect(started.decoySource).toBe("player");
    await expect(
      games.submitAnswers(
        created.code,
        created.token,
        started.answerPrompts.map((prompt) => ({ promptId: prompt.id, text: `Ada ${prompt.slot}` })),
      ),
    ).rejects.toThrow("Enter the true answer and three different wrong answers");
    await games.submitAnswers(
      created.code,
      created.token,
      started.answerPrompts.map((prompt) => ({
        promptId: prompt.id,
        text: `kyoto ${prompt.slot}`,
        decoys: [`osaka ${prompt.slot}`, `nara ${prompt.slot}`, `kobe ${prompt.slot}`],
      })),
    );
    const guestStart = await games.publicState(created.code, guest.token);
    await games.submitAnswers(
      created.code,
      guest.token,
      guestStart.answerPrompts.map((prompt) => ({
        promptId: prompt.id,
        text: `busan ${prompt.slot}`,
        decoys: [`seoul ${prompt.slot}`, `incheon ${prompt.slot}`, `daegu ${prompt.slot}`],
      })),
    );
    const guessing = await games.publicState(created.code, guest.token);
    expect(guessing.phase).toBe("guess");
    expect(guessing.guessPrompt?.choices).toEqual(expect.arrayContaining(["kyoto 1", "osaka 1", "nara 1", "kobe 1"]));
  });

  it("does not play a Mindreader code as Know Me?", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const games = createKnowMeService(store, deps(now));
    const created = await games.createKnowMe(actor);
    if (store.snapshot) {
      store.snapshot.game.gameType = "mindreader";
    }
    await expect(games.publicState(created.code, created.token)).rejects.toThrow("Game not found");
  });
});
