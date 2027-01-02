import { metric } from "@vercel/functions";
import {
  MINDREADER_CLUE_SECONDS_MAX,
  MINDREADER_CLUE_SECONDS_MIN,
  MINDREADER_DEFAULT_CLUE_SECONDS,
  MINDREADER_DEFAULT_GUESS_SECONDS,
  MINDREADER_GUESS_SECONDS_MAX,
  MINDREADER_GUESS_SECONDS_MIN,
  MINDREADER_MAX_PLAYERS,
  MINDREADER_MIN_PLAYERS,
  MINDREADER_PROMPTS_PER_ROUND,
  MINDREADER_ROUNDS,
  clampCenter,
  cleanClue,
  cleanDisplayName,
  cleanLabel,
  guessSecondsTotal,
  isGameCode,
  mindreaderPath,
  normalizeGameCode,
  playerColor,
  randomPair,
  randomTarget,
  scoreGuess,
  seededShuffle,
} from "@/lib/mindreader";
import type { OpenFamilyGame } from "@/lib/games";
import type { Actor } from "@/server/auth/actor";
import { createId } from "@/server/db/scoped";
import { listFamiliesForUser } from "@/server/db/family-records";
import {
  codeHashTaken,
  createGameRecord,
  findGameByCodeHash,
  insertMemberScores,
  listMemberScores,
  listOpenFamilyGames,
  MINDREADER_STALE_SAVE,
  readJoinAttempt,
  saveGameSnapshot,
  stopFamilyGame,
  writeJoinAttempt,
} from "@/server/db/game-records";
import { loadViewerPersonId } from "@/server/privacy/graph";
import { findPersonRowInScope } from "@/server/db/current-person";
import { withScope } from "@/server/db/scoped";
import { asString } from "@/server/db/map";
import { hashGameCode, hashGameSecret, hashIp, newGameCode, newPlayerToken } from "@/server/games/crypto";
import type {
  GameSnapshot,
  GuessRow,
  MemberScoreRow,
  MindreaderState,
  PlayerRow,
  PromptRow,
} from "@/server/games/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import { appOrigin } from "@/server/auth/origin";

const LOBBY_HOURS = 24;
const PLAY_HOURS = 24;
const JOIN_WINDOW_MS = 15 * 60 * 1000;
const JOIN_MAX_FAILURES = 12;

export type GamesRepository = {
  findByCodeHash(hash: string): Promise<GameSnapshot | null>;
  codeTaken(hash: string): Promise<boolean>;
  create(userId: string, input: Parameters<typeof createGameRecord>[1]): Promise<GameSnapshot>;
  save(hash: string, snapshot: GameSnapshot, expectedVersion: number): Promise<void>;
  insertScores(hash: string, rows: MemberScoreRow[]): Promise<void>;
  listScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]>;
  listOpen(userId: string, familyIds: string[], now: Date): Promise<OpenFamilyGame[]>;
  stopOpen(userId: string, familyIds: string[], gameId: string, now: Date): Promise<boolean>;
  readAttempt(hash: string, ipHash: string): Promise<Record<string, unknown> | null>;
  writeAttempt(
    hash: string,
    input: { id: string; ipHash: string; failedCount: number; windowStartedAt: Date; lockedUntil: Date | null },
  ): Promise<void>;
};

export type GamesDeps = {
  findPersonId: (userId: string) => Promise<string | null>;
  findPersonName: (userId: string) => Promise<string>;
  listFamilyIds: (userId: string) => Promise<string[]>;
  defaultFamilyId: (userId: string) => Promise<string | null>;
  now: () => Date;
  random: () => number;
};

const records: GamesRepository = {
  findByCodeHash: findGameByCodeHash,
  codeTaken: codeHashTaken,
  create: createGameRecord,
  save: saveGameSnapshot,
  insertScores: insertMemberScores,
  listScores: listMemberScores,
  listOpen: listOpenFamilyGames,
  stopOpen: stopFamilyGame,
  readAttempt: readJoinAttempt,
  writeAttempt: writeJoinAttempt,
};

async function defaultPersonName(userId: string): Promise<string> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? asString(person.displayName) || asString(person.givenName) || "Player" : "Player";
  });
}

const defaultDeps: GamesDeps = {
  findPersonId: loadViewerPersonId,
  findPersonName: defaultPersonName,
  listFamilyIds: async (userId) => (await listFamiliesForUser(userId)).map((family) => family.id),
  defaultFamilyId: async (userId) => {
    const families = await listFamiliesForUser(userId);
    return families.find((family) => family.default)?.id ?? families[0]?.id ?? null;
  },
  now: () => new Date(),
  random: () => Math.random(),
};

function record(name: string, outcome: "success" | "error", startedAt: number) {
  metric(name, 1, { outcome });
  metric(`${name}.duration_ms`, Date.now() - startedAt);
}

function bump(snapshot: GameSnapshot) {
  snapshot.game.version += 1;
}

function addMs(date: Date, ms: number): string {
  return new Date(date.getTime() + ms).toISOString();
}

function expired(snapshot: GameSnapshot, now: Date): boolean {
  return snapshot.game.status === "expired" || new Date(snapshot.game.expiresAt).getTime() <= now.getTime();
}

function playerByToken(snapshot: GameSnapshot, token: string | null): PlayerRow | null {
  if (!token) {
    return null;
  }
  const hash = hashGameSecret(token);
  return snapshot.players.find((player) => player.tokenHash === hash) ?? null;
}

function sortedPlayers(snapshot: GameSnapshot): PlayerRow[] {
  return [...snapshot.players].sort((a, b) => a.joinOrder - b.joinOrder);
}

function roundPrompts(snapshot: GameSnapshot, round = snapshot.game.round): PromptRow[] {
  return snapshot.prompts.filter((prompt) => prompt.round === round);
}

function promptReady(prompt: PromptRow, round: number): boolean {
  if (!prompt.clue || !prompt.leftLabel || !prompt.rightLabel) {
    return false;
  }
  if (round === 3 && prompt.targetCenter == null) {
    return false;
  }
  return prompt.targetCenter != null;
}

function ensureGuessRows(snapshot: GameSnapshot) {
  for (const prompt of roundPrompts(snapshot)) {
    for (const player of snapshot.players) {
      if (player.id === prompt.authorId) {
        continue;
      }
      const exists = snapshot.guesses.some((guess) => guess.promptId === prompt.id && guess.guesserId === player.id);
      if (!exists) {
        snapshot.guesses.push({
          id: createId("mguess"),
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          promptId: prompt.id,
          guesserId: player.id,
          guessedCenter: 50,
          points: 0,
          locked: false,
        });
      }
    }
  }
}

function startClueRound(snapshot: GameSnapshot, round: number, now: Date, random: () => number) {
  snapshot.game.round = round;
  snapshot.game.phase = "clue";
  snapshot.game.revealIndex = 0;
  snapshot.game.status = "playing";
  snapshot.game.phaseEndsAt = addMs(now, snapshot.game.clueSeconds * 1000);
  snapshot.game.expiresAt = addMs(now, PLAY_HOURS * 3600_000);
  for (const player of sortedPlayers(snapshot)) {
    for (let slot = 1; slot <= MINDREADER_PROMPTS_PER_ROUND; slot += 1) {
      const pair = round === 1 ? randomPair(random) : ["", ""];
      snapshot.prompts.push({
        id: createId("mprompt"),
        gameId: snapshot.game.id,
        familyId: snapshot.game.familyId,
        authorId: player.id,
        round,
        slot,
        leftLabel: pair[0],
        rightLabel: pair[1],
        targetCenter: round === 3 ? null : randomTarget(random),
        clue: "",
      });
    }
  }
}

function startGuessPhase(snapshot: GameSnapshot, now: Date) {
  for (const prompt of roundPrompts(snapshot)) {
    if (!prompt.clue) {
      prompt.clue = "";
    }
    if (!prompt.leftLabel) {
      prompt.leftLabel = "This";
    }
    if (!prompt.rightLabel) {
      prompt.rightLabel = "That";
    }
    if (prompt.targetCenter == null) {
      prompt.targetCenter = 50;
    }
  }
  ensureGuessRows(snapshot);
  snapshot.game.phase = "guess";
  snapshot.game.revealIndex = 0;
  snapshot.game.phaseEndsAt = addMs(now, guessSecondsTotal(snapshot.players.length, snapshot.game.guessSeconds) * 1000);
}

function scoreRound(snapshot: GameSnapshot) {
  const prompts = new Map(roundPrompts(snapshot).map((prompt) => [prompt.id, prompt]));
  for (const guess of snapshot.guesses) {
    const prompt = prompts.get(guess.promptId);
    if (!prompt || prompt.targetCenter == null) {
      continue;
    }
    if (!guess.locked) {
      guess.locked = true;
      guess.guessedCenter = clampCenter(guess.guessedCenter);
    }
    const points = prompt.clue ? scoreGuess(prompt.targetCenter, guess.guessedCenter) : 0;
    guess.points = points;
    const guesser = snapshot.players.find((player) => player.id === guess.guesserId);
    const author = snapshot.players.find((player) => player.id === prompt.authorId);
    if (guesser) {
      guesser.score += points;
    }
    if (author) {
      author.score += points;
    }
  }
}

function finishGame(snapshot: GameSnapshot) {
  snapshot.game.phase = "finished";
  snapshot.game.status = "finished";
  snapshot.game.phaseEndsAt = null;
}

function tick(snapshot: GameSnapshot, now: Date, random: () => number): boolean {
  if (expired(snapshot, now) && snapshot.game.status === "lobby") {
    snapshot.game.status = "expired";
    snapshot.game.phase = "finished";
    bump(snapshot);
    return true;
  }
  if (snapshot.game.phase === "clue") {
    const ready = roundPrompts(snapshot).every((prompt) => promptReady(prompt, snapshot.game.round));
    const timedOut = snapshot.game.phaseEndsAt != null && now.getTime() >= new Date(snapshot.game.phaseEndsAt).getTime();
    if (ready || timedOut) {
      startGuessPhase(snapshot, now);
      bump(snapshot);
      return true;
    }
  }
  if (snapshot.game.phase === "guess") {
    ensureGuessRows(snapshot);
    const guesses = snapshot.guesses.filter((guess) =>
      roundPrompts(snapshot).some((prompt) => prompt.id === guess.promptId),
    );
    const ready = guesses.length > 0 && guesses.every((guess) => guess.locked);
    const timedOut = snapshot.game.phaseEndsAt != null && now.getTime() >= new Date(snapshot.game.phaseEndsAt).getTime();
    if (ready || timedOut) {
      scoreRound(snapshot);
      snapshot.game.phase = "reveal";
      snapshot.game.revealIndex = 0;
      snapshot.game.phaseEndsAt = null;
      bump(snapshot);
      return true;
    }
  }
  void random;
  return false;
}

function currentGuess(snapshot: GameSnapshot, playerId: string): { prompt: PromptRow; guess: GuessRow } | null {
  const prompts = seededShuffle(
    roundPrompts(snapshot).filter((prompt) => prompt.authorId !== playerId),
    `${snapshot.game.id}:${snapshot.game.round}:${playerId}:guess`,
  );
  for (const prompt of prompts) {
    const guess = snapshot.guesses.find((row) => row.promptId === prompt.id && row.guesserId === playerId);
    if (!guess || !guess.locked) {
      return {
        prompt,
        guess:
          guess ??
          ({
            id: "",
            gameId: snapshot.game.id,
            familyId: snapshot.game.familyId,
            promptId: prompt.id,
            guesserId: playerId,
            guessedCenter: 50,
            points: 0,
            locked: false,
          } satisfies GuessRow),
      };
    }
  }
  return null;
}

function presentPrompt(
  snapshot: GameSnapshot,
  prompt: PromptRow,
  revealTarget: boolean,
  hideAuthor: boolean,
) {
  const author = snapshot.players.find((player) => player.id === prompt.authorId);
  return {
    id: prompt.id,
    slot: prompt.slot,
    leftLabel: prompt.leftLabel,
    rightLabel: prompt.rightLabel,
    clue: prompt.clue,
    targetCenter: revealTarget ? prompt.targetCenter : null,
    authorId: hideAuthor ? "" : prompt.authorId,
    authorName: hideAuthor ? "" : (author?.displayName ?? "Player"),
  };
}

function revealPrompts(snapshot: GameSnapshot): PromptRow[] {
  return seededShuffle(roundPrompts(snapshot), `${snapshot.game.id}:${snapshot.game.round}:reveal`);
}

function winnersOf(snapshot: GameSnapshot): string[] {
  if (snapshot.players.length === 0) {
    return [];
  }
  const best = Math.max(...snapshot.players.map((player) => player.score));
  return snapshot.players.filter((player) => player.score === best).map((player) => player.displayName);
}

export function presentState(snapshot: GameSnapshot, code: string, player: PlayerRow | null): MindreaderState {
  const revealPhase = snapshot.game.phase === "reveal" || snapshot.game.phase === "finished";
  const cluePrompts =
    player && snapshot.game.phase === "clue"
      ? roundPrompts(snapshot)
          .filter((prompt) => prompt.authorId === player.id)
          .sort((a, b) => a.slot - b.slot)
          .map((prompt) => presentPrompt(snapshot, prompt, true, false))
      : [];
  const pending = player && snapshot.game.phase === "guess" ? currentGuess(snapshot, player.id) : null;
  const remainingGuesses =
    player && snapshot.game.phase === "guess"
      ? snapshot.guesses.filter((guess) => guess.guesserId === player.id && !guess.locked).length
      : 0;
  const reveal = revealPhase
    ? revealPrompts(snapshot).map((prompt) => ({
        prompt: presentPrompt(snapshot, prompt, true, true),
        guesses: snapshot.guesses
          .filter((guess) => guess.promptId === prompt.id)
          .map((guess) => {
            const guesser = snapshot.players.find((row) => row.id === guess.guesserId);
            return {
              promptId: guess.promptId,
              guesserId: guess.guesserId,
              guesserName: guesser?.displayName ?? "Player",
              color: playerColor(guesser?.joinOrder ?? 1),
              guessedCenter: guess.guessedCenter,
              points: guess.points,
              locked: guess.locked,
            };
          }),
      }))
    : [];
  const revealIndex = Math.min(Math.max(0, snapshot.game.revealIndex), Math.max(reveal.length - 1, 0));
  return {
    code,
    joined: Boolean(player),
    status: snapshot.game.status,
    phase: snapshot.game.phase,
    round: snapshot.game.round,
    version: snapshot.game.version,
    clueSeconds: snapshot.game.clueSeconds,
    guessSeconds: snapshot.game.guessSeconds,
    hostControlsReveal: snapshot.game.hostControlsReveal,
    revealIndex,
    phaseEndsAt: snapshot.game.phaseEndsAt,
    rematchCode: snapshot.game.rematchCode,
    playerCount: snapshot.players.length,
    you: player
      ? {
          id: player.id,
          displayName: player.displayName,
          isHost: player.isHost,
          score: player.score,
          color: playerColor(player.joinOrder),
        }
      : null,
    players: sortedPlayers(snapshot).map((row) => ({
      id: row.id,
      displayName: row.displayName,
      isHost: row.isHost,
      score: revealPhase || snapshot.game.phase === "finished" ? row.score : snapshot.game.phase === "lobby" ? 0 : row.score,
      joinOrder: row.joinOrder,
      color: playerColor(row.joinOrder),
      you: player?.id === row.id,
    })),
    cluePrompts,
    guessPrompt: pending ? presentPrompt(snapshot, pending.prompt, false, true) : null,
    guessDraft: pending ? pending.guess.guessedCenter : null,
    remainingGuesses,
    reveal,
    winners: snapshot.game.phase === "finished" ? winnersOf(snapshot) : [],
  };
}

async function uniqueCode(store: GamesRepository): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = newGameCode();
    if (!(await store.codeTaken(hashGameCode(code)))) {
      return code;
    }
  }
  throw new ConflictError("Could not allocate a game code");
}

export function createGamesService(store: GamesRepository = records, deps: GamesDeps = defaultDeps) {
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

  async function loadPlayable(code: string): Promise<{ code: string; hash: string; snapshot: GameSnapshot }> {
    const normalized = normalizeGameCode(code);
    if (!isGameCode(normalized)) {
      throw new NotFoundError("Game not found");
    }
    const hash = hashGameCode(normalized);
    const snapshot = await store.findByCodeHash(hash);
    if (!snapshot || snapshot.game.gameType !== "mindreader" || expired(snapshot, deps.now())) {
      throw new NotFoundError("Game not found");
    }
    return { code: normalized, hash, snapshot };
  }

  async function persist(hash: string, snapshot: GameSnapshot, expectedVersion: number) {
    await store.save(hash, snapshot, expectedVersion);
  }

  async function withRetry<T>(run: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof ConflictError) || error.message !== MINDREADER_STALE_SAVE) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new ConflictError(MINDREADER_STALE_SAVE);
  }

  async function recordScores(hash: string, snapshot: GameSnapshot) {
    if (snapshot.game.scoresRecorded || snapshot.game.phase !== "finished") {
      return;
    }
    const ranked = [...snapshot.players].sort((a, b) => b.score - a.score || a.joinOrder - b.joinOrder);
    const best = ranked[0]?.score ?? 0;
    const rows: MemberScoreRow[] = [];
    ranked.forEach((player, index) => {
      if (!player.personId) {
        return;
      }
      rows.push({
        id: createId("mscore"),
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
    await persist(hash, snapshot, snapshot.game.version);
  }

  async function sync(code: string, token: string | null) {
    return withRetry(async () => {
      const loaded = await loadPlayable(code);
      const expectedVersion = loaded.snapshot.game.version;
      if (tick(loaded.snapshot, deps.now(), deps.random)) {
        await persist(loaded.hash, loaded.snapshot, expectedVersion);
      }
      if (loaded.snapshot.game.phase === "finished") {
        await recordScores(loaded.hash, loaded.snapshot);
      }
      return {
        ...loaded,
        expectedVersion: loaded.snapshot.game.version,
        player: playerByToken(loaded.snapshot, token),
      };
    });
  }

  return {
    async createMindreader(actor: Actor) {
      const startedAt = Date.now();
      try {
        const member = await requireMember(actor);
        const code = await uniqueCode(store);
        const token = newPlayerToken();
        const snapshot = await store.create(member.userId, {
          familyId: member.familyId,
          hostPersonId: member.personId,
          codeHash: hashGameCode(code),
          joinCode: code,
          hostName: member.displayName,
          hostTokenHash: hashGameSecret(token),
          expiresAt: new Date(deps.now().getTime() + LOBBY_HOURS * 3600_000),
        });
        record("games.mindreader.create", "success", startedAt);
        return {
          code,
          path: mindreaderPath(code),
          url: `${appOrigin().replace(/\/$/, "")}${mindreaderPath(code)}`,
          token,
          state: presentState(snapshot, code, snapshot.players[0] ?? null),
        };
      } catch (error) {
        record("games.mindreader.create", "error", startedAt);
        throw error;
      }
    },

    async listOpen(actor: Actor) {
      const startedAt = Date.now();
      try {
        const member = await requireMember(actor);
        const familyIds = await deps.listFamilyIds(member.userId);
        const games = await store.listOpen(member.userId, familyIds, deps.now());
        record("games.open.list", "success", startedAt);
        return { games };
      } catch (error) {
        record("games.open.list", "error", startedAt);
        throw error;
      }
    },

    async stopOpen(actor: Actor, gameId: string) {
      const startedAt = Date.now();
      try {
        const member = await requireMember(actor);
        const familyIds = await deps.listFamilyIds(member.userId);
        const stopped = await store.stopOpen(member.userId, familyIds, gameId, deps.now());
        if (!stopped) {
          throw new NotFoundError("Game not found");
        }
        record("games.open.stop", "success", startedAt);
        return { stopped: true };
      } catch (error) {
        record("games.open.stop", "error", startedAt);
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
      return withRetry(async () => {
        const normalized = normalizeGameCode(code);
        const hash = hashGameCode(isGameCode(normalized) ? normalized : "AAAA");
        const ipHash = hashIp(input.ip ?? "unknown");
        const attempt = await store.readAttempt(hash, ipHash);
        const now = deps.now();
        if (attempt?.lockedUntil && new Date(String(attempt.lockedUntil)).getTime() > now.getTime()) {
          throw new ForbiddenError("Too many join attempts. Try again later.");
        }

        let snapshot: GameSnapshot | null = null;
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

        let personId: string | null = null;
        let displayName = cleanDisplayName(input.displayName ?? "");
        if (input.actor?.userId) {
          personId = await deps.findPersonId(input.actor.userId);
          const seated = personId ? snapshot.players.find((player) => player.personId === personId) : null;
          if (seated) {
            const token = newPlayerToken();
            const expectedVersion = snapshot.game.version;
            seated.tokenHash = hashGameSecret(token);
            bump(snapshot);
            await persist(hashGameCode(normalized), snapshot, expectedVersion);
            return { token, state: presentState(snapshot, normalized, seated) };
          }
          displayName = cleanDisplayName(await deps.findPersonName(input.actor.userId)) || displayName;
        }

        if (snapshot.game.status !== "lobby" || snapshot.game.phase !== "lobby") {
          throw new ConflictError("This game has already started");
        }
        if (snapshot.players.length >= MINDREADER_MAX_PLAYERS) {
          throw new ConflictError("This game is full");
        }
        if (!displayName) {
          throw new ValidationError("Enter a display name");
        }
        if (snapshot.players.some((player) => player.displayName.toLowerCase() === displayName.toLowerCase())) {
          throw new ConflictError("That name is already in this game");
        }
        const token = newPlayerToken();
        const player: PlayerRow = {
          id: createId("gplayer"),
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          personId,
          displayName,
          tokenHash: hashGameSecret(token),
          isHost: false,
          score: 0,
          joinOrder: snapshot.players.length + 1,
        };
        snapshot.players.push(player);
        const expectedVersion = snapshot.game.version;
        bump(snapshot);
        await persist(hashGameCode(normalized), snapshot, expectedVersion);
        return { token, state: presentState(snapshot, normalized, player) };
      });
    },

    async updateSettings(
      code: string,
      token: string | null,
      input: { clueSeconds?: number; guessSeconds?: number; hostControlsReveal?: boolean },
    ) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        if (!player?.isHost) {
          throw new ForbiddenError("Only the host can change settings");
        }
        if (snapshot.game.phase !== "lobby") {
          throw new ConflictError("Settings can only change before the game starts");
        }
        if (input.clueSeconds != null) {
          if (input.clueSeconds < MINDREADER_CLUE_SECONDS_MIN || input.clueSeconds > MINDREADER_CLUE_SECONDS_MAX) {
            throw new ValidationError("Clue time is out of range");
          }
          snapshot.game.clueSeconds = Math.round(input.clueSeconds);
        }
        if (input.guessSeconds != null) {
          if (input.guessSeconds < MINDREADER_GUESS_SECONDS_MIN || input.guessSeconds > MINDREADER_GUESS_SECONDS_MAX) {
            throw new ValidationError("Guess time is out of range");
          }
          snapshot.game.guessSeconds = Math.round(input.guessSeconds);
        }
        if (input.hostControlsReveal != null) {
          snapshot.game.hostControlsReveal = input.hostControlsReveal;
        }
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async start(code: string, token: string | null) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        if (!player?.isHost) {
          throw new ForbiddenError("Only the host can start the game");
        }
        if (snapshot.game.phase !== "lobby") {
          throw new ConflictError("This game has already started");
        }
        if (snapshot.players.length < MINDREADER_MIN_PLAYERS) {
          throw new ValidationError("Need at least 2 players");
        }
        startClueRound(snapshot, 1, deps.now(), deps.random);
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async submitClue(
      code: string,
      token: string | null,
      input: { promptId: string; clue: string; leftLabel?: string; rightLabel?: string; targetCenter?: number },
    ) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        if (!player) {
          throw new ForbiddenError("Join the game first");
        }
        if (snapshot.game.phase !== "clue") {
          throw new ConflictError("Clues are closed");
        }
      const prompt = snapshot.prompts.find((row) => row.id === input.promptId && row.authorId === player.id);
      if (!prompt || prompt.round !== snapshot.game.round) {
        throw new NotFoundError("Prompt not found");
      }
      const clue = cleanClue(input.clue);
      if (!clue) {
        throw new ValidationError("Enter a clue");
      }
      if (snapshot.game.round >= 2) {
        const left = cleanLabel(input.leftLabel ?? prompt.leftLabel);
        const right = cleanLabel(input.rightLabel ?? prompt.rightLabel);
        if (!left || !right) {
          throw new ValidationError("Choose two opposing views");
        }
        prompt.leftLabel = left;
        prompt.rightLabel = right;
      }
      if (snapshot.game.round === 3) {
        if (input.targetCenter == null) {
          throw new ValidationError("Choose a position");
        }
        prompt.targetCenter = clampCenter(input.targetCenter);
      }
      prompt.clue = clue;
      bump(snapshot);
      tick(snapshot, deps.now(), deps.random);
      await persist(hash, snapshot, expectedVersion);
      return presentState(snapshot, normalized, player);
      });
    },

    async submitGuess(code: string, token: string | null, input: { promptId: string; center: number; lock?: boolean }) {
      return withRetry(async () => {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "guess") {
        throw new ConflictError("Guesses are closed");
      }
      ensureGuessRows(snapshot);
      const pending = currentGuess(snapshot, player.id);
      if (!pending || pending.prompt.id !== input.promptId) {
        throw new ValidationError("Guess the current clue first");
      }
      let guess = snapshot.guesses.find((row) => row.promptId === input.promptId && row.guesserId === player.id);
      if (!guess) {
        guess = {
          id: createId("mguess"),
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          promptId: input.promptId,
          guesserId: player.id,
          guessedCenter: 50,
          points: 0,
          locked: false,
        };
        snapshot.guesses.push(guess);
      }
      if (guess.locked) {
        throw new ConflictError("That guess is already locked");
      }
      guess.guessedCenter = clampCenter(input.center);
      if (input.lock) {
        guess.locked = true;
      }
      bump(snapshot);
      tick(snapshot, deps.now(), deps.random);
      await persist(hash, snapshot, expectedVersion);
      return presentState(snapshot, normalized, player);
      });
    },

    async setRevealIndex(code: string, token: string | null, index: number) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        if (!player?.isHost) {
          throw new ForbiddenError("Only the host can change the result");
        }
        if (!snapshot.game.hostControlsReveal) {
          throw new ConflictError("The host is not controlling results");
        }
        if (snapshot.game.phase !== "reveal" && snapshot.game.phase !== "finished") {
          throw new ConflictError("Results are not ready");
        }
        const count = revealPrompts(snapshot).length;
        if (!Number.isInteger(index) || index < 0 || index >= count) {
          throw new ValidationError("That result is out of range");
        }
        snapshot.game.revealIndex = index;
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async advance(code: string, token: string | null) {
      return withRetry(async () => {
        const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
        if (!player?.isHost) {
          throw new ForbiddenError("Only the host can continue");
        }
        if (snapshot.game.phase !== "reveal") {
          throw new ConflictError("The round is not ready to continue");
        }
        if (snapshot.game.round >= MINDREADER_ROUNDS) {
          finishGame(snapshot);
          bump(snapshot);
          await persist(hash, snapshot, expectedVersion);
          await recordScores(hash, snapshot);
          return presentState(snapshot, normalized, player);
        }
        startClueRound(snapshot, snapshot.game.round + 1, deps.now(), deps.random);
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return presentState(snapshot, normalized, player);
      });
    },

    async stop(code: string, token: string | null) {
      return withRetry(async () => {
        const { snapshot, player, hash, expectedVersion } = await sync(code, token);
        if (!player?.isHost) {
          throw new ForbiddenError("Only the host can stop the game");
        }
        if (snapshot.game.status === "finished") {
          throw new ConflictError("This game is already finished");
        }
        snapshot.game.status = "expired";
        snapshot.game.phase = "finished";
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        return { stopped: true as const };
      });
    },

    async rematch(code: string, token: string | null, actor: Actor | null) {
      return withRetry(async () => {
        const { snapshot, player, expectedVersion } = await sync(code, token);
        if (!player?.isHost) {
          throw new ForbiddenError("Only the host can start another game");
        }
        if (!actor) {
          throw new ForbiddenError("Sign in to host another game");
        }
        const created = await this.createMindreader(actor);
        snapshot.game.rematchCode = created.code;
        bump(snapshot);
        await persist(hashGameCode(normalizeGameCode(code)), snapshot, expectedVersion);
        return created;
      });
    },
  };
}

export type GamesService = ReturnType<typeof createGamesService>;

export { MINDREADER_DEFAULT_CLUE_SECONDS, MINDREADER_DEFAULT_GUESS_SECONDS };
