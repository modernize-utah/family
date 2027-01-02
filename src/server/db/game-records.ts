import { gamePlayPath, gameTypeLabel, isGameCode, isGameType, type OpenFamilyGame } from "@/lib/games";
import type { MindreaderPhase, MindreaderStatus } from "@/lib/mindreader";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";
import type { GameRow, GameSnapshot, GuessRow, MemberScoreRow, PlayerRow, PromptRow } from "@/server/games/types";
import { ConflictError } from "@/server/tenancy/errors";

export const MINDREADER_STALE_SAVE = "The game changed. Try again.";

type Row = Record<string, unknown>;
type Scope = { type: "user"; userId: string } | { type: "game-code"; hash: string };

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function mapGame(row: Row): GameRow {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    hostPersonId: asString(row.hostPersonId),
    gameType: asString(row.gameType),
    codeHash: asString(row.codeHash),
    status: asString(row.status, "lobby") as MindreaderStatus,
    clueSeconds: asNumber(row.clueSeconds, 300),
    guessSeconds: asNumber(row.guessSeconds, 30),
    round2Format: asString(row.round2Format, "a"),
    round: asNumber(row.round),
    phase: asString(row.phase, "lobby") as MindreaderPhase,
    hostControlsReveal: asBoolean(row.hostControlsReveal),
    revealIndex: asNumber(row.revealIndex),
    phaseEndsAt: asIso(row.phaseEndsAt),
    version: asNumber(row.version, 1),
    rematchCode: asString(row.rematchCode),
    scoresRecorded: asBoolean(row.scoresRecorded),
    expiresAt: asIso(row.expiresAt) ?? "",
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function mapPlayer(row: Row): PlayerRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    personId: asStringOrNull(row.personId),
    displayName: asString(row.displayName),
    tokenHash: asString(row.tokenHash),
    isHost: asBoolean(row.isHost),
    score: asNumber(row.score),
    joinOrder: asNumber(row.joinOrder),
  };
}

function mapPrompt(row: Row): PromptRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    authorId: asString(row.authorId),
    round: asNumber(row.round),
    slot: asNumber(row.slot),
    leftLabel: asString(row.leftLabel),
    rightLabel: asString(row.rightLabel),
    targetCenter: asNumberOrNull(row.targetCenter),
    clue: asString(row.clue),
  };
}

function mapGuess(row: Row): GuessRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    promptId: asString(row.promptId),
    guesserId: asString(row.guesserId),
    guessedCenter: asNumber(row.guessedCenter, 50),
    points: asNumber(row.points),
    locked: asBoolean(row.locked),
  };
}

function mapScore(row: Row): MemberScoreRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    personId: asString(row.personId),
    displayName: asString(row.displayName),
    score: asNumber(row.score),
    placement: asNumber(row.placement),
    won: asBoolean(row.won),
    playerCount: asNumber(row.playerCount),
    playedAt: asIso(row.playedAt) ?? "",
  };
}

async function loadSnapshot(scope: Scope, gameId: string): Promise<GameSnapshot | null> {
  return withScope(scope, async (db) => {
    const game = await db.game.findFirst({ where: { id: gameId } });
    if (!game) {
      return null;
    }
    const [players, prompts, guesses] = await Promise.all([
      db.gamePlayer.findMany({ where: { gameId }, orderBy: { joinOrder: "asc" } }),
      db.mindreaderPrompt.findMany({ where: { gameId } }),
      db.mindreaderGuess.findMany({ where: { gameId } }),
    ]);
    return {
      game: mapGame(game),
      players: players.map(mapPlayer),
      prompts: prompts.map(mapPrompt),
      guesses: guesses.map(mapGuess),
    };
  });
}

export async function findGameLookup(
  hash: string,
): Promise<{ gameType: string; status: string; expiresAt: string } | null> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const game = await db.game.findFirst({ where: { codeHash: hash } });
    if (!game) {
      return null;
    }
    return {
      gameType: asString(game.gameType),
      status: asString(game.status, "lobby"),
      expiresAt: asIso(game.expiresAt) ?? "",
    };
  });
}

export async function findGameByCodeHash(hash: string): Promise<GameSnapshot | null> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const game = await db.game.findFirst({ where: { codeHash: hash } });
    if (!game) {
      return null;
    }
    const gameId = asString(game.id);
    const [players, prompts, guesses] = await Promise.all([
      db.gamePlayer.findMany({ where: { gameId }, orderBy: { joinOrder: "asc" } }),
      db.mindreaderPrompt.findMany({ where: { gameId } }),
      db.mindreaderGuess.findMany({ where: { gameId } }),
    ]);
    return {
      game: mapGame(game),
      players: players.map(mapPlayer),
      prompts: prompts.map(mapPrompt),
      guesses: guesses.map(mapGuess),
    };
  });
}

export async function findGameById(userId: string, gameId: string): Promise<GameSnapshot | null> {
  return loadSnapshot({ type: "user", userId }, gameId);
}

export async function codeHashTaken(hash: string): Promise<boolean> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const game = await db.game.findFirst({ where: { codeHash: hash } });
    return Boolean(game);
  });
}

export async function createGameRecord(
  userId: string,
  input: {
    familyId: string;
    hostPersonId: string;
    codeHash: string;
    joinCode: string;
    hostName: string;
    hostTokenHash: string;
    expiresAt: Date;
  },
): Promise<GameSnapshot> {
  const gameId = createId("game");
  const playerId = createId("gplayer");
  await withScope({ type: "user", userId }, async (db) => {
    await db.game.create({
      data: {
        id: gameId,
        familyId: input.familyId,
        hostPersonId: input.hostPersonId,
        gameType: "mindreader",
        codeHash: input.codeHash,
        joinCode: input.joinCode,
        status: "lobby",
        clueSeconds: 300,
        guessSeconds: 30,
        round: 0,
        phase: "lobby",
        version: 1,
        rematchCode: "",
        scoresRecorded: false,
        expiresAt: input.expiresAt,
        updatedAt: new Date(),
      },
    });
    await db.gamePlayer.create({
      data: {
        id: playerId,
        gameId,
        familyId: input.familyId,
        personId: input.hostPersonId,
        displayName: input.hostName,
        tokenHash: input.hostTokenHash,
        isHost: true,
        score: 0,
        joinOrder: 1,
      },
    });
  });
  const snapshot = await findGameById(userId, gameId);
  if (!snapshot) {
    throw new Error("Game was not created");
  }
  return snapshot;
}

export async function saveGameSnapshot(
  hash: string,
  snapshot: GameSnapshot,
  expectedVersion: number,
): Promise<void> {
  await withScope({ type: "game-code", hash }, async (db) => {
    const updated = await db.game.updateMany({
      where: { id: snapshot.game.id, version: expectedVersion },
      data: {
        status: snapshot.game.status,
        clueSeconds: snapshot.game.clueSeconds,
        guessSeconds: snapshot.game.guessSeconds,
        hostControlsReveal: snapshot.game.hostControlsReveal,
        revealIndex: snapshot.game.revealIndex,
        round: snapshot.game.round,
        phase: snapshot.game.phase,
        phaseEndsAt: snapshot.game.phaseEndsAt ? new Date(snapshot.game.phaseEndsAt) : null,
        version: snapshot.game.version,
        rematchCode: snapshot.game.rematchCode,
        scoresRecorded: snapshot.game.scoresRecorded,
        expiresAt: new Date(snapshot.game.expiresAt),
        updatedAt: new Date(),
      },
    });
    if (!updated || typeof updated !== "object" || !("count" in updated) || updated.count !== 1) {
      throw new ConflictError(MINDREADER_STALE_SAVE);
    }
    for (const player of snapshot.players) {
      const existing = await db.gamePlayer.findFirst({ where: { id: player.id } });
      if (existing) {
        await db.gamePlayer.updateMany({
          where: { id: player.id },
          data: {
            displayName: player.displayName,
            tokenHash: player.tokenHash,
            score: player.score,
            personId: player.personId,
          },
        });
      } else {
        await db.gamePlayer.create({
          data: {
            id: player.id,
            gameId: player.gameId,
            familyId: player.familyId,
            personId: player.personId,
            displayName: player.displayName,
            tokenHash: player.tokenHash,
            isHost: player.isHost,
            score: player.score,
            joinOrder: player.joinOrder,
          },
        });
      }
    }
    for (const prompt of snapshot.prompts) {
      const existing = await db.mindreaderPrompt.findFirst({ where: { id: prompt.id } });
      if (existing) {
        await db.mindreaderPrompt.updateMany({
          where: { id: prompt.id },
          data: {
            leftLabel: prompt.leftLabel,
            rightLabel: prompt.rightLabel,
            targetCenter: prompt.targetCenter,
            clue: prompt.clue,
            updatedAt: new Date(),
          },
        });
      } else {
        await db.mindreaderPrompt.create({
          data: {
            id: prompt.id,
            gameId: prompt.gameId,
            familyId: prompt.familyId,
            authorId: prompt.authorId,
            round: prompt.round,
            slot: prompt.slot,
            leftLabel: prompt.leftLabel,
            rightLabel: prompt.rightLabel,
            targetCenter: prompt.targetCenter,
            clue: prompt.clue,
            updatedAt: new Date(),
          },
        });
      }
    }
    for (const guess of snapshot.guesses) {
      const existing = await db.mindreaderGuess.findFirst({ where: { id: guess.id } });
      if (existing) {
        await db.mindreaderGuess.updateMany({
          where: { id: guess.id },
          data: {
            guessedCenter: guess.guessedCenter,
            points: guess.points,
            locked: guess.locked,
            lockedAt: guess.locked ? new Date() : null,
            updatedAt: new Date(),
          },
        });
      } else {
        await db.mindreaderGuess.create({
          data: {
            id: guess.id,
            gameId: guess.gameId,
            familyId: guess.familyId,
            promptId: guess.promptId,
            guesserId: guess.guesserId,
            guessedCenter: guess.guessedCenter,
            points: guess.points,
            locked: guess.locked,
            lockedAt: guess.locked ? new Date() : null,
            updatedAt: new Date(),
          },
        });
      }
    }
  });
}

export async function insertMemberScores(hash: string, rows: MemberScoreRow[]): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  await withScope({ type: "game-code", hash }, async (db) => {
    for (const row of rows) {
      const existing = await db.mindreaderMemberScore.findFirst({
        where: { gameId: row.gameId, personId: row.personId },
      });
      if (!existing) {
        await db.mindreaderMemberScore.create({
          data: {
            id: row.id,
            gameId: row.gameId,
            familyId: row.familyId,
            personId: row.personId,
            displayName: row.displayName,
            score: row.score,
            placement: row.placement,
            won: row.won,
            playerCount: row.playerCount,
            playedAt: new Date(row.playedAt),
          },
        });
      }
    }
  });
}

export async function listOpenFamilyGames(userId: string, familyIds: string[], now: Date): Promise<OpenFamilyGame[]> {
  if (familyIds.length === 0) {
    return [];
  }
  return withScope({ type: "user", userId }, async (db) => {
    const games = await db.game.findMany({
      where: {
        familyId: { in: familyIds },
        expiresAt: { gt: now },
        joinCode: { not: "" },
        status: { in: ["lobby", "playing"] },
      },
      orderBy: { createdAt: "desc" },
    });
    const open = games.flatMap((row) => {
      const gameType = asString(row.gameType);
      const code = asString(row.joinCode);
      const path = gamePlayPath(gameType, code);
      if (!isGameType(gameType) || !isGameCode(code) || !path) {
        return [];
      }
      return [
        {
          id: asString(row.id),
          gameType,
          title: gameTypeLabel(gameType),
          hostPersonId: asString(row.hostPersonId),
          code,
          path,
          status: asString(row.status, "lobby") === "playing" ? ("playing" as const) : ("lobby" as const),
          createdAt: asIso(row.createdAt) ?? "",
        },
      ];
    });
    if (open.length === 0) {
      return [];
    }
    const players = await db.gamePlayer.findMany({
      where: { gameId: { in: open.map((game) => game.id) } },
    });
    return open.map((game) => {
      const seated = players.filter((player) => asString(player.gameId) === game.id);
      const host = seated.find((player) => asBoolean(player.isHost) || asString(player.personId) === game.hostPersonId);
      return {
        id: game.id,
        gameType: game.gameType,
        title: game.title,
        hostName: asString(host?.displayName, "Host"),
        playerCount: seated.length,
        code: game.code,
        path: game.path,
        status: game.status,
        createdAt: game.createdAt,
      };
    });
  });
}

export async function stopFamilyGame(
  userId: string,
  familyIds: string[],
  gameId: string,
  now: Date,
): Promise<boolean> {
  if (familyIds.length === 0 || !gameId) {
    return false;
  }
  return withScope({ type: "user", userId }, async (db) => {
    const updated = await db.game.updateMany({
      where: {
        id: gameId,
        familyId: { in: familyIds },
        status: { in: ["lobby", "playing"] },
        expiresAt: { gt: now },
      },
      data: {
        status: "expired",
        phase: "finished",
        updatedAt: now,
      },
    });
    return Boolean(updated && typeof updated === "object" && "count" in updated && updated.count === 1);
  });
}

export async function listMemberScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]> {
  if (familyIds.length === 0) {
    return [];
  }
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.mindreaderMemberScore.findMany({
      where: { familyId: { in: familyIds } },
      orderBy: { playedAt: "desc" },
    });
    return rows.map(mapScore);
  });
}

export async function readJoinAttempt(hash: string, ipHash: string) {
  return withScope({ type: "game-code", hash }, async (db) => {
    return db.gameJoinAttempt.findFirst({ where: { ipHash } });
  });
}

export async function writeJoinAttempt(
  hash: string,
  input: { id: string; ipHash: string; failedCount: number; windowStartedAt: Date; lockedUntil: Date | null },
) {
  await withScope({ type: "game-code", hash }, async (db) => {
    const existing = await db.gameJoinAttempt.findFirst({ where: { ipHash: input.ipHash } });
    if (existing) {
      await db.gameJoinAttempt.updateMany({
        where: { ipHash: input.ipHash },
        data: {
          failedCount: input.failedCount,
          windowStartedAt: input.windowStartedAt,
          lockedUntil: input.lockedUntil,
        },
      });
      return;
    }
    await db.gameJoinAttempt.create({
      data: {
        id: input.id,
        ipHash: input.ipHash,
        failedCount: input.failedCount,
        windowStartedAt: input.windowStartedAt,
        lockedUntil: input.lockedUntil,
      },
    });
  });
}
