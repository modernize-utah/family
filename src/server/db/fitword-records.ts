import type { FitwordPhase, FitwordRound3Variant, FitwordStatus } from "@/lib/fitword";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";
import { ConflictError } from "@/server/tenancy/errors";
import type { MemberScoreRow, PlayerRow } from "@/server/games/types";
import type {
  FitwordAnswerRow,
  FitwordAuthorGuessRow,
  FitwordGameRow,
  FitwordPromptRow,
  FitwordSnapshot,
  FitwordVoteRow,
} from "@/server/games/fitword-types";

type Row = Record<string, unknown>;
type Scope = { type: "user"; userId: string } | { type: "game-code"; hash: string };

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function mapGame(row: Row): FitwordGameRow {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    hostPersonId: asString(row.hostPersonId),
    gameType: asString(row.gameType),
    codeHash: asString(row.codeHash),
    status: asString(row.status, "lobby") as FitwordStatus,
    clueSeconds: asNumber(row.clueSeconds, 300),
    guessSeconds: asNumber(row.guessSeconds, 30),
    round3Variant: asString(row.round3Variant, "judge") as FitwordRound3Variant,
    round: asNumber(row.round),
    phase: asString(row.phase, "lobby") as FitwordPhase,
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

function mapPrompt(row: Row): FitwordPromptRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    authorId: asString(row.authorId),
    targetPlayerId: asStringOrNull(row.targetPlayerId),
    round: asNumber(row.round),
    slot: asNumber(row.slot),
    adjective1: asString(row.adjective1),
    adjective2: asString(row.adjective2),
    adjective3: asString(row.adjective3),
    constraintText: asString(row.constraintText),
    seedWord: asString(row.seedWord),
  };
}

function mapAnswer(row: Row): FitwordAnswerRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    promptId: asString(row.promptId),
    playerId: asString(row.playerId),
    word: asString(row.word),
    locked: asBoolean(row.locked),
  };
}

function mapVote(row: Row): FitwordVoteRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    promptId: asString(row.promptId),
    voterId: asString(row.voterId),
    answerId: asString(row.answerId),
    locked: asBoolean(row.locked),
  };
}

function mapAuthorGuess(row: Row): FitwordAuthorGuessRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    promptId: asString(row.promptId),
    answerId: asString(row.answerId),
    guesserId: asString(row.guesserId),
    pickedPlayerId: asString(row.pickedPlayerId),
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

async function loadSnapshot(scope: Scope, gameId: string): Promise<FitwordSnapshot | null> {
  return withScope(scope, async (db) => {
    const game = await db.game.findFirst({ where: { id: gameId } });
    if (!game) {
      return null;
    }
    const [players, prompts, answers, votes, authorGuesses] = await Promise.all([
      db.gamePlayer.findMany({ where: { gameId }, orderBy: { joinOrder: "asc" } }),
      db.fitwordPrompt.findMany({ where: { gameId } }),
      db.fitwordAnswer.findMany({ where: { gameId } }),
      db.fitwordVote.findMany({ where: { gameId } }),
      db.fitwordAuthorGuess.findMany({ where: { gameId } }),
    ]);
    return {
      game: mapGame(game),
      players: players.map(mapPlayer),
      prompts: prompts.map(mapPrompt),
      answers: answers.map(mapAnswer),
      votes: votes.map(mapVote),
      authorGuesses: authorGuesses.map(mapAuthorGuess),
    };
  });
}

export async function findFitwordByCodeHash(hash: string): Promise<FitwordSnapshot | null> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const game = await db.game.findFirst({ where: { codeHash: hash } });
    if (!game) {
      return null;
    }
    return loadSnapshot({ type: "game-code", hash }, asString(game.id));
  });
}

export async function findFitwordById(userId: string, gameId: string): Promise<FitwordSnapshot | null> {
  return loadSnapshot({ type: "user", userId }, gameId);
}

export async function createFitwordRecord(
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
): Promise<FitwordSnapshot> {
  const gameId = createId("game");
  const playerId = createId("gplayer");
  await withScope({ type: "user", userId }, async (db) => {
    await db.game.create({
      data: {
        id: gameId,
        familyId: input.familyId,
        hostPersonId: input.hostPersonId,
        gameType: "fitword",
        codeHash: input.codeHash,
        joinCode: input.joinCode,
        status: "lobby",
        clueSeconds: 300,
        guessSeconds: 30,
        round3Variant: "judge",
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
  const snapshot = await findFitwordById(userId, gameId);
  if (!snapshot) {
    throw new Error("Game was not created");
  }
  return snapshot;
}

export const FITWORD_STALE_SAVE = "The game changed. Try again.";

export async function saveFitwordSnapshot(
  hash: string,
  snapshot: FitwordSnapshot,
  expectedVersion: number,
): Promise<void> {
  await withScope({ type: "game-code", hash }, async (db) => {
    const updated = await db.game.updateMany({
      where: { id: snapshot.game.id, version: expectedVersion },
      data: {
        status: snapshot.game.status,
        clueSeconds: snapshot.game.clueSeconds,
        guessSeconds: snapshot.game.guessSeconds,
        round3Variant: snapshot.game.round3Variant,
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
      throw new ConflictError(FITWORD_STALE_SAVE);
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
      const existing = await db.fitwordPrompt.findFirst({ where: { id: prompt.id } });
      const data = {
        targetPlayerId: prompt.targetPlayerId,
        adjective1: prompt.adjective1,
        adjective2: prompt.adjective2,
        adjective3: prompt.adjective3,
        constraintText: prompt.constraintText,
        seedWord: prompt.seedWord,
        updatedAt: new Date(),
      };
      if (existing) {
        await db.fitwordPrompt.updateMany({ where: { id: prompt.id }, data });
      } else {
        await db.fitwordPrompt.create({
          data: {
            id: prompt.id,
            gameId: prompt.gameId,
            familyId: prompt.familyId,
            authorId: prompt.authorId,
            round: prompt.round,
            slot: prompt.slot,
            ...data,
          },
        });
      }
    }
    for (const answer of snapshot.answers) {
      const existing = await db.fitwordAnswer.findFirst({ where: { id: answer.id } });
      const data = { word: answer.word, locked: answer.locked, updatedAt: new Date() };
      if (existing) {
        await db.fitwordAnswer.updateMany({ where: { id: answer.id }, data });
      } else {
        await db.fitwordAnswer.create({
          data: {
            id: answer.id,
            gameId: answer.gameId,
            familyId: answer.familyId,
            promptId: answer.promptId,
            playerId: answer.playerId,
            ...data,
          },
        });
      }
    }
    for (const vote of snapshot.votes) {
      const existing = await db.fitwordVote.findFirst({ where: { id: vote.id } });
      const data = { answerId: vote.answerId, locked: vote.locked, updatedAt: new Date() };
      if (existing) {
        await db.fitwordVote.updateMany({ where: { id: vote.id }, data });
      } else {
        await db.fitwordVote.create({
          data: {
            id: vote.id,
            gameId: vote.gameId,
            familyId: vote.familyId,
            promptId: vote.promptId,
            voterId: vote.voterId,
            ...data,
          },
        });
      }
    }
    for (const guess of snapshot.authorGuesses) {
      const existing = await db.fitwordAuthorGuess.findFirst({ where: { id: guess.id } });
      const data = {
        pickedPlayerId: guess.pickedPlayerId,
        points: guess.points,
        locked: guess.locked,
        updatedAt: new Date(),
      };
      if (existing) {
        await db.fitwordAuthorGuess.updateMany({ where: { id: guess.id }, data });
      } else {
        await db.fitwordAuthorGuess.create({
          data: {
            id: guess.id,
            gameId: guess.gameId,
            familyId: guess.familyId,
            promptId: guess.promptId,
            answerId: guess.answerId,
            guesserId: guess.guesserId,
            ...data,
          },
        });
      }
    }
  });
}

export async function insertFitwordScores(hash: string, rows: MemberScoreRow[]): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  await withScope({ type: "game-code", hash }, async (db) => {
    for (const row of rows) {
      const existing = await db.fitwordMemberScore.findFirst({
        where: { gameId: row.gameId, personId: row.personId },
      });
      if (!existing) {
        await db.fitwordMemberScore.create({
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

export async function listFitwordScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]> {
  if (familyIds.length === 0) {
    return [];
  }
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.fitwordMemberScore.findMany({
      where: { familyId: { in: familyIds } },
      orderBy: { playedAt: "desc" },
    });
    return rows.map(mapScore);
  });
}
