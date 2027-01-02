import { metric } from "@vercel/functions";
import {
  YAHTZEE_MAX_PLAYERS,
  YAHTZEE_NAME_MAX,
  cleanYahtzeeName,
  grandTotal,
  isAllowedYahtzeeScore,
  isGameCode,
  isYahtzeeMode,
  isYahtzeeScoreCategory,
  lowerTotal,
  normalizeGameCode,
  upperBonus,
  upperTotal,
  yahtzeeFirstName,
  yahtzeePath,
  type YahtzeeScoreCategory,
} from "@/lib/yahtzee";
import { cleanDisplayName } from "@/lib/mindreader";
import type { Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import { createId } from "@/server/db/scoped";
import { listFamiliesForUser } from "@/server/db/family-records";
import { codeHashTaken, readJoinAttempt, writeJoinAttempt } from "@/server/db/game-records";
import {
  YAHTZEE_STALE_SAVE,
  createYahtzeeRecord,
  findYahtzeeByCodeHash,
  insertYahtzeeScores,
  listYahtzeeFamilyRoster,
  listYahtzeeScores,
  saveYahtzeeSnapshot,
} from "@/server/db/yahtzee-records";
import { loadViewerPersonId } from "@/server/privacy/graph";
import { findPersonRowInScope } from "@/server/db/current-person";
import { withScope } from "@/server/db/scoped";
import { asString } from "@/server/db/map";
import { hashGameCode, hashGameSecret, hashIp, newGameCode, newPlayerToken } from "@/server/games/crypto";
import type { MemberScoreRow, PlayerRow } from "@/server/games/types";
import type { YahtzeeSnapshot, YahtzeeState } from "@/server/games/yahtzee-types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const PLAY_HOURS = 24;
const JOIN_WINDOW_MS = 15 * 60 * 1000;
const JOIN_MAX_FAILURES = 12;

export type YahtzeeRepository = {
  findByCodeHash(hash: string): Promise<YahtzeeSnapshot | null>;
  codeTaken(hash: string): Promise<boolean>;
  create(userId: string, input: Parameters<typeof createYahtzeeRecord>[1]): Promise<YahtzeeSnapshot>;
  save(hash: string, snapshot: YahtzeeSnapshot, expectedVersion: number): Promise<void>;
  insertScores(hash: string, rows: MemberScoreRow[]): Promise<void>;
  listScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]>;
  listRoster(userId: string, familyId: string): Promise<Array<{ personId: string; displayName: string }>>;
  readAttempt(hash: string, ipHash: string): Promise<Record<string, unknown> | null>;
  writeAttempt(
    hash: string,
    input: { id: string; ipHash: string; failedCount: number; windowStartedAt: Date; lockedUntil: Date | null },
  ): Promise<void>;
};

export type YahtzeeDeps = {
  findPersonId: (userId: string) => Promise<string | null>;
  findPersonName: (userId: string) => Promise<string>;
  listFamilyIds: (userId: string) => Promise<string[]>;
  defaultFamilyId: (userId: string) => Promise<string | null>;
  now: () => Date;
};

const records: YahtzeeRepository = {
  findByCodeHash: findYahtzeeByCodeHash,
  codeTaken: codeHashTaken,
  create: createYahtzeeRecord,
  save: saveYahtzeeSnapshot,
  insertScores: insertYahtzeeScores,
  listScores: listYahtzeeScores,
  listRoster: listYahtzeeFamilyRoster,
  readAttempt: readJoinAttempt,
  writeAttempt: writeJoinAttempt,
};

async function defaultPersonName(userId: string): Promise<string> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person
      ? yahtzeeFirstName({ givenName: asString(person.givenName), displayName: asString(person.displayName) })
      : "Player";
  });
}

const defaultDeps: YahtzeeDeps = {
  findPersonId: loadViewerPersonId,
  findPersonName: defaultPersonName,
  listFamilyIds: async (userId) => (await listFamiliesForUser(userId)).map((family) => family.id),
  defaultFamilyId: async (userId) => {
    const families = await listFamiliesForUser(userId);
    return families.find((family) => family.default)?.id ?? families[0]?.id ?? null;
  },
  now: () => new Date(),
};

function record(name: string, outcome: "success" | "error", startedAt: number) {
  metric(name, 1, { outcome });
  metric(`${name}.duration_ms`, Date.now() - startedAt);
}

function bump(snapshot: YahtzeeSnapshot) {
  snapshot.game.version += 1;
}

function expired(snapshot: YahtzeeSnapshot, now: Date): boolean {
  return snapshot.game.status === "expired" || new Date(snapshot.game.expiresAt).getTime() <= now.getTime();
}

function playerByToken(snapshot: YahtzeeSnapshot, token: string | null): PlayerRow | null {
  if (!token) {
    return null;
  }
  const hash = hashGameSecret(token);
  return snapshot.players.find((player) => player.tokenHash === hash) ?? null;
}

function sortedPlayers(snapshot: YahtzeeSnapshot): PlayerRow[] {
  return [...snapshot.players].sort((a, b) => a.joinOrder - b.joinOrder);
}

function scoresFor(snapshot: YahtzeeSnapshot, playerId: string) {
  return snapshot.game.yahtzeeScores[playerId] ?? {};
}

function refreshPlayerTotals(snapshot: YahtzeeSnapshot) {
  for (const player of snapshot.players) {
    player.score = grandTotal(scoresFor(snapshot, player.id));
  }
}

function canEditPlayer(snapshot: YahtzeeSnapshot, actor: PlayerRow | null, targetId: string): boolean {
  if (!actor || snapshot.game.status === "finished") {
    return false;
  }
  if (snapshot.game.yahtzeeMode === "host") {
    return actor.isHost;
  }
  return actor.id === targetId;
}

function presentState(snapshot: YahtzeeSnapshot, code: string, player: PlayerRow | null): YahtzeeState {
  refreshPlayerTotals(snapshot);
  const host = Boolean(player?.isHost);
  const finished = snapshot.game.status === "finished";
  const ranked = [...snapshot.players].sort((a, b) => b.score - a.score || a.joinOrder - b.joinOrder);
  const best = ranked[0]?.score ?? 0;
  return {
    code,
    familyId: snapshot.game.familyId,
    joined: Boolean(player),
    mode: snapshot.game.yahtzeeMode,
    status: snapshot.game.status,
    version: snapshot.game.version,
    playerCount: snapshot.players.length,
    you: player
      ? { id: player.id, displayName: player.displayName, isHost: player.isHost, total: player.score }
      : null,
    canManagePlayers: host && snapshot.game.yahtzeeMode === "host" && !finished,
    canReorderPlayers: host && !finished && snapshot.players.length > 1,
    canRenamePlayers: host && !finished,
    canFinish: host && !finished,
    familyMembers: host && snapshot.game.yahtzeeMode === "host" ? snapshot.game.yahtzeeRoster : [],
    players: sortedPlayers(snapshot).map((row) => {
      const scores = scoresFor(snapshot, row.id);
      return {
        id: row.id,
        displayName: row.displayName,
        personId: row.personId,
        isHost: row.isHost,
        joinOrder: row.joinOrder,
        you: player?.id === row.id,
        canEdit: canEditPlayer(snapshot, player, row.id),
        canRemove: host && snapshot.game.yahtzeeMode === "host" && !row.isHost && !finished,
        canRename: host && !finished,
        scores,
        upperTotal: upperTotal(scores),
        upperBonus: upperBonus(scores),
        lowerTotal: lowerTotal(scores),
        total: grandTotal(scores),
      };
    }),
    winners: finished ? ranked.filter((row) => row.score === best).map((row) => row.displayName) : [],
  };
}

async function uniqueCode(store: YahtzeeRepository): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = newGameCode();
    if (!(await store.codeTaken(hashGameCode(code)))) {
      return code;
    }
  }
  throw new ConflictError("Could not allocate a game code");
}

export function createYahtzeeService(store: YahtzeeRepository = records, deps: YahtzeeDeps = defaultDeps) {
  async function requireMember(actor: Actor) {
    if (!actor.userId) {
      throw new ForbiddenError("A signed-in user is required");
    }
    const personId = await deps.findPersonId(actor.userId);
    if (!personId) {
      throw new NotFoundError("Person not found");
    }
    const familyId = await deps.defaultFamilyId(actor.userId);
    if (!familyId) {
      throw new ValidationError("Join a family before creating a game");
    }
    const displayName = cleanDisplayName(await deps.findPersonName(actor.userId)) || "Player";
    return { userId: actor.userId, personId, familyId, displayName };
  }

  async function loadPlayable(code: string): Promise<{ code: string; hash: string; snapshot: YahtzeeSnapshot }> {
    const normalized = normalizeGameCode(code);
    if (!isGameCode(normalized)) {
      throw new NotFoundError("Game not found");
    }
    const hash = hashGameCode(normalized);
    const snapshot = await store.findByCodeHash(hash);
    if (!snapshot || snapshot.game.gameType !== "yahtzee" || expired(snapshot, deps.now())) {
      throw new NotFoundError("Game not found");
    }
    return { code: normalized, hash, snapshot };
  }

  async function persist(hash: string, snapshot: YahtzeeSnapshot, expectedVersion: number) {
    await store.save(hash, snapshot, expectedVersion);
  }

  async function withRetry<T>(run: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof ConflictError) || error.message !== YAHTZEE_STALE_SAVE) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new ConflictError(YAHTZEE_STALE_SAVE);
  }

  async function sync(code: string, token: string | null) {
    const loaded = await loadPlayable(code);
    return {
      ...loaded,
      expectedVersion: loaded.snapshot.game.version,
      player: playerByToken(loaded.snapshot, token),
    };
  }

  async function recordScores(hash: string, snapshot: YahtzeeSnapshot) {
    if (snapshot.game.scoresRecorded || snapshot.game.status !== "finished") {
      return;
    }
    refreshPlayerTotals(snapshot);
    const ranked = [...snapshot.players].sort((a, b) => b.score - a.score || a.joinOrder - b.joinOrder);
    const best = ranked[0]?.score ?? 0;
    const rows: MemberScoreRow[] = [];
    ranked.forEach((player, index) => {
      if (!player.personId) {
        return;
      }
      rows.push({
        id: createId("yscore"),
        gameId: snapshot.game.id,
        familyId: snapshot.game.familyId,
        personId: player.personId,
        displayName: player.displayName,
        score: player.score,
        placement: index + 1,
        won: player.score === best,
        playerCount: snapshot.players.length,
        playedAt: deps.now().toISOString(),
      });
    });
    await store.insertScores(hash, rows);
    snapshot.game.scoresRecorded = true;
  }

  function requireHost(player: PlayerRow | null) {
    if (!player?.isHost) {
      throw new ForbiddenError("Only the host can do that");
    }
    return player;
  }

  function requireOpen(snapshot: YahtzeeSnapshot) {
    if (snapshot.game.status === "finished") {
      throw new ConflictError("This score card is finished");
    }
  }

  function nameTaken(snapshot: YahtzeeSnapshot, displayName: string, exceptPlayerId?: string): boolean {
    const needle = displayName.toLowerCase();
    return snapshot.players.some(
      (player) => player.id !== exceptPlayerId && player.displayName.toLowerCase() === needle,
    );
  }

  function uniqueDisplayName(snapshot: YahtzeeSnapshot, desired: string): string {
    const base = cleanYahtzeeName(desired) || "Player";
    if (!nameTaken(snapshot, base)) {
      return base;
    }
    for (let index = 2; index < 100; index += 1) {
      const suffix = ` ${index}`;
      const candidate = `${base.slice(0, Math.max(1, YAHTZEE_NAME_MAX - suffix.length))}${suffix}`;
      if (!nameTaken(snapshot, candidate)) {
        return candidate;
      }
    }
    throw new ValidationError("That name is already on the card");
  }

  function addPlayer(
    snapshot: YahtzeeSnapshot,
    input: { displayName: string; personId: string | null; tokenHash: string; isHost?: boolean; uniquify?: boolean },
  ): PlayerRow {
    if (snapshot.players.length >= YAHTZEE_MAX_PLAYERS) {
      throw new ValidationError("This score card is full");
    }
    const requested = cleanYahtzeeName(input.displayName);
    if (!requested) {
      throw new ValidationError("Enter a first name");
    }
    const displayName = input.uniquify ? uniqueDisplayName(snapshot, requested) : requested;
    if (nameTaken(snapshot, displayName)) {
      throw new ValidationError("That name is already on the card");
    }
    if (input.personId && snapshot.players.some((player) => player.personId === input.personId)) {
      throw new ValidationError("That family member is already on the card");
    }
    const player: PlayerRow = {
      id: createId("gplayer"),
      gameId: snapshot.game.id,
      familyId: snapshot.game.familyId,
      personId: input.personId,
      displayName,
      tokenHash: input.tokenHash,
      isHost: Boolean(input.isHost),
      score: 0,
      joinOrder: Math.max(0, ...snapshot.players.map((row) => row.joinOrder)) + 1,
    };
    snapshot.players.push(player);
    snapshot.game.yahtzeeScores[player.id] = {};
    return player;
  }

  return {
    async createYahtzee(actor: Actor, modeInput: string) {
      const startedAt = Date.now();
      try {
        if (!isYahtzeeMode(modeInput)) {
          throw new ValidationError("Choose a score card mode");
        }
        const member = await requireMember(actor);
        const code = await uniqueCode(store);
        const token = newPlayerToken();
        const roster = await store.listRoster(member.userId, member.familyId);
        const snapshot = await store.create(member.userId, {
          familyId: member.familyId,
          hostPersonId: member.personId,
          codeHash: hashGameCode(code),
          joinCode: code,
          hostName: member.displayName,
          hostTokenHash: hashGameSecret(token),
          mode: modeInput,
          roster,
          expiresAt: new Date(deps.now().getTime() + PLAY_HOURS * 3600_000),
        });
        snapshot.game.yahtzeeScores[snapshot.players[0]?.id ?? ""] = {};
        record("games.yahtzee.create", "success", startedAt);
        return {
          code,
          path: yahtzeePath(code),
          url: `${appOrigin().replace(/\/$/, "")}${yahtzeePath(code)}`,
          token,
          state: presentState(snapshot, code, snapshot.players[0] ?? null),
        };
      } catch (error) {
        record("games.yahtzee.create", "error", startedAt);
        throw error;
      }
    },

    async scores(actor: Actor) {
      const member = await requireMember(actor);
      const familyIds = await deps.listFamilyIds(member.userId);
      const rows = await store.listScores(member.userId, familyIds);
      const mine = rows.filter((row) => row.personId === member.personId);
      const byPerson = new Map<string, { personId: string; displayName: string; games: number; wins: number; points: number }>();
      for (const row of rows) {
        const current = byPerson.get(row.personId) ?? {
          personId: row.personId,
          displayName: row.displayName,
          games: 0,
          wins: 0,
          points: 0,
        };
        current.games += 1;
        current.wins += row.won ? 1 : 0;
        current.points += row.score;
        current.displayName = row.displayName;
        byPerson.set(row.personId, current);
      }
      return {
        history: mine.slice(0, 20),
        standings: [...byPerson.values()].sort((a, b) => b.wins - a.wins || b.points - a.points || a.displayName.localeCompare(b.displayName)),
        totals: {
          games: mine.length,
          wins: mine.filter((row) => row.won).length,
          points: mine.reduce((sum, row) => sum + row.score, 0),
        },
      };
    },

    async publicState(code: string, token: string | null) {
      const { snapshot, player, code: normalized } = await sync(code, token);
      return presentState(snapshot, normalized, player);
    },

    async join(
      code: string,
      input: { displayName?: string; token?: string | null; actor?: Actor | null; ip?: string },
    ) {
      const normalized = normalizeGameCode(code);
      const hash = hashGameCode(isGameCode(normalized) ? normalized : "AAAA");
      const ipHash = hashIp(input.ip ?? "unknown");
      const attempt = await store.readAttempt(hash, ipHash);
      const now = deps.now();
      if (attempt?.lockedUntil && new Date(String(attempt.lockedUntil)).getTime() > now.getTime()) {
        throw new ForbiddenError("Too many join attempts. Try again later.");
      }

      return withRetry(async () => {
        let snapshot: YahtzeeSnapshot | null = null;
        try {
          snapshot = (await loadPlayable(normalized)).snapshot;
        } catch (error) {
          const windowStartedAt = attempt?.windowStartedAt ? new Date(String(attempt.windowStartedAt)) : now;
          const inWindow = now.getTime() - windowStartedAt.getTime() < JOIN_WINDOW_MS;
          const failedCount = inWindow ? Number(attempt?.failedCount ?? 0) + 1 : 1;
          await store.writeAttempt(hash, {
            id: typeof attempt?.id === "string" ? attempt.id : createId("gjoin"),
            ipHash,
            failedCount,
            windowStartedAt: inWindow ? windowStartedAt : now,
            lockedUntil: failedCount >= JOIN_MAX_FAILURES ? new Date(now.getTime() + JOIN_WINDOW_MS) : null,
          });
          throw error;
        }

        const existing = playerByToken(snapshot, input.token ?? null);
        if (existing) {
          return { token: input.token as string, state: presentState(snapshot, normalized, existing) };
        }

        if (snapshot.game.yahtzeeMode === "host") {
          return { token: input.token ?? "", state: presentState(snapshot, normalized, null) };
        }

        let personId: string | null = null;
        let displayName = cleanYahtzeeName(input.displayName ?? "");
        const expectedVersion = snapshot.game.version;
        if (input.actor?.userId) {
          personId = await deps.findPersonId(input.actor.userId);
          const seated = personId ? snapshot.players.find((player) => player.personId === personId) : null;
          if (seated) {
            const token = newPlayerToken();
            seated.tokenHash = hashGameSecret(token);
            bump(snapshot);
            await persist(hashGameCode(normalized), snapshot, expectedVersion);
            return { token, state: presentState(snapshot, normalized, seated) };
          }
          displayName = cleanYahtzeeName(await deps.findPersonName(input.actor.userId)) || displayName;
        }

        requireOpen(snapshot);
        const token = newPlayerToken();
        const player = addPlayer(snapshot, {
          displayName,
          personId,
          tokenHash: hashGameSecret(token),
          uniquify: Boolean(personId),
        });
        bump(snapshot);
        await persist(hashGameCode(normalized), snapshot, expectedVersion);
        return { token, state: presentState(snapshot, normalized, player) };
      });
    },

    async addMember(
      code: string,
      token: string | null,
      input: { personId?: string; displayName?: string },
    ) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        requireHost(player);
        requireOpen(snapshot);
        if (snapshot.game.yahtzeeMode !== "host") {
          throw new ForbiddenError("Players join this card with the 4-letter code");
        }
        let personId: string | null = null;
        let displayName = cleanYahtzeeName(input.displayName ?? "");
        if (input.personId) {
          const member = snapshot.game.yahtzeeRoster.find((row) => row.personId === input.personId);
          if (!member) {
            throw new ValidationError("That family member is not in this family");
          }
          personId = member.personId;
          displayName = member.displayName;
        }
        addPlayer(snapshot, {
          displayName,
          personId,
          tokenHash: hashGameSecret(newPlayerToken()),
          uniquify: Boolean(personId),
        });
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async removePlayer(code: string, token: string | null, playerId: string) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        requireHost(player);
        requireOpen(snapshot);
        if (snapshot.game.yahtzeeMode !== "host") {
          throw new ForbiddenError("Only a scorekeeper card can remove players");
        }
        const target = snapshot.players.find((row) => row.id === playerId);
        if (!target) {
          throw new NotFoundError("Player not found");
        }
        if (target.isHost) {
          throw new ValidationError("The host stays on the card");
        }
        snapshot.players = snapshot.players.filter((row) => row.id !== playerId);
        delete snapshot.game.yahtzeeScores[playerId];
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async renamePlayer(code: string, token: string | null, playerId: string, displayNameInput: string) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        requireHost(player);
        requireOpen(snapshot);
        const target = snapshot.players.find((row) => row.id === playerId);
        if (!target) {
          throw new NotFoundError("Player not found");
        }
        const displayName = cleanYahtzeeName(displayNameInput);
        if (!displayName) {
          throw new ValidationError("Enter a first name");
        }
        if (nameTaken(snapshot, displayName, target.id)) {
          throw new ValidationError("That name is already on the card");
        }
        target.displayName = displayName;
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async reorderPlayers(code: string, token: string | null, playerIds: string[]) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        requireHost(player);
        requireOpen(snapshot);
        const currentIds = snapshot.players.map((row) => row.id);
        if (
          playerIds.length !== currentIds.length ||
          new Set(playerIds).size !== playerIds.length ||
          playerIds.some((id) => !currentIds.includes(id))
        ) {
          throw new ValidationError("Send every player once in the new order");
        }
        playerIds.forEach((id, index) => {
          const row = snapshot.players.find((playerRow) => playerRow.id === id);
          if (row) {
            row.joinOrder = index + 1;
          }
        });
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async setScore(
      code: string,
      token: string | null,
      input: { playerId: string; category: string; value: number | null },
    ) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        requireOpen(snapshot);
        if (!player) {
          throw new ForbiddenError("Join this score card first");
        }
        const target = snapshot.players.find((row) => row.id === input.playerId);
        if (!target) {
          throw new NotFoundError("Player not found");
        }
        if (!canEditPlayer(snapshot, player, target.id)) {
          throw new ForbiddenError("You can only fill in your own scores");
        }
        if (!isYahtzeeScoreCategory(input.category)) {
          throw new ValidationError("Choose a score box");
        }
        const category = input.category as YahtzeeScoreCategory;
        const scores = { ...(snapshot.game.yahtzeeScores[target.id] ?? {}) };
        if (input.value === null) {
          delete scores[category];
        } else {
          if (!Number.isInteger(input.value) || !isAllowedYahtzeeScore(category, input.value)) {
            throw new ValidationError("That score is not valid for this box");
          }
          scores[category] = input.value;
        }
        snapshot.game.yahtzeeScores[target.id] = scores;
        refreshPlayerTotals(snapshot);
        snapshot.game.expiresAt = new Date(deps.now().getTime() + PLAY_HOURS * 3600_000).toISOString();
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async stop(code: string, token: string | null) {
      return withRetry(async () => {
        const { snapshot, player, hash, expectedVersion } = await sync(code, token);
        requireHost(player);
        requireOpen(snapshot);
        snapshot.game.status = "expired";
        snapshot.game.phase = "finished";
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return { stopped: true as const };
      });
    },

    async finish(code: string, token: string | null) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        requireHost(player);
        requireOpen(snapshot);
        snapshot.game.status = "finished";
        snapshot.game.phase = "finished";
        refreshPlayerTotals(snapshot);
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        await recordScores(hash, snapshot);
        const recordedVersion = snapshot.game.version;
        snapshot.game.scoresRecorded = true;
        bump(snapshot);
        await persist(hash, snapshot, recordedVersion);
        return presentState(snapshot, normalized, player);
      });
    },
  };
}

export type YahtzeeService = ReturnType<typeof createYahtzeeService>;
