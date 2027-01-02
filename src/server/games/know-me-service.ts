import { metric } from "@vercel/functions";
import {
  KNOW_ME_ANSWER_SECONDS_MAX,
  KNOW_ME_ANSWER_SECONDS_MIN,
  KNOW_ME_DEFAULT_ANSWER_SECONDS,
  KNOW_ME_DEFAULT_GUESS_SECONDS,
  KNOW_ME_GUESS_SECONDS_MAX,
  KNOW_ME_GUESS_SECONDS_MIN,
  KNOW_ME_MAX_PLAYERS,
  KNOW_ME_MIN_PLAYERS,
  KNOW_ME_PROMPTS_PER_PLAYER,
  KNOW_ME_ROUNDS,
  answersMatch,
  buildChoices,
  clampScale,
  cleanAnswer,
  drawMostLikely,
  drawObscurePrompts,
  drawScale,
  drawWhoWrote,
  fallbackDecoys,
  guessSecondsTotal,
  isDecoySource,
  isGameCode,
  isRound2Format,
  knowMePath,
  normalizeGameCode,
  playerDecoysReady,
  round2PromptPlan,
  scoreHighestPick,
  scoreMajorityPick,
  scoreRound1Guess,
  scoreWhoWrote,
  uniqueDecoys,
} from "@/lib/know-me";
import { cleanDisplayName } from "@/lib/mindreader";
import type { Actor } from "@/server/auth/actor";
import { createId } from "@/server/db/scoped";
import { listFamiliesForUser } from "@/server/db/family-records";
import { codeHashTaken, readJoinAttempt, writeJoinAttempt } from "@/server/db/game-records";
import {
  countRecentKnowMeDecoys,
  createKnowMeRecord,
  findKnowMeByCodeHash,
  insertKnowMeScores,
  listKnowMeScores,
  saveKnowMeSnapshot,
} from "@/server/db/know-me-records";
import { loadViewerPersonId } from "@/server/privacy/graph";
import { findPersonRowInScope } from "@/server/db/current-person";
import { withScope } from "@/server/db/scoped";
import { asString } from "@/server/db/map";
import { hashGameCode, hashGameSecret, hashIp, newGameCode, newPlayerToken } from "@/server/games/crypto";
import { looksLikeSelfHarm } from "@/server/ai/safety";
import { catalogKnowMeAi, knowMeDailyLimit, type KnowMeAi } from "@/server/games/know-me-ai";
import type {
  KnowMeAnswerRow,
  KnowMeGuessRow,
  KnowMePromptRow,
  KnowMeRevealItem,
  KnowMeSnapshot,
  KnowMeState,
} from "@/server/games/know-me-types";
import type { MemberScoreRow, PlayerRow } from "@/server/games/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import { appOrigin } from "@/server/auth/origin";

const STALE_SAVE = "The game changed. Try again.";
const LOBBY_HOURS = 24;
const PLAY_HOURS = 24;
const JOIN_WINDOW_MS = 15 * 60 * 1000;
const JOIN_MAX_FAILURES = 12;

export type KnowMeRepository = {
  findByCodeHash(hash: string): Promise<KnowMeSnapshot | null>;
  codeTaken(hash: string): Promise<boolean>;
  create(userId: string, input: Parameters<typeof createKnowMeRecord>[1]): Promise<KnowMeSnapshot>;
  save(hash: string, snapshot: KnowMeSnapshot, expectedVersion: number): Promise<void>;
  insertScores(hash: string, rows: MemberScoreRow[]): Promise<void>;
  listScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]>;
  readAttempt(hash: string, ipHash: string): Promise<Record<string, unknown> | null>;
  writeAttempt(
    hash: string,
    input: { id: string; ipHash: string; failedCount: number; windowStartedAt: Date; lockedUntil: Date | null },
  ): Promise<void>;
  countRecentDecoys(hash: string, since: Date): Promise<number>;
};

export type KnowMeDeps = {
  findPersonId: (userId: string) => Promise<string | null>;
  findPersonName: (userId: string) => Promise<string>;
  listFamilyIds: (userId: string) => Promise<string[]>;
  defaultFamilyId: (userId: string) => Promise<string | null>;
  now: () => Date;
  random: () => number;
  ai: KnowMeAi;
};

const records: KnowMeRepository = {
  findByCodeHash: findKnowMeByCodeHash,
  codeTaken: codeHashTaken,
  create: createKnowMeRecord,
  save: saveKnowMeSnapshot,
  insertScores: insertKnowMeScores,
  listScores: listKnowMeScores,
  readAttempt: readJoinAttempt,
  writeAttempt: writeJoinAttempt,
  countRecentDecoys: countRecentKnowMeDecoys,
};

async function defaultPersonName(userId: string): Promise<string> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? asString(person.displayName) || asString(person.givenName) || "Player" : "Player";
  });
}

const defaultDeps: KnowMeDeps = {
  findPersonId: loadViewerPersonId,
  findPersonName: defaultPersonName,
  listFamilyIds: async (userId) => (await listFamiliesForUser(userId)).map((family) => family.id),
  defaultFamilyId: async (userId) => {
    const families = await listFamiliesForUser(userId);
    return families.find((family) => family.default)?.id ?? families[0]?.id ?? null;
  },
  now: () => new Date(),
  random: () => Math.random(),
  ai: catalogKnowMeAi,
};

function record(name: string, outcome: "success" | "error", startedAt: number) {
  metric(name, 1, { outcome });
  metric(`${name}.duration_ms`, Date.now() - startedAt);
}

function bump(snapshot: KnowMeSnapshot) {
  snapshot.game.version += 1;
}

function addMs(date: Date, ms: number): string {
  return new Date(date.getTime() + ms).toISOString();
}

function expired(snapshot: KnowMeSnapshot, now: Date): boolean {
  return snapshot.game.status === "expired" || new Date(snapshot.game.expiresAt).getTime() <= now.getTime();
}

function playerByToken(snapshot: KnowMeSnapshot, token: string | null): PlayerRow | null {
  if (!token) {
    return null;
  }
  const hash = hashGameSecret(token);
  return snapshot.players.find((player) => player.tokenHash === hash) ?? null;
}

function sortedPlayers(snapshot: KnowMeSnapshot): PlayerRow[] {
  return [...snapshot.players].sort((a, b) => a.joinOrder - b.joinOrder);
}

function roundPrompts(snapshot: KnowMeSnapshot, round = snapshot.game.round): KnowMePromptRow[] {
  return snapshot.prompts.filter((prompt) => prompt.round === round);
}

function answerFor(snapshot: KnowMeSnapshot, promptId: string, playerId: string): KnowMeAnswerRow | undefined {
  return snapshot.answers.find((answer) => answer.promptId === promptId && answer.playerId === playerId);
}

function ensureAnswer(snapshot: KnowMeSnapshot, prompt: KnowMePromptRow, playerId: string): KnowMeAnswerRow {
  const existing = answerFor(snapshot, prompt.id, playerId);
  if (existing) {
    return existing;
  }
  const created: KnowMeAnswerRow = {
    id: createId("kanswer"),
    gameId: snapshot.game.id,
    familyId: snapshot.game.familyId,
    promptId: prompt.id,
    playerId,
    text: "",
    scaleValue: null,
    pickedPlayerId: null,
    decoys: [],
    choices: [],
    locked: false,
  };
  snapshot.answers.push(created);
  return created;
}

function playerName(snapshot: KnowMeSnapshot, playerId: string | null | undefined): string {
  return snapshot.players.find((player) => player.id === playerId)?.displayName ?? "Player";
}

function winnersOf(snapshot: KnowMeSnapshot): string[] {
  if (snapshot.players.length === 0) {
    return [];
  }
  const best = Math.max(...snapshot.players.map((player) => player.score));
  return snapshot.players.filter((player) => player.score === best).map((player) => player.displayName);
}

function playerPromptRows(snapshot: KnowMeSnapshot, playerId: string): KnowMePromptRow[] {
  return roundPrompts(snapshot)
    .filter((prompt) => snapshot.game.round !== 1 || prompt.authorId === playerId)
    .sort((a, b) => a.slot - b.slot);
}

function cleanPlayerDecoys(answer: string, decoys: readonly string[] | undefined): [string, string, string] {
  const cleaned = (decoys ?? []).map((item) => cleanAnswer(item));
  if (!playerDecoysReady(answer, cleaned)) {
    throw new ValidationError("Enter the true answer and three different wrong answers");
  }
  return [cleaned[0] as string, cleaned[1] as string, cleaned[2] as string];
}

function answerReady(snapshot: KnowMeSnapshot): boolean {
  const prompts = roundPrompts(snapshot);
  if (snapshot.game.round === 1) {
    return prompts.every((prompt) => {
      const answer = answerFor(snapshot, prompt.id, prompt.authorId ?? "");
      if (!answer?.text) {
        return false;
      }
      if (snapshot.game.decoySource === "player") {
        return playerDecoysReady(answer.text, answer.decoys);
      }
      return true;
    });
  }
  if (snapshot.game.round === 2) {
    return prompts.every((prompt) =>
      snapshot.players.every((player) => {
        const answer = answerFor(snapshot, prompt.id, player.id);
        if (prompt.kind === "most-likely") {
          return Boolean(answer?.pickedPlayerId);
        }
        return answer?.scaleValue != null;
      }),
    );
  }
  return snapshot.players.every((player) => {
    const prompt = prompts[0];
    return Boolean(prompt && answerFor(snapshot, prompt.id, player.id)?.text);
  });
}

function neededGuesses(snapshot: KnowMeSnapshot, playerId: string): Array<{ prompt: KnowMePromptRow; targetPlayerId: string }> {
  const prompts = roundPrompts(snapshot);
  if (snapshot.game.round === 1) {
    return prompts
      .filter((prompt) => prompt.authorId && prompt.authorId !== playerId)
      .filter((prompt) => Boolean(answerFor(snapshot, prompt.id, prompt.authorId ?? "")?.text))
      .sort((a, b) => {
        const authorA = snapshot.players.find((player) => player.id === a.authorId)?.joinOrder ?? 0;
        const authorB = snapshot.players.find((player) => player.id === b.authorId)?.joinOrder ?? 0;
        return authorA - authorB || a.slot - b.slot;
      })
      .map((prompt) => ({ prompt, targetPlayerId: prompt.authorId ?? "" }));
  }
  if (snapshot.game.round === 2) {
    return prompts.filter((prompt) => prompt.kind === "scale").map((prompt) => ({ prompt, targetPlayerId: "" }));
  }
  const prompt = prompts[0];
  if (!prompt) {
    return [];
  }
  return snapshot.answers
    .filter((answer) => answer.promptId === prompt.id && answer.playerId !== playerId && answer.text)
    .sort((a, b) => a.text.localeCompare(b.text) || a.playerId.localeCompare(b.playerId))
    .map((answer) => ({ prompt, targetPlayerId: answer.playerId }));
}

function ensureGuessRows(snapshot: KnowMeSnapshot) {
  for (const player of snapshot.players) {
    for (const needed of neededGuesses(snapshot, player.id)) {
      const exists = snapshot.guesses.some(
        (guess) =>
          guess.promptId === needed.prompt.id &&
          guess.guesserId === player.id &&
          guess.targetPlayerId === needed.targetPlayerId,
      );
      if (!exists) {
        snapshot.guesses.push({
          id: createId("kguess"),
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          promptId: needed.prompt.id,
          guesserId: player.id,
          targetPlayerId: needed.targetPlayerId,
          choiceText: "",
          pickedPlayerId: "",
          points: 0,
          locked: false,
        });
      }
    }
  }
}

function maxGuessCount(snapshot: KnowMeSnapshot): number {
  return Math.max(0, ...snapshot.players.map((player) => neededGuesses(snapshot, player.id).length));
}

function startAnswerRound(snapshot: KnowMeSnapshot, round: number, now: Date, random: () => number) {
  snapshot.game.round = round;
  snapshot.game.phase = "answer";
  snapshot.game.status = "playing";
  snapshot.game.phaseEndsAt = addMs(now, snapshot.game.clueSeconds * 1000);
  snapshot.game.expiresAt = addMs(now, PLAY_HOURS * 3600_000);
  if (round === 1) {
    const drawn = drawObscurePrompts(snapshot.players.length, random);
    let index = 0;
    for (const player of sortedPlayers(snapshot)) {
      for (let slot = 1; slot <= KNOW_ME_PROMPTS_PER_PLAYER; slot += 1) {
        const prompt = drawn[index] ?? drawn[0];
        index += 1;
        snapshot.prompts.push({
          id: createId("kprompt"),
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          authorId: player.id,
          round,
          slot,
          kind: "obscure",
          promptKey: prompt?.key ?? "visit-not-live",
          text: prompt?.text ?? "The place I would most love to visit but not live.",
          scaleLow: "",
          scaleHigh: "",
        });
      }
    }
    return;
  }
  if (round === 2) {
    const plan = round2PromptPlan(snapshot.game.round2Format);
    const most = drawMostLikely(plan.filter((kind) => kind === "most-likely").length, random);
    const scale = drawScale(plan.filter((kind) => kind === "scale").length, random);
    let mostIndex = 0;
    let scaleIndex = 0;
    plan.forEach((kind, slotIndex) => {
      if (kind === "most-likely") {
        const prompt = most[mostIndex] ?? most[0];
        mostIndex += 1;
        snapshot.prompts.push({
          id: createId("kprompt"),
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          authorId: null,
          round,
          slot: slotIndex + 1,
          kind,
          promptKey: prompt?.key ?? "skydiving",
          text: prompt?.text ?? "Most likely to go skydiving.",
          scaleLow: "",
          scaleHigh: "",
        });
        return;
      }
      const prompt = scale[scaleIndex] ?? scale[0];
      scaleIndex += 1;
      snapshot.prompts.push({
        id: createId("kprompt"),
        gameId: snapshot.game.id,
        familyId: snapshot.game.familyId,
        authorId: null,
        round,
        slot: slotIndex + 1,
        kind,
        promptKey: prompt?.key ?? "insect-dollar",
        text: prompt?.text ?? "Willingness to eat an insect for a dollar.",
        scaleLow: prompt?.low ?? "Never",
        scaleHigh: prompt?.high ?? "Hand me a fork",
      });
    });
    return;
  }
  const prompt = drawWhoWrote(random);
  snapshot.prompts.push({
    id: createId("kprompt"),
    gameId: snapshot.game.id,
    familyId: snapshot.game.familyId,
    authorId: null,
    round,
    slot: 1,
    kind: "who-wrote",
    promptKey: prompt?.key ?? "perfect-saturday",
    text: prompt?.text ?? "Describe your perfect Saturday in one sentence.",
    scaleLow: "",
    scaleHigh: "",
  });
}

function startGuessPhase(snapshot: KnowMeSnapshot, now: Date) {
  ensureGuessRows(snapshot);
  const guessCount = maxGuessCount(snapshot);
  if (guessCount === 0) {
    scoreRound(snapshot);
    snapshot.game.phase = "reveal";
    snapshot.game.phaseEndsAt = null;
    return;
  }
  snapshot.game.phase = "guess";
  snapshot.game.phaseEndsAt = addMs(now, guessSecondsTotal(guessCount, snapshot.game.guessSeconds) * 1000);
}

function scoreRound(snapshot: KnowMeSnapshot) {
  const prompts = new Map(roundPrompts(snapshot).map((prompt) => [prompt.id, prompt]));
  for (const guess of snapshot.guesses) {
    const prompt = prompts.get(guess.promptId);
    if (!prompt) {
      continue;
    }
    if (!guess.locked) {
      guess.locked = true;
    }
    let points = 0;
    if (prompt.kind === "obscure") {
      const answer = answerFor(snapshot, prompt.id, guess.targetPlayerId);
      points = answer?.text ? scoreRound1Guess(answer.text, guess.choiceText) : 0;
    } else if (prompt.kind === "scale") {
      const ratings = snapshot.players.map((player) => ({
        playerId: player.id,
        value: answerFor(snapshot, prompt.id, player.id)?.scaleValue ?? null,
      }));
      points = guess.pickedPlayerId ? scoreHighestPick(guess.pickedPlayerId, ratings) : 0;
    } else if (prompt.kind === "who-wrote") {
      points = scoreWhoWrote(guess.targetPlayerId, guess.pickedPlayerId);
    }
    guess.points = points;
    const guesser = snapshot.players.find((player) => player.id === guess.guesserId);
    if (guesser) {
      guesser.score += points;
    }
  }
  if (snapshot.game.round === 2) {
    for (const prompt of roundPrompts(snapshot).filter((row) => row.kind === "most-likely")) {
      const votes = snapshot.players.map((player) => answerFor(snapshot, prompt.id, player.id)?.pickedPlayerId ?? "");
      for (const player of snapshot.players) {
        const picked = answerFor(snapshot, prompt.id, player.id)?.pickedPlayerId ?? "";
        player.score += scoreMajorityPick(picked, votes);
      }
    }
  }
}

function finishGame(snapshot: KnowMeSnapshot) {
  snapshot.game.phase = "finished";
  snapshot.game.status = "finished";
  snapshot.game.phaseEndsAt = null;
}

function tick(snapshot: KnowMeSnapshot, now: Date): boolean {
  if (expired(snapshot, now) && snapshot.game.status === "lobby") {
    snapshot.game.status = "expired";
    snapshot.game.phase = "finished";
    bump(snapshot);
    return true;
  }
  if (snapshot.game.phase === "answer") {
    const ready = answerReady(snapshot);
    const timedOut = snapshot.game.phaseEndsAt != null && now.getTime() >= new Date(snapshot.game.phaseEndsAt).getTime();
    if (ready || timedOut) {
      for (const answer of snapshot.answers) {
        if (roundPrompts(snapshot).some((prompt) => prompt.id === answer.promptId)) {
          answer.locked = true;
        }
      }
      if (snapshot.game.round === 1) {
        snapshot.game.phase = "prepare";
        snapshot.game.phaseEndsAt = null;
      } else if (snapshot.game.round === 2 && snapshot.game.round2Format === "b") {
        scoreRound(snapshot);
        snapshot.game.phase = "reveal";
        snapshot.game.phaseEndsAt = null;
      } else {
        startGuessPhase(snapshot, now);
      }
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
      snapshot.game.phaseEndsAt = null;
      bump(snapshot);
      return true;
    }
  }
  return false;
}

async function prepareDecoys(snapshot: KnowMeSnapshot, hash: string, deps: KnowMeDeps, store: KnowMeRepository) {
  if (snapshot.game.phase !== "prepare") {
    return false;
  }
  const startedAt = Date.now();
  const since = new Date(deps.now().getTime() - 24 * 3600_000);
  const used = await store.countRecentDecoys(hash, since);
  const playerWroteDecoys = snapshot.game.decoySource === "player";
  const allowAi = !playerWroteDecoys && deps.ai.available() && used < knowMeDailyLimit();
  try {
    for (const prompt of roundPrompts(snapshot, 1)) {
      const answer = answerFor(snapshot, prompt.id, prompt.authorId ?? "");
      if (!answer?.text) {
        continue;
      }
      const fallbacks = fallbackDecoys(prompt.promptKey, answer.text);
      if (playerWroteDecoys && playerDecoysReady(answer.text, answer.decoys)) {
        answer.choices = buildChoices(answer.text, answer.decoys as [string, string, string], deps.random);
        continue;
      }
      const generated = allowAi
        ? await deps.ai.generateDecoys({ prompt: prompt.text, answer: answer.text, promptKey: prompt.promptKey })
        : fallbacks;
      const decoys = uniqueDecoys(answer.text, generated, fallbacks);
      answer.decoys = [...decoys];
      answer.choices = buildChoices(answer.text, answer.decoys as [string, string, string], deps.random);
    }
    startGuessPhase(snapshot, deps.now());
    bump(snapshot);
    record("games.knowme.decoys", "success", startedAt);
    return true;
  } catch (error) {
    record("games.knowme.decoys", "error", startedAt);
    throw error;
  }
}

function currentGuess(snapshot: KnowMeSnapshot, playerId: string): KnowMeGuessRow | null {
  for (const needed of neededGuesses(snapshot, playerId)) {
    const guess = snapshot.guesses.find(
      (row) =>
        row.promptId === needed.prompt.id && row.guesserId === playerId && row.targetPlayerId === needed.targetPlayerId,
    );
    if (!guess || !guess.locked) {
      return (
        guess ?? {
          id: "",
          gameId: snapshot.game.id,
          familyId: snapshot.game.familyId,
          promptId: needed.prompt.id,
          guesserId: playerId,
          targetPlayerId: needed.targetPlayerId,
          choiceText: "",
          pickedPlayerId: "",
          points: 0,
          locked: false,
        }
      );
    }
  }
  return null;
}

export function presentKnowMeState(snapshot: KnowMeSnapshot, code: string, player: PlayerRow | null): KnowMeState {
  const revealPhase = snapshot.game.phase === "reveal" || snapshot.game.phase === "finished";
  const answerPrompts =
    player && snapshot.game.phase === "answer"
      ? roundPrompts(snapshot)
          .filter((prompt) => snapshot.game.round !== 1 || prompt.authorId === player.id)
          .sort((a, b) => a.slot - b.slot)
          .map((prompt) => {
            const answer = answerFor(snapshot, prompt.id, player.id);
            return {
              id: prompt.id,
              slot: prompt.slot,
              kind: prompt.kind,
              text: prompt.text,
              scaleLow: prompt.scaleLow,
              scaleHigh: prompt.scaleHigh,
              answerText: answer?.text ?? "",
              scaleValue: answer?.scaleValue ?? null,
              pickedPlayerId: answer?.pickedPlayerId ?? null,
              decoys: answer?.decoys ?? [],
            };
          })
      : [];
  const pending = player && snapshot.game.phase === "guess" ? currentGuess(snapshot, player.id) : null;
  const pendingPrompt = pending ? snapshot.prompts.find((prompt) => prompt.id === pending.promptId) ?? null : null;
  const remainingGuesses =
    player && snapshot.game.phase === "guess"
      ? snapshot.guesses.filter((guess) => guess.guesserId === player.id && !guess.locked).length
      : 0;
  return {
    code,
    joined: Boolean(player),
    status: snapshot.game.status,
    phase: snapshot.game.phase,
    round: snapshot.game.round,
    version: snapshot.game.version,
    answerSeconds: snapshot.game.clueSeconds,
    guessSeconds: snapshot.game.guessSeconds,
    round2Format: snapshot.game.round2Format,
    decoySource: snapshot.game.decoySource,
    phaseEndsAt: snapshot.game.phaseEndsAt,
    rematchCode: snapshot.game.rematchCode,
    playerCount: snapshot.players.length,
    you: player ? { id: player.id, displayName: player.displayName, isHost: player.isHost, score: player.score } : null,
    players: sortedPlayers(snapshot).map((row) => ({
      id: row.id,
      displayName: row.displayName,
      isHost: row.isHost,
      score: row.score,
      joinOrder: row.joinOrder,
      you: player?.id === row.id,
    })),
    answerPrompts,
    guessPrompt:
      pending && pendingPrompt
        ? {
            id: pendingPrompt.id,
            kind: pendingPrompt.kind,
            text: pendingPrompt.text,
            authorId: pending.targetPlayerId || pendingPrompt.authorId || "",
            authorName:
              pendingPrompt.kind === "obscure" ? playerName(snapshot, pending.targetPlayerId) : "",
            choices:
              pendingPrompt.kind === "obscure"
                ? answerFor(snapshot, pendingPrompt.id, pending.targetPlayerId)?.choices ?? []
                : [],
            answers:
              pendingPrompt.kind === "who-wrote"
                ? snapshot.answers
                    .filter((answer) => answer.promptId === pendingPrompt.id && answer.text)
                    .map((answer) => ({ targetPlayerId: answer.playerId, text: answer.text }))
                : [],
            draftChoice: pending.choiceText,
            draftPlayerId: pending.pickedPlayerId,
          }
        : null,
    remainingGuesses,
    preparing: snapshot.game.phase === "prepare",
    reveal: revealPhase
      ? roundPrompts(snapshot)
          .sort((a, b) => a.slot - b.slot || (a.authorId ?? "").localeCompare(b.authorId ?? ""))
          .flatMap((prompt): KnowMeRevealItem[] => {
            if (prompt.kind === "obscure") {
              const answer = answerFor(snapshot, prompt.id, prompt.authorId ?? "");
              return [
                {
                  promptId: prompt.id,
                  kind: prompt.kind,
                  text: prompt.text,
                  authorName: playerName(snapshot, prompt.authorId),
                  trueAnswer: answer?.text ?? "",
                  scaleValue: null,
                  pickedPlayerName: "",
                  choices: answer?.choices ?? [],
                  votes: [],
                  ratings: [],
                  guesses: snapshot.guesses
                    .filter((guess) => guess.promptId === prompt.id)
                    .map((guess) => ({
                      guesserName: playerName(snapshot, guess.guesserId),
                      choice: guess.choiceText,
                      points: guess.points,
                    })),
                },
              ];
            }
            if (prompt.kind === "most-likely") {
              return [
                {
                  promptId: prompt.id,
                  kind: prompt.kind,
                  text: prompt.text,
                  authorName: "",
                  trueAnswer: "",
                  scaleValue: null,
                  pickedPlayerName: "",
                  choices: [],
                  votes: snapshot.players.map((row) => ({
                    playerName: row.displayName,
                    pickedName: playerName(snapshot, answerFor(snapshot, prompt.id, row.id)?.pickedPlayerId),
                  })),
                  ratings: [],
                  guesses: [],
                },
              ];
            }
            if (prompt.kind === "scale") {
              return [
                {
                  promptId: prompt.id,
                  kind: prompt.kind,
                  text: prompt.text,
                  authorName: "",
                  trueAnswer: "",
                  scaleValue: null,
                  pickedPlayerName: "",
                  choices: [],
                  votes: [],
                  ratings: snapshot.players.map((row) => ({
                    playerName: row.displayName,
                    value: answerFor(snapshot, prompt.id, row.id)?.scaleValue ?? null,
                  })),
                  guesses: snapshot.guesses
                    .filter((guess) => guess.promptId === prompt.id)
                    .map((guess) => ({
                      guesserName: playerName(snapshot, guess.guesserId),
                      choice: playerName(snapshot, guess.pickedPlayerId),
                      points: guess.points,
                    })),
                },
              ];
            }
            return [
              {
                promptId: prompt.id,
                kind: prompt.kind,
                text: prompt.text,
                authorName: "",
                trueAnswer: "",
                scaleValue: null,
                pickedPlayerName: "",
                choices: [],
                votes: [],
                ratings: [],
                guesses: snapshot.answers
                  .filter((answer) => answer.promptId === prompt.id)
                  .map((answer) => ({
                    guesserName: playerName(snapshot, answer.playerId),
                    choice: answer.text,
                    points: snapshot.guesses.filter(
                      (guess) => guess.promptId === prompt.id && guess.targetPlayerId === answer.playerId && guess.points,
                    ).length,
                  })),
              },
            ];
          })
      : [],
    winners: snapshot.game.phase === "finished" ? winnersOf(snapshot) : [],
  };
}

async function uniqueCode(store: KnowMeRepository): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = newGameCode();
    if (!(await store.codeTaken(hashGameCode(code)))) {
      return code;
    }
  }
  throw new ConflictError("Could not allocate a game code");
}

export function createKnowMeService(store: KnowMeRepository = records, deps: KnowMeDeps = defaultDeps) {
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

  async function loadPlayable(code: string): Promise<{ code: string; hash: string; snapshot: KnowMeSnapshot }> {
    const normalized = normalizeGameCode(code);
    if (!isGameCode(normalized)) {
      throw new NotFoundError("Game not found");
    }
    const hash = hashGameCode(normalized);
    const snapshot = await store.findByCodeHash(hash);
    if (!snapshot || snapshot.game.gameType !== "know-me" || expired(snapshot, deps.now())) {
      throw new NotFoundError("Game not found");
    }
    return { code: normalized, hash, snapshot };
  }

  async function persist(hash: string, snapshot: KnowMeSnapshot, expectedVersion: number) {
    await store.save(hash, snapshot, expectedVersion);
  }

  async function withRetry<T>(run: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof ConflictError) || error.message !== STALE_SAVE) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new ConflictError(STALE_SAVE);
  }

  async function recordScores(hash: string, snapshot: KnowMeSnapshot) {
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
        id: createId("kscore"),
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
      let expectedVersion = loaded.snapshot.game.version;
      if (tick(loaded.snapshot, deps.now())) {
        await persist(loaded.hash, loaded.snapshot, expectedVersion);
        expectedVersion = loaded.snapshot.game.version;
      }
      if (loaded.snapshot.game.phase === "prepare") {
        if (await prepareDecoys(loaded.snapshot, loaded.hash, deps, store)) {
          await persist(loaded.hash, loaded.snapshot, expectedVersion);
        }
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

  const api = {
    async createKnowMe(actor: Actor) {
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
        record("games.knowme.create", "success", startedAt);
        return {
          code,
          path: knowMePath(code),
          url: `${appOrigin().replace(/\/$/, "")}${knowMePath(code)}`,
          token,
          state: presentKnowMeState(snapshot, code, snapshot.players[0] ?? null),
        };
      } catch (error) {
        record("games.knowme.create", "error", startedAt);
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
        standings: [...byPerson.values()].sort(
          (a, b) => b.wins - a.wins || b.points - a.points || a.displayName.localeCompare(b.displayName),
        ),
        totals: {
          games: mine.length,
          wins: mine.filter((row) => row.won).length,
          points: mine.reduce((sum, row) => sum + row.score, 0),
        },
      };
    },

    async publicState(code: string, token: string | null) {
      const { snapshot, player, code: normalized } = await sync(code, token);
      return presentKnowMeState(snapshot, normalized, player);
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

      let snapshot: KnowMeSnapshot | null = null;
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
        return { token: input.token as string, state: presentKnowMeState(snapshot, normalized, existing) };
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
          return { token, state: presentKnowMeState(snapshot, normalized, seated) };
        }
        displayName = cleanDisplayName(await deps.findPersonName(input.actor.userId)) || displayName;
      }

      if (snapshot.game.status !== "lobby" || snapshot.game.phase !== "lobby") {
        throw new ConflictError("This game has already started");
      }
      if (snapshot.players.length >= KNOW_ME_MAX_PLAYERS) {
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
      return { token, state: presentKnowMeState(snapshot, normalized, player) };
    },

    async updateSettings(
      code: string,
      token: string | null,
      input: { answerSeconds?: number; guessSeconds?: number; round2Format?: string; decoySource?: string },
    ) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can change settings");
      }
      if (snapshot.game.phase !== "lobby") {
        throw new ConflictError("Settings can only change before the game starts");
      }
      if (input.answerSeconds != null) {
        if (input.answerSeconds < KNOW_ME_ANSWER_SECONDS_MIN || input.answerSeconds > KNOW_ME_ANSWER_SECONDS_MAX) {
          throw new ValidationError("Answer time is out of range");
        }
        snapshot.game.clueSeconds = Math.round(input.answerSeconds);
      }
      if (input.guessSeconds != null) {
        if (input.guessSeconds < KNOW_ME_GUESS_SECONDS_MIN || input.guessSeconds > KNOW_ME_GUESS_SECONDS_MAX) {
          throw new ValidationError("Guess time is out of range");
        }
        snapshot.game.guessSeconds = Math.round(input.guessSeconds);
      }
      if (input.round2Format != null) {
        if (!isRound2Format(input.round2Format)) {
          throw new ValidationError("Choose Round 2 format A, B, or C");
        }
        snapshot.game.round2Format = input.round2Format;
      }
      if (input.decoySource != null) {
        if (!isDecoySource(input.decoySource)) {
          throw new ValidationError("Choose generated or player-written wrong answers");
        }
        snapshot.game.decoySource = input.decoySource;
      }
      bump(snapshot);
      await persist(hash, snapshot, expectedVersion);
      return presentKnowMeState(snapshot, normalized, player);
    },

    async start(code: string, token: string | null) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can start the game");
      }
      if (snapshot.game.phase !== "lobby") {
        throw new ConflictError("This game has already started");
      }
      if (snapshot.players.length < KNOW_ME_MIN_PLAYERS) {
        throw new ValidationError("Need at least 2 players");
      }
      startAnswerRound(snapshot, 1, deps.now(), deps.random);
      bump(snapshot);
      await persist(hash, snapshot, expectedVersion);
      return presentKnowMeState(snapshot, normalized, player);
    },

    async submitAnswer(
      code: string,
      token: string | null,
      input: { promptId: string; text?: string; decoys?: string[]; scaleValue?: number; pickedPlayerId?: string },
    ) {
      return api.submitAnswers(code, token, [input]);
    },

    async submitAnswers(
      code: string,
      token: string | null,
      inputs: Array<{ promptId: string; text?: string; decoys?: string[]; scaleValue?: number; pickedPlayerId?: string }>,
    ) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "answer") {
        throw new ConflictError("Answers are closed");
      }
      const expected = playerPromptRows(snapshot, player.id);
      if (expected.length === 0) {
        throw new NotFoundError("Prompt not found");
      }
      if (inputs.length !== expected.length) {
        throw new ValidationError("Answer every question before sending");
      }
      const byPrompt = new Map(inputs.map((input) => [input.promptId, input]));
      if (expected.some((prompt) => !byPrompt.has(prompt.id))) {
        throw new ValidationError("Answer every question before sending");
      }

      const screened: string[] = [];
      for (const prompt of expected) {
        const input = byPrompt.get(prompt.id);
        if (!input) {
          throw new ValidationError("Answer every question before sending");
        }
        if (snapshot.game.round === 1 && prompt.authorId !== player.id) {
          throw new ForbiddenError("Answer your own questions");
        }
        const answer = ensureAnswer(snapshot, prompt, player.id);
        if (prompt.kind === "obscure" || prompt.kind === "who-wrote") {
          const text = cleanAnswer(input.text ?? "");
          if (!text) {
            throw new ValidationError("Enter an answer");
          }
          if (looksLikeSelfHarm(text)) {
            throw new ValidationError("Please rewrite that answer");
          }
          screened.push(text);
          if (prompt.kind === "who-wrote") {
            const duplicate = snapshot.answers.some(
              (row) => row.promptId === prompt.id && row.playerId !== player.id && answersMatch(row.text, text),
            );
            if (duplicate) {
              throw new ValidationError("Someone already used that answer. Try a different one.");
            }
          }
          answer.text = text;
          if (prompt.kind === "obscure" && snapshot.game.decoySource === "player") {
            const decoys = cleanPlayerDecoys(text, input.decoys);
            for (const decoy of decoys) {
              if (looksLikeSelfHarm(decoy)) {
                throw new ValidationError("Please rewrite that answer");
              }
              screened.push(decoy);
            }
            answer.decoys = [...decoys];
          }
        }
        if (prompt.kind === "scale") {
          if (input.scaleValue == null) {
            throw new ValidationError("Choose a number from 1 to 10");
          }
          answer.scaleValue = clampScale(input.scaleValue);
        }
        if (prompt.kind === "most-likely") {
          const picked = input.pickedPlayerId ?? "";
          if (!snapshot.players.some((row) => row.id === picked)) {
            throw new ValidationError("Pick a player");
          }
          answer.pickedPlayerId = picked;
        }
        answer.locked = true;
      }

      if (screened.length > 0) {
        let safety = await deps.ai.safeForPlayers(screened.join("\n"));
        if (safety === "unavailable") {
          safety = await deps.ai.safeForPlayers(screened.join("\n"));
        }
        if (safety === "unsafe") {
          throw new ValidationError("Please rewrite that answer");
        }
      }

      bump(snapshot);
      tick(snapshot, deps.now());
      await persist(hash, snapshot, expectedVersion);
      if ((snapshot.game.phase as string) === "prepare") {
        const prepareExpected = snapshot.game.version;
        await prepareDecoys(snapshot, hash, deps, store);
        await persist(hash, snapshot, prepareExpected);
      }
      return presentKnowMeState(snapshot, normalized, player);
    },

    async submitGuess(
      code: string,
      token: string | null,
      input: { promptId: string; choiceText?: string; pickedPlayerId?: string; targetPlayerId?: string },
    ) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "guess") {
        throw new ConflictError("Guesses are closed");
      }
      ensureGuessRows(snapshot);
      const pending = currentGuess(snapshot, player.id);
      if (!pending || pending.promptId !== input.promptId) {
        throw new ValidationError("Guess the current prompt first");
      }
      if (input.targetPlayerId && input.targetPlayerId !== pending.targetPlayerId) {
        throw new ValidationError("Guess the current prompt first");
      }
      let guess = snapshot.guesses.find(
        (row) =>
          row.promptId === pending.promptId &&
          row.guesserId === player.id &&
          row.targetPlayerId === pending.targetPlayerId,
      );
      if (!guess) {
        guess = { ...pending, id: createId("kguess") };
        snapshot.guesses.push(guess);
      }
      if (guess.locked) {
        throw new ConflictError("That guess is already locked");
      }
      const prompt = snapshot.prompts.find((row) => row.id === pending.promptId);
      if (prompt?.kind === "obscure") {
        const choice = cleanAnswer(input.choiceText ?? "");
        const choices = answerFor(snapshot, prompt.id, pending.targetPlayerId)?.choices ?? [];
        if (!choices.some((item) => answersMatch(item, choice))) {
          throw new ValidationError("Pick one of the answers");
        }
        guess.choiceText = choice;
      } else {
        const picked = input.pickedPlayerId ?? "";
        if (!snapshot.players.some((row) => row.id === picked)) {
          throw new ValidationError("Pick a player");
        }
        guess.pickedPlayerId = picked;
      }
      guess.locked = true;
      bump(snapshot);
      tick(snapshot, deps.now());
      await persist(hash, snapshot, expectedVersion);
      return presentKnowMeState(snapshot, normalized, player);
    },

    async advance(code: string, token: string | null) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can continue");
      }
      if (snapshot.game.phase !== "reveal") {
        throw new ConflictError("The round is not ready to continue");
      }
      if (snapshot.game.round >= KNOW_ME_ROUNDS) {
        finishGame(snapshot);
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        await recordScores(hash, snapshot);
        record("games.knowme.finish", "success", Date.now());
        return presentKnowMeState(snapshot, normalized, player);
      }
      startAnswerRound(snapshot, snapshot.game.round + 1, deps.now(), deps.random);
      bump(snapshot);
      await persist(hash, snapshot, expectedVersion);
      return presentKnowMeState(snapshot, normalized, player);
    },

    async stop(code: string, token: string | null) {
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
    },

    async rematch(code: string, token: string | null, actor: Actor | null) {
      const { snapshot, player, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can start another game");
      }
      if (!actor) {
        throw new ForbiddenError("Sign in to host another game");
      }
      const created = await this.createKnowMe(actor);
      snapshot.game.rematchCode = created.code;
      bump(snapshot);
      await persist(hashGameCode(normalizeGameCode(code)), snapshot, expectedVersion);
      return created;
    },
  };

  return {
    createKnowMe: (actor: Actor) => withRetry(() => api.createKnowMe(actor)),
    scores: (actor: Actor) => withRetry(() => api.scores(actor)),
    publicState: (code: string, token: string | null) => withRetry(() => api.publicState(code, token)),
    join: (
      code: string,
      input: { displayName?: string; token?: string | null; actor?: Actor | null; ip?: string },
    ) => withRetry(() => api.join(code, input)),
    updateSettings: (
      code: string,
      token: string | null,
      input: { answerSeconds?: number; guessSeconds?: number; round2Format?: string; decoySource?: string },
    ) => withRetry(() => api.updateSettings(code, token, input)),
    start: (code: string, token: string | null) => withRetry(() => api.start(code, token)),
    submitAnswer: (
      code: string,
      token: string | null,
      input: { promptId: string; text?: string; decoys?: string[]; scaleValue?: number; pickedPlayerId?: string },
    ) => withRetry(() => api.submitAnswer(code, token, input)),
    submitAnswers: (
      code: string,
      token: string | null,
      inputs: Array<{ promptId: string; text?: string; decoys?: string[]; scaleValue?: number; pickedPlayerId?: string }>,
    ) => withRetry(() => api.submitAnswers(code, token, inputs)),
    submitGuess: (
      code: string,
      token: string | null,
      input: { promptId: string; choiceText?: string; pickedPlayerId?: string; targetPlayerId?: string },
    ) => withRetry(() => api.submitGuess(code, token, input)),
    advance: (code: string, token: string | null) => withRetry(() => api.advance(code, token)),
    rematch: (code: string, token: string | null, actor: Actor | null) => withRetry(() => api.rematch(code, token, actor)),
    stop: (code: string, token: string | null) => withRetry(() => api.stop(code, token)),
  };
}

export type KnowMeService = ReturnType<typeof createKnowMeService>;

export { KNOW_ME_DEFAULT_ANSWER_SECONDS, KNOW_ME_DEFAULT_GUESS_SECONDS };
