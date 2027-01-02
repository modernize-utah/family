import type { Actor } from "@/server/auth/actor";
import { hashGameCode, hashGameSecret } from "@/server/games/crypto";
import { createYahtzeeService, type YahtzeeRepository } from "@/server/games/yahtzee-service";
import type { YahtzeeSnapshot } from "@/server/games/yahtzee-types";
import type { MemberScoreRow } from "@/server/games/types";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/tenancy/errors";

const actor: Actor = {
  userId: "user_host",
  tenantId: "tenant_1",
  method: "session",
};

function memoryStore(): YahtzeeRepository & { scores: MemberScoreRow[]; snapshot: YahtzeeSnapshot | null } {
  const scores: MemberScoreRow[] = [];
  let snapshot: YahtzeeSnapshot | null = null;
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
          gameType: "yahtzee",
          codeHash: input.codeHash,
          status: "playing",
          yahtzeeMode: input.mode,
          yahtzeeScores: {},
          yahtzeeRoster: input.roster,
          phase: "playing",
          version: 1,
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
    async listRoster() {
      return [
        { personId: "person_host", displayName: "Jason" },
        { personId: "person_mom", displayName: "Mom" },
      ];
    },
    async readAttempt() {
      return null;
    },
    async writeAttempt() {
      return;
    },
  };
}

function service(store: ReturnType<typeof memoryStore>) {
  return createYahtzeeService(store, {
    findPersonId: async (userId) => (userId === "user_host" ? "person_host" : userId === "user_mom" ? "person_mom" : null),
    findPersonName: async (userId) => (userId === "user_mom" ? "Mom" : "Jason"),
    listFamilyIds: async () => ["family_1"],
    defaultFamilyId: async () => "family_1",
    now: () => new Date("2027-01-01T20:00:00.000Z"),
  });
}

describe("yahtzee service", () => {
  it("lets the host add family members and guests, then fill scores", async () => {
    const store = memoryStore();
    const games = service(store);
    const created = await games.createYahtzee(actor, "host");
    expect(created.state.mode).toBe("host");
    expect(created.state.canManagePlayers).toBe(true);

    const withMom = await games.addMember(created.code, created.token, { personId: "person_mom" });
    expect(withMom.players.map((player) => player.displayName)).toEqual(["Jason", "Mom"]);

    const withGuest = await games.addMember(created.code, created.token, { displayName: "Uncle Bob" });
    const guest = withGuest.players.find((player) => player.displayName === "Uncle Bob");
    expect(guest?.personId).toBeNull();

    const scored = await games.setScore(created.code, created.token, {
      playerId: guest!.id,
      category: "yahtzee",
      value: 50,
    });
    expect(scored.players.find((player) => player.id === guest!.id)?.total).toBe(50);

    const reordered = await games.reorderPlayers(created.code, created.token, [
      guest!.id,
      created.state.you!.id,
      withMom.players.find((player) => player.displayName === "Mom")!.id,
    ]);
    expect(reordered.players.map((player) => player.displayName)).toEqual(["Uncle Bob", "Jason", "Mom"]);
    expect(reordered.players.find((player) => player.id === guest!.id)?.scores.yahtzee).toBe(50);
    await expect(games.reorderPlayers(created.code, created.token, [guest!.id])).rejects.toBeInstanceOf(ValidationError);

    const renamed = await games.renamePlayer(created.code, created.token, guest!.id, "Bob");
    expect(renamed.players.find((player) => player.id === guest!.id)?.displayName).toBe("Bob");
    expect(renamed.canRenamePlayers).toBe(true);
  });

  it("lets joined players fill only their own column", async () => {
    const store = memoryStore();
    const games = service(store);
    const created = await games.createYahtzee(actor, "players");
    const joined = await games.join(created.code, { displayName: "Cambry" });
    const cambry = joined.state.players.find((player) => player.displayName === "Cambry");
    expect(cambry).toBeTruthy();

    await expect(
      games.setScore(created.code, joined.token, {
        playerId: created.state.you!.id,
        category: "chance",
        value: 20,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const scored = await games.setScore(created.code, joined.token, {
      playerId: cambry!.id,
      category: "chance",
      value: 20,
    });
    expect(scored.players.find((player) => player.id === cambry!.id)?.scores.chance).toBe(20);

    await expect(games.reorderPlayers(created.code, joined.token, [cambry!.id, created.state.you!.id])).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(games.renamePlayer(created.code, joined.token, cambry!.id, "Cam")).rejects.toBeInstanceOf(ForbiddenError);
    const renamed = await games.renamePlayer(created.code, created.token, cambry!.id, "Cam");
    expect(renamed.players.find((player) => player.id === cambry!.id)?.displayName).toBe("Cam");
    const hostOrder = await games.reorderPlayers(created.code, created.token, [cambry!.id, created.state.you!.id]);
    expect(hostOrder.players.map((player) => player.displayName)).toEqual(["Cam", "Jason"]);
    expect(hostOrder.canReorderPlayers).toBe(true);
  });

  it("records member scores when the host finishes", async () => {
    const store = memoryStore();
    const games = service(store);
    const created = await games.createYahtzee(actor, "host");
    await games.setScore(created.code, created.token, {
      playerId: created.state.you!.id,
      category: "sixes",
      value: 24,
    });
    const finished = await games.finish(created.code, created.token);
    expect(finished.status).toBe("finished");
    expect(store.scores).toHaveLength(1);
    expect(store.scores[0]?.score).toBe(24);
    expect(hashGameCode(created.code)).toBe(store.snapshot?.game.codeHash);
    expect(hashGameSecret(created.token)).toBe(store.snapshot?.players[0]?.tokenHash);
  });

  it("lets the host stop an open score card without recording scores", async () => {
    const store = memoryStore();
    const games = service(store);
    const created = await games.createYahtzee(actor, "host");
    await games.setScore(created.code, created.token, {
      playerId: created.state.you!.id,
      category: "sixes",
      value: 24,
    });
    await expect(games.stop(created.code, created.token)).resolves.toEqual({ stopped: true });
    expect(store.scores).toHaveLength(0);
    await expect(games.publicState(created.code, created.token)).rejects.toThrow("Game not found");
  });
});
