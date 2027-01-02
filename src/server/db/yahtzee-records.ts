import { isYahtzeeMode, parseYahtzeeCard, parseYahtzeeRoster, yahtzeeFirstName, type YahtzeeMode } from "@/lib/yahtzee";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope } from "@/server/db/scoped";
import { ConflictError } from "@/server/tenancy/errors";
import type { MemberScoreRow, PlayerRow } from "@/server/games/types";
import type { YahtzeeGameRow, YahtzeeSnapshot, YahtzeeStatus } from "@/server/games/yahtzee-types";

type Row = Record<string, unknown>;
type Scope = { type: "user"; userId: string } | { type: "game-code"; hash: string };

export const YAHTZEE_STALE_SAVE = "The game changed. Try again.";

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function mapGame(row: Row): YahtzeeGameRow {
  const mode = asString(row.yahtzeeMode);
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    hostPersonId: asString(row.hostPersonId),
    gameType: asString(row.gameType),
    codeHash: asString(row.codeHash),
    status: asString(row.status, "playing") as YahtzeeStatus,
    yahtzeeMode: isYahtzeeMode(mode) ? mode : "host",
    yahtzeeScores: parseYahtzeeCard(row.yahtzeeScores),
    yahtzeeRoster: parseYahtzeeRoster(row.yahtzeeRoster),
    phase: asString(row.phase, "playing") as YahtzeeGameRow["phase"],
    version: asNumber(row.version, 1),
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

async function loadSnapshot(scope: Scope, gameId: string): Promise<YahtzeeSnapshot | null> {
  return withScope(scope, async (db) => {
    const game = await db.game.findFirst({ where: { id: gameId } });
    if (!game) {
      return null;
    }
    const players = await db.gamePlayer.findMany({ where: { gameId }, orderBy: { joinOrder: "asc" } });
    return {
      game: mapGame(game),
      players: players.map(mapPlayer),
    };
  });
}

export async function findYahtzeeByCodeHash(hash: string): Promise<YahtzeeSnapshot | null> {
  return withScope({ type: "game-code", hash }, async (db) => {
    const game = await db.game.findFirst({ where: { codeHash: hash } });
    if (!game) {
      return null;
    }
    return loadSnapshot({ type: "game-code", hash }, asString(game.id));
  });
}

export async function findYahtzeeById(userId: string, gameId: string): Promise<YahtzeeSnapshot | null> {
  return loadSnapshot({ type: "user", userId }, gameId);
}

export async function createYahtzeeRecord(
  userId: string,
  input: {
    familyId: string;
    hostPersonId: string;
    codeHash: string;
    joinCode: string;
    hostName: string;
    hostTokenHash: string;
    mode: YahtzeeMode;
    roster: Array<{ personId: string; displayName: string }>;
    expiresAt: Date;
  },
): Promise<YahtzeeSnapshot> {
  const gameId = createId("game");
  const playerId = createId("gplayer");
  await withScope({ type: "user", userId }, async (db) => {
    await db.game.create({
      data: {
        id: gameId,
        familyId: input.familyId,
        hostPersonId: input.hostPersonId,
        gameType: "yahtzee",
        codeHash: input.codeHash,
        joinCode: input.joinCode,
        status: "playing",
        yahtzeeMode: input.mode,
        yahtzeeScores: {},
        yahtzeeRoster: input.roster,
        round: 0,
        phase: "playing",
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
  const snapshot = await findYahtzeeById(userId, gameId);
  if (!snapshot) {
    throw new Error("Game was not created");
  }
  return snapshot;
}

export async function saveYahtzeeSnapshot(
  hash: string,
  snapshot: YahtzeeSnapshot,
  expectedVersion: number,
): Promise<void> {
  await withScope({ type: "game-code", hash }, async (db) => {
    const updated = await db.game.updateMany({
      where: { id: snapshot.game.id, version: expectedVersion },
      data: {
        status: snapshot.game.status,
        yahtzeeMode: snapshot.game.yahtzeeMode,
        yahtzeeScores: snapshot.game.yahtzeeScores,
        yahtzeeRoster: snapshot.game.yahtzeeRoster,
        phase: snapshot.game.phase,
        version: snapshot.game.version,
        scoresRecorded: snapshot.game.scoresRecorded,
        expiresAt: new Date(snapshot.game.expiresAt),
        updatedAt: new Date(),
      },
    });
    if (!updated || typeof updated !== "object" || !("count" in updated) || updated.count !== 1) {
      throw new ConflictError(YAHTZEE_STALE_SAVE);
    }
    const keepIds = snapshot.players.map((player) => player.id);
    await db.gamePlayer.deleteMany({
      where: { gameId: snapshot.game.id, id: { notIn: keepIds } },
    });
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
            joinOrder: player.joinOrder,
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
  });
}

export async function insertYahtzeeScores(hash: string, rows: MemberScoreRow[]): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  await withScope({ type: "game-code", hash }, async (db) => {
    for (const row of rows) {
      const existing = await db.yahtzeeMemberScore.findFirst({
        where: { gameId: row.gameId, personId: row.personId },
      });
      if (!existing) {
        await db.yahtzeeMemberScore.create({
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

export async function listYahtzeeScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]> {
  if (familyIds.length === 0) {
    return [];
  }
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.yahtzeeMemberScore.findMany({
      where: { familyId: { in: familyIds } },
      orderBy: { playedAt: "desc" },
    });
    return rows.map(mapScore);
  });
}

export async function listYahtzeeFamilyRoster(
  userId: string,
  familyId: string,
): Promise<Array<{ personId: string; displayName: string }>> {
  return withScope({ type: "user", userId }, async (db) => {
    const memberships = await db.familyMembership.findMany({ where: { familyId } });
    const roster: Array<{ personId: string; displayName: string }> = [];
    for (const membership of memberships) {
      const personId = asString(membership.personId);
      if (!personId) {
        continue;
      }
      const person = await db.person.findFirst({ where: { id: personId } });
      if (!person) {
        continue;
      }
      roster.push({
        personId,
        displayName: yahtzeeFirstName({
          givenName: asString(person.givenName),
          displayName: asString(person.displayName),
        }),
      });
    }
    return roster.sort((a, b) => a.displayName.localeCompare(b.displayName));
  });
}
