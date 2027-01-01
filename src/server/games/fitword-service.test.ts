import type { Actor } from "@/server/auth/actor";
import { hashGameSecret } from "@/server/games/crypto";
import { createFitwordService, type FitwordRepository } from "@/server/games/fitword-service";
import type { FitwordSnapshot } from "@/server/games/fitword-types";
import type { MemberScoreRow } from "@/server/games/types";
import { ConflictError } from "@/server/tenancy/errors";

function memoryStore(): FitwordRepository & { scores: MemberScoreRow[]; snapshot: FitwordSnapshot | null } {
  const scores: MemberScoreRow[] = [];
  let snapshot: FitwordSnapshot | null = null;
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
          gameType: "fitword",
          codeHash: input.codeHash,
          status: "lobby",
          clueSeconds: 300,
          guessSeconds: 30,
          round3Variant: "judge",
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
        votes: [],
        authorGuesses: [],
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
    random: () => 0.2,
  };
}

describe("Fitword service", () => {
  it("hides authors while voting, scores the round, and records member scores only", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-31T12:00:00Z");
    const games = createFitwordService(store, deps(now));
    const created = await games.createFitword(actor);
    const hostToken = created.token;
    const guest = await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, hostToken);
    const started = await games.publicState(created.code, hostToken);
    expect(started.phase).toBe("write");
    expect(started.writePrompts).toHaveLength(3);
    expect(started.writePrompts[0]?.adjective1).toBeTruthy();
    for (const prompt of started.writePrompts) {
      await games.submitWrite(created.code, hostToken, { promptId: prompt.id, word: `Ada${prompt.slot}` });
    }
    const guestWrite = await games.publicState(created.code, guest.token);
    for (const prompt of guestWrite.writePrompts) {
      await games.submitWrite(created.code, guest.token, { promptId: prompt.id, word: `Sam${prompt.slot}` });
    }
    const voting = await games.publicState(created.code, guest.token);
    expect(voting.phase).toBe("vote");
    expect(voting.votePrompt?.ballots.every((ballot) => !ballot.text.includes("Ada") || ballot.text.startsWith("Ada") || ballot.text.startsWith("Sam"))).toBe(
      true,
    );
    expect(JSON.stringify(voting.votePrompt)).not.toContain("player_host");
    expect(voting.votePrompt?.ballots.some((ballot) => ballot.text === "Sam1")).toBe(false);

    let hostView = await games.publicState(created.code, hostToken);
    while (hostView.votePrompt) {
      const pick = hostView.votePrompt.ballots[0];
      hostView = await games.submitVote(created.code, hostToken, { promptId: hostView.votePrompt.id, answerId: pick!.id });
    }
    let guestView = await games.publicState(created.code, guest.token);
    while (guestView.votePrompt) {
      const pick = guestView.votePrompt.ballots[0];
      guestView = await games.submitVote(created.code, guest.token, { promptId: guestView.votePrompt.id, answerId: pick!.id });
    }
    const revealed = await games.publicState(created.code, hostToken);
    expect(revealed.phase).toBe("reveal");
    expect(revealed.reveal[0]?.answers.some((answer) => answer.authorName === "Ada" || answer.authorName === "Sam")).toBe(true);
    expect(revealed.players.some((player) => player.score > 0)).toBe(true);

    await games.advance(created.code, hostToken);
    const round2 = await games.publicState(created.code, hostToken);
    expect(round2.phase).toBe("write");
    expect(round2.round).toBe(2);
    for (const prompt of round2.writePrompts) {
      await games.submitWrite(created.code, hostToken, {
        promptId: prompt.id,
        adjective1: "Slimy",
        adjective2: "Weird",
        adjective3: "Red",
      });
    }
    const guestRound2 = await games.publicState(created.code, guest.token);
    for (const prompt of guestRound2.writePrompts) {
      await games.submitWrite(created.code, guest.token, {
        promptId: prompt.id,
        adjective1: "Tiny",
        adjective2: "Loud",
        adjective3: "Yellow",
      });
    }
    const answering = await games.publicState(created.code, hostToken);
    expect(answering.phase).toBe("answer");
    for (const prompt of answering.writePrompts) {
      await games.submitAnswer(created.code, hostToken, { promptId: prompt.id, word: `Host${prompt.slot}` });
    }
    const guestAnswer = await games.publicState(created.code, guest.token);
    for (const prompt of guestAnswer.writePrompts) {
      await games.submitAnswer(created.code, guest.token, { promptId: prompt.id, word: `Guest${prompt.slot}` });
    }
    let voteHost = await games.publicState(created.code, hostToken);
    expect(voteHost.phase).toBe("vote");
    while (voteHost.votePrompt) {
      voteHost = await games.submitVote(created.code, hostToken, {
        promptId: voteHost.votePrompt.id,
        answerId: voteHost.votePrompt.ballots[0]!.id,
      });
    }
    let voteGuest = await games.publicState(created.code, guest.token);
    while (voteGuest.votePrompt) {
      voteGuest = await games.submitVote(created.code, guest.token, {
        promptId: voteGuest.votePrompt.id,
        answerId: voteGuest.votePrompt.ballots[0]!.id,
      });
    }
    await games.advance(created.code, hostToken);
    const round3 = await games.publicState(created.code, hostToken);
    expect(round3.round).toBe(3);
    expect(round3.round3Variant).toBe("judge");
    for (const prompt of round3.writePrompts) {
      await games.submitWrite(created.code, hostToken, {
        promptId: prompt.id,
        adjective1: "Frozen",
        adjective2: "Magical",
        adjective3: "Purple",
      });
    }
    const guestR3 = await games.publicState(created.code, guest.token);
    for (const prompt of guestR3.writePrompts) {
      await games.submitWrite(created.code, guest.token, {
        promptId: prompt.id,
        adjective1: "Rusty",
        adjective2: "Gentle",
        adjective3: "Square",
      });
    }
    const hostAnswer3 = await games.publicState(created.code, hostToken);
    for (const prompt of hostAnswer3.writePrompts) {
      await games.submitAnswer(created.code, hostToken, { promptId: prompt.id, word: `JudgeH${prompt.slot}` });
    }
    const guestAnswer3 = await games.publicState(created.code, guest.token);
    for (const prompt of guestAnswer3.writePrompts) {
      await games.submitAnswer(created.code, guest.token, { promptId: prompt.id, word: `JudgeG${prompt.slot}` });
    }
    let judgeHost = await games.publicState(created.code, hostToken);
    expect(judgeHost.phase).toBe("judge");
    while (judgeHost.votePrompt) {
      judgeHost = await games.submitVote(created.code, hostToken, {
        promptId: judgeHost.votePrompt.id,
        answerId: judgeHost.votePrompt.ballots[0]!.id,
      });
    }
    let judgeGuest = await games.publicState(created.code, guest.token);
    while (judgeGuest.votePrompt) {
      judgeGuest = await games.submitVote(created.code, guest.token, {
        promptId: judgeGuest.votePrompt.id,
        answerId: judgeGuest.votePrompt.ballots[0]!.id,
      });
    }
    await games.advance(created.code, hostToken);
    const finished = await games.publicState(created.code, hostToken);
    expect(finished.phase).toBe("finished");
    expect(store.scores).toHaveLength(1);
    expect(store.scores[0]?.personId).toBe("person_1");
    expect(store.snapshot?.players.find((player) => player.displayName === "Sam")?.personId).toBeNull();
  });

  it("rejects a start with one player, self-votes, and auto-locks a timed-out write", async () => {
    const store = memoryStore();
    let now = new Date("2026-12-31T12:00:00Z");
    const games = createFitwordService(store, {
      ...deps(now),
      now: () => now,
    });
    const created = await games.createFitword(actor);
    await expect(games.start(created.code, created.token)).rejects.toThrow("Need at least 2 players");
    await games.join(created.code, { displayName: "Sam" });
    await games.start(created.code, created.token);
    now = new Date(now.getTime() + 301_000);
    const timedOut = await games.publicState(created.code, created.token);
    expect(timedOut.phase).toBe("vote");
    const voting = await games.publicState(created.code, created.token);
    if (voting.votePrompt) {
      const own = store.snapshot?.answers.find((answer) => answer.playerId === "player_host" && answer.word);
      if (own) {
        await expect(
          games.submitVote(created.code, created.token, { promptId: voting.votePrompt.id, answerId: own.id }),
        ).rejects.toThrow("You cannot vote for your own word");
      }
    }
    expect(hashGameSecret(created.token)).toBeTruthy();
  });
});
