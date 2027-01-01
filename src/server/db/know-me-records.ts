import type { KnowMeDecoySource, KnowMePhase, KnowMePromptKind, KnowMeRound2Format, KnowMeStatus } from "@/lib/know-me";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";
import type { MemberScoreRow, PlayerRow } from "@/server/games/types";
import type {
  KnowMeAnswerRow,
  KnowMeGameRow,
  KnowMeGuessRow,
  KnowMePromptRow,
  KnowMeSnapshot,
} from "@/server/games/know-me-types";
import { ConflictError } from "@/server/tenancy/errors";

export const KNOW_ME_STALE_SAVE = "The game changed. Try again.";

type Row = Record<string, unknown>;
type Scope = { type: "user"; userId: string } | { type: "game-code"; hash: string };

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseList(value: unknown): string[] {
  if (typeof value !== "string" || !value) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function mapGame(row: Row): KnowMeGameRow {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    hostPersonId: asString(row.hostPersonId),
    gameType: asString(row.gameType),
    codeHash: asString(row.codeHash),
    status: asString(row.status, "lobby") as KnowMeStatus,
    clueSeconds: asNumber(row.clueSeconds, 300),
    guessSeconds: asNumber(row.guessSeconds, 20),
    round2Format: asString(row.round2Format, "a") as KnowMeRound2Format,
    decoySource: asString(row.decoySource, "generated") as KnowMeDecoySource,
    round: asNumber(row.round),
    phase: asString(row.phase, "lobby") as KnowMePhase,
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

function mapPrompt(row: Row): KnowMePromptRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    authorId: asStringOrNull(row.authorId),
    round: asNumber(row.round),
    slot: asNumber(row.slot),
    kind: asString(row.kind, "obscure") as KnowMePromptKind,
    promptKey: asString(row.promptKey),
    text: asString(row.text),
    scaleLow: asString(row.scaleLow),
    scaleHigh: asString(row.scaleHigh),
  };
}

function mapAnswer(row: Row): KnowMeAnswerRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    promptId: asString(row.promptId),
    playerId: asString(row.playerId),
    text: asString(row.text),
    scaleValue: asNumberOrNull(row.scaleValue),
    pickedPlayerId: asStringOrNull(row.pickedPlayerId),
    decoys: parseList(row.decoysJson),
    choices: parseList(row.choicesJson),
    locked: asBoolean(row.locked),
  };
}

function mapGuess(row: Row): KnowMeGuessRow {
  return {
    id: asString(row.id),
    gameId: asString(row.gameId),
    familyId: asString(row.familyId),
    promptId: asString(row.promptId),
    guesserId: asString(row.guesserId),
    targetPlayerId: asString(row.targetPlayerId),
    choiceText: asString(row.choiceText),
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

async function loadSnapshot(scope: Scope, gameId: string): Promise<KnowMeSnapshot | null> {
  return withScope(scope, async (db) => {
    const game = await db.game.findFirst({ where: { id: gameId } });
    if (!game) {
      return null;
    }
    const [players, prompts, answers, guesses] = await Promise.all([
      db.gamePlayer.findMany({ where: { gameId }, orderBy: { joinOrder: "asc" } }),
      db.knowMePrompt.findMany({ where: { gameId } }),
      db.knowMeAnswer.findMany({ where: { gameId } }),
      db.knowMeGuess.findMany({ where: { gameId } }),
    ]);
    return {
      game: mapGame(game),
      players: players.map(mapPlayer),
      prompts: prompts.map(mapPrompt),
      answers: answers.map(mapAnswer),
      guesses: guesses.map(mapGuess),
    };
  });
}

export async function findKnowMeByCodeHash(hash: string): Promise<KnowMeSnapshot | null> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const game = await db.game.findFirst({ where: { codeHash: hash } });
    if (!game) {
      return null;
    }
    return loadSnapshot({ type: "game-code", hash }, asString(game.id));
  });
}

export async function findKnowMeById(userId: string, gameId: string): Promise<KnowMeSnapshot | null> {
  return loadSnapshot({ type: "user", userId }, gameId);
}

export async function createKnowMeRecord(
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
): Promise<KnowMeSnapshot> {
  const gameId = createId("game");
  const playerId = createId("gplayer");
  await withScope({ type: "user", userId }, async (db) => {
    await db.game.create({
      data: {
        id: gameId,
        familyId: input.familyId,
        hostPersonId: input.hostPersonId,
        gameType: "know-me",
        codeHash: input.codeHash,
        joinCode: input.joinCode,
        status: "lobby",
        clueSeconds: 300,
        guessSeconds: 20,
        round2Format: "a",
        decoySource: "generated",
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
  const snapshot = await findKnowMeById(userId, gameId);
  if (!snapshot) {
    throw new Error("Game was not created");
  }
  return snapshot;
}

export async function saveKnowMeSnapshot(
  hash: string,
  snapshot: KnowMeSnapshot,
  expectedVersion: number,
): Promise<void> {
  await withScope({ type: "game-code", hash }, async (db) => {
    const updated = await db.game.updateMany({
      where: { id: snapshot.game.id, version: expectedVersion },
      data: {
        status: snapshot.game.status,
        clueSeconds: snapshot.game.clueSeconds,
        guessSeconds: snapshot.game.guessSeconds,
        round2Format: snapshot.game.round2Format,
        decoySource: snapshot.game.decoySource,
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
      throw new ConflictError(KNOW_ME_STALE_SAVE);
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
      const existing = await db.knowMePrompt.findFirst({ where: { id: prompt.id } });
      if (existing) {
        await db.knowMePrompt.updateMany({
          where: { id: prompt.id },
          data: {
            text: prompt.text,
            scaleLow: prompt.scaleLow,
            scaleHigh: prompt.scaleHigh,
            updatedAt: new Date(),
          },
        });
      } else {
        await db.knowMePrompt.create({
          data: {
            id: prompt.id,
            gameId: prompt.gameId,
            familyId: prompt.familyId,
            authorId: prompt.authorId,
            round: prompt.round,
            slot: prompt.slot,
            kind: prompt.kind,
            promptKey: prompt.promptKey,
            text: prompt.text,
            scaleLow: prompt.scaleLow,
            scaleHigh: prompt.scaleHigh,
            updatedAt: new Date(),
          },
        });
      }
    }
    for (const answer of snapshot.answers) {
      const existing = await db.knowMeAnswer.findFirst({ where: { id: answer.id } });
      const data = {
        text: answer.text,
        scaleValue: answer.scaleValue,
        pickedPlayerId: answer.pickedPlayerId,
        decoysJson: JSON.stringify(answer.decoys),
        choicesJson: JSON.stringify(answer.choices),
        locked: answer.locked,
        updatedAt: new Date(),
      };
      if (existing) {
        await db.knowMeAnswer.updateMany({ where: { id: answer.id }, data });
      } else {
        await db.knowMeAnswer.create({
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
    for (const guess of snapshot.guesses) {
      const existing = await db.knowMeGuess.findFirst({ where: { id: guess.id } });
      const data = {
        choiceText: guess.choiceText,
        pickedPlayerId: guess.pickedPlayerId,
        points: guess.points,
        locked: guess.locked,
        lockedAt: guess.locked ? new Date() : null,
        updatedAt: new Date(),
      };
      if (existing) {
        await db.knowMeGuess.updateMany({ where: { id: guess.id }, data });
      } else {
        await db.knowMeGuess.create({
          data: {
            id: guess.id,
            gameId: guess.gameId,
            familyId: guess.familyId,
            promptId: guess.promptId,
            guesserId: guess.guesserId,
            targetPlayerId: guess.targetPlayerId,
            ...data,
          },
        });
      }
    }
  });
}

export async function insertKnowMeScores(hash: string, rows: MemberScoreRow[]): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  await withScope({ type: "game-code", hash }, async (db) => {
    for (const row of rows) {
      const existing = await db.knowMeMemberScore.findFirst({
        where: { gameId: row.gameId, personId: row.personId },
      });
      if (!existing) {
        await db.knowMeMemberScore.create({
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

export async function listKnowMeScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]> {
  if (familyIds.length === 0) {
    return [];
  }
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.knowMeMemberScore.findMany({
      where: { familyId: { in: familyIds } },
      orderBy: { playedAt: "desc" },
    });
    return rows.map(mapScore);
  });
}

export async function countRecentKnowMeDecoys(hash: string, since: Date): Promise<number> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const rows = await db.knowMeAnswer.findMany({
      where: { updatedAt: { gte: since } },
    });
    return rows.filter((row) => parseList(row.decoysJson).length > 0).length;
  });
}
