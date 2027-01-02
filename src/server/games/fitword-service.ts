import { metric } from "@vercel/functions";
import {
  FITWORD_DEFAULT_VOTE_SECONDS,
  FITWORD_DEFAULT_WRITE_SECONDS,
  FITWORD_JUDGE_POINTS,
  FITWORD_MAX_PLAYERS,
  FITWORD_MIN_PLAYERS,
  FITWORD_PROMPTS_PER_ROUND,
  FITWORD_ROUNDS,
  FITWORD_VOTE_SECONDS_MAX,
  FITWORD_VOTE_SECONDS_MIN,
  FITWORD_WRITE_SECONDS_MAX,
  FITWORD_WRITE_SECONDS_MIN,
  adjectivesReady,
  cleanAdjective,
  cleanWord,
  constraintForSlot,
  drawSeedWords,
  drawTriples,
  fitwordPath,
  isGameCode,
  isRound3Variant,
  normalizeGameCode,
  scoreAuthorGuess,
  scoreVotes,
  shuffle,
  voteSecondsTotal,
} from "@/lib/fitword";
import { cleanDisplayName } from "@/lib/mindreader";
import type { Actor } from "@/server/auth/actor";
import { createId } from "@/server/db/scoped";
import { listFamiliesForUser } from "@/server/db/family-records";
import { codeHashTaken, readJoinAttempt, writeJoinAttempt } from "@/server/db/game-records";
import {
  createFitwordRecord,
  findFitwordByCodeHash,
  insertFitwordScores,
  listFitwordScores,
  saveFitwordSnapshot,
} from "@/server/db/fitword-records";
import { loadViewerPersonId } from "@/server/privacy/graph";
import { findPersonRowInScope } from "@/server/db/current-person";
import { withScope } from "@/server/db/scoped";
import { asString } from "@/server/db/map";
import { hashGameCode, hashGameSecret, hashIp, newGameCode, newPlayerToken } from "@/server/games/crypto";
import type {
  FitwordAnswerRow,
  FitwordAuthorGuessRow,
  FitwordPromptRow,
  FitwordRevealItem,
  FitwordSnapshot,
  FitwordState,
  FitwordVoteRow,
} from "@/server/games/fitword-types";
import type { MemberScoreRow, PlayerRow } from "@/server/games/types";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";
import { appOrigin } from "@/server/auth/origin";

const LOBBY_HOURS = 24;
const PLAY_HOURS = 24;
const JOIN_WINDOW_MS = 15 * 60 * 1000;
const JOIN_MAX_FAILURES = 12;
const FALLBACK_ADJECTIVES = ["Nice", "Odd", "Plain"] as const;
const STALE_SAVE = "The game changed. Try again.";

export type FitwordRepository = {
  findByCodeHash(hash: string): Promise<FitwordSnapshot | null>;
  codeTaken(hash: string): Promise<boolean>;
  create(userId: string, input: Parameters<typeof createFitwordRecord>[1]): Promise<FitwordSnapshot>;
  save(hash: string, snapshot: FitwordSnapshot, expectedVersion: number): Promise<void>;
  insertScores(hash: string, rows: MemberScoreRow[]): Promise<void>;
  listScores(userId: string, familyIds: string[]): Promise<MemberScoreRow[]>;
  readAttempt(hash: string, ipHash: string): Promise<Record<string, unknown> | null>;
  writeAttempt(
    hash: string,
    input: { id: string; ipHash: string; failedCount: number; windowStartedAt: Date; lockedUntil: Date | null },
  ): Promise<void>;
};

export type FitwordDeps = {
  findPersonId: (userId: string) => Promise<string | null>;
  findPersonName: (userId: string) => Promise<string>;
  listFamilyIds: (userId: string) => Promise<string[]>;
  defaultFamilyId: (userId: string) => Promise<string | null>;
  now: () => Date;
  random: () => number;
};

const records: FitwordRepository = {
  findByCodeHash: findFitwordByCodeHash,
  codeTaken: codeHashTaken,
  create: createFitwordRecord,
  save: saveFitwordSnapshot,
  insertScores: insertFitwordScores,
  listScores: listFitwordScores,
  readAttempt: readJoinAttempt,
  writeAttempt: writeJoinAttempt,
};

async function defaultPersonName(userId: string): Promise<string> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? asString(person.displayName) || asString(person.givenName) || "Player" : "Player";
  });
}

const defaultDeps: FitwordDeps = {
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

function bump(snapshot: FitwordSnapshot) {
  snapshot.game.version += 1;
}

function addMs(date: Date, ms: number): string {
  return new Date(date.getTime() + ms).toISOString();
}

function expired(snapshot: FitwordSnapshot, now: Date): boolean {
  return snapshot.game.status === "expired" || new Date(snapshot.game.expiresAt).getTime() <= now.getTime();
}

function playerByToken(snapshot: FitwordSnapshot, token: string | null): PlayerRow | null {
  if (!token) {
    return null;
  }
  const hash = hashGameSecret(token);
  return snapshot.players.find((player) => player.tokenHash === hash) ?? null;
}

function sortedPlayers(snapshot: FitwordSnapshot): PlayerRow[] {
  return [...snapshot.players].sort((a, b) => a.joinOrder - b.joinOrder);
}

function hostPlayer(snapshot: FitwordSnapshot): PlayerRow {
  return snapshot.players.find((player) => player.isHost) ?? sortedPlayers(snapshot)[0]!;
}

function roundPrompts(snapshot: FitwordSnapshot, round = snapshot.game.round): FitwordPromptRow[] {
  return snapshot.prompts.filter((prompt) => prompt.round === round);
}

function playerName(snapshot: FitwordSnapshot, playerId: string | null | undefined): string {
  return snapshot.players.find((player) => player.id === playerId)?.displayName ?? "Player";
}

function seededRandom(seed: string): () => number {
  let value = 0;
  for (const char of seed) {
    value = (value * 31 + char.charCodeAt(0)) >>> 0;
  }
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

function winnersOf(snapshot: FitwordSnapshot): string[] {
  if (snapshot.players.length === 0) {
    return [];
  }
  const best = Math.max(...snapshot.players.map((player) => player.score));
  return snapshot.players.filter((player) => player.score === best).map((player) => player.displayName);
}

function isReverse(snapshot: FitwordSnapshot): boolean {
  return snapshot.game.round === 3 && snapshot.game.round3Variant === "reverse";
}

function isJudge(snapshot: FitwordSnapshot): boolean {
  return snapshot.game.round === 3 && snapshot.game.round3Variant === "judge";
}

function isGuessAuthor(snapshot: FitwordSnapshot): boolean {
  return snapshot.game.round === 3 && snapshot.game.round3Variant === "guess-author";
}

function isTargeted(snapshot: FitwordSnapshot): boolean {
  return snapshot.game.round === 3 && snapshot.game.round3Variant === "targeted";
}

function groupedVote(snapshot: FitwordSnapshot): boolean {
  return isReverse(snapshot) || isTargeted(snapshot);
}

function answerFor(snapshot: FitwordSnapshot, promptId: string, playerId: string): FitwordAnswerRow | undefined {
  return snapshot.answers.find((answer) => answer.promptId === promptId && answer.playerId === playerId);
}

function ensureAnswer(snapshot: FitwordSnapshot, prompt: FitwordPromptRow, playerId: string): FitwordAnswerRow {
  const existing = answerFor(snapshot, prompt.id, playerId);
  if (existing) {
    return existing;
  }
  const created: FitwordAnswerRow = {
    id: createId("fanswer"),
    gameId: snapshot.game.id,
    familyId: snapshot.game.familyId,
    promptId: prompt.id,
    playerId,
    word: "",
    locked: false,
  };
  snapshot.answers.push(created);
  return created;
}

function promptText(prompt: FitwordPromptRow): string {
  return [prompt.adjective1, prompt.adjective2, prompt.adjective3].filter(Boolean).join(", ");
}

function ballotText(snapshot: FitwordSnapshot, answer: FitwordAnswerRow): string {
  const prompt = snapshot.prompts.find((row) => row.id === answer.promptId);
  if (isTargeted(snapshot) && prompt) {
    return `${promptText(prompt)} → ${answer.word}`;
  }
  return answer.word;
}

function voteBuckets(snapshot: FitwordSnapshot): FitwordPromptRow[] {
  const prompts = roundPrompts(snapshot);
  if (snapshot.game.round === 1) {
    return [...prompts].sort((a, b) => a.slot - b.slot);
  }
  if (groupedVote(snapshot)) {
    const hostId = hostPlayer(snapshot).id;
    return [1, 2, 3]
      .map((slot) => prompts.find((prompt) => prompt.slot === slot && prompt.authorId === hostId) ?? prompts.find((prompt) => prompt.slot === slot))
      .filter((prompt): prompt is FitwordPromptRow => Boolean(prompt));
  }
  return [...prompts].sort((a, b) => {
    const authorA = snapshot.players.find((player) => player.id === a.authorId)?.joinOrder ?? 0;
    const authorB = snapshot.players.find((player) => player.id === b.authorId)?.joinOrder ?? 0;
    return authorA - authorB || a.slot - b.slot;
  });
}

function answersForBucket(snapshot: FitwordSnapshot, prompt: FitwordPromptRow): FitwordAnswerRow[] {
  if (groupedVote(snapshot)) {
    const promptIds = new Set(roundPrompts(snapshot).filter((row) => row.slot === prompt.slot).map((row) => row.id));
    return snapshot.answers.filter((answer) => promptIds.has(answer.promptId) && answer.word);
  }
  return snapshot.answers.filter((answer) => answer.promptId === prompt.id && answer.word);
}

function eligibleBallots(snapshot: FitwordSnapshot, prompt: FitwordPromptRow, voterId: string): FitwordAnswerRow[] {
  return answersForBucket(snapshot, prompt).filter((answer) => answer.playerId !== voterId);
}

function voteFor(snapshot: FitwordSnapshot, promptId: string, voterId: string): FitwordVoteRow | undefined {
  return snapshot.votes.find((vote) => vote.promptId === promptId && vote.voterId === voterId);
}

function ensureVote(snapshot: FitwordSnapshot, prompt: FitwordPromptRow, voterId: string): FitwordVoteRow {
  const existing = voteFor(snapshot, prompt.id, voterId);
  if (existing) {
    return existing;
  }
  const created: FitwordVoteRow = {
    id: createId("fvote"),
    gameId: snapshot.game.id,
    familyId: snapshot.game.familyId,
    promptId: prompt.id,
    voterId,
    answerId: "",
    locked: false,
  };
  snapshot.votes.push(created);
  return created;
}

function neededIdentify(
  snapshot: FitwordSnapshot,
  playerId: string,
): Array<{ prompt: FitwordPromptRow; answer: FitwordAnswerRow }> {
  const items: Array<{ prompt: FitwordPromptRow; answer: FitwordAnswerRow }> = [];
  for (const prompt of voteBuckets(snapshot)) {
    for (const answer of answersForBucket(snapshot, prompt)) {
      if (answer.playerId !== playerId) {
        items.push({ prompt, answer });
      }
    }
  }
  return items;
}

function identifyFor(
  snapshot: FitwordSnapshot,
  promptId: string,
  answerId: string,
  guesserId: string,
): FitwordAuthorGuessRow | undefined {
  return snapshot.authorGuesses.find(
    (guess) => guess.promptId === promptId && guess.answerId === answerId && guess.guesserId === guesserId,
  );
}

function ensureIdentify(
  snapshot: FitwordSnapshot,
  prompt: FitwordPromptRow,
  answer: FitwordAnswerRow,
  guesserId: string,
): FitwordAuthorGuessRow {
  const existing = identifyFor(snapshot, prompt.id, answer.id, guesserId);
  if (existing) {
    return existing;
  }
  const created: FitwordAuthorGuessRow = {
    id: createId("fguess"),
    gameId: snapshot.game.id,
    familyId: snapshot.game.familyId,
    promptId: prompt.id,
    answerId: answer.id,
    guesserId,
    pickedPlayerId: "",
    points: 0,
    locked: false,
  };
  snapshot.authorGuesses.push(created);
  return created;
}

function writeReady(snapshot: FitwordSnapshot): boolean {
  const prompts = roundPrompts(snapshot);
  if (snapshot.game.round === 1) {
    return prompts.every((prompt) => snapshot.players.every((player) => Boolean(answerFor(snapshot, prompt.id, player.id)?.word)));
  }
  if (isReverse(snapshot)) {
    return prompts.every((prompt) => adjectivesReady(prompt.adjective1, prompt.adjective2, prompt.adjective3));
  }
  return prompts.every((prompt) => adjectivesReady(prompt.adjective1, prompt.adjective2, prompt.adjective3));
}

function answerReady(snapshot: FitwordSnapshot): boolean {
  return roundPrompts(snapshot).every((prompt) => {
    if (isTargeted(snapshot)) {
      return Boolean(prompt.targetPlayerId && answerFor(snapshot, prompt.id, prompt.targetPlayerId)?.word);
    }
    return snapshot.players
      .filter((player) => player.id !== prompt.authorId)
      .every((player) => Boolean(answerFor(snapshot, prompt.id, player.id)?.word));
  });
}

function voteReady(snapshot: FitwordSnapshot): boolean {
  return voteBuckets(snapshot).every((prompt) =>
    snapshot.players.every((player) => {
      if (eligibleBallots(snapshot, prompt, player.id).length === 0) {
        return true;
      }
      return Boolean(voteFor(snapshot, prompt.id, player.id)?.locked);
    }),
  );
}

function judgeReady(snapshot: FitwordSnapshot): boolean {
  return roundPrompts(snapshot).every((prompt) => {
    if (answersForBucket(snapshot, prompt).length === 0) {
      return true;
    }
    return Boolean(voteFor(snapshot, prompt.id, prompt.authorId)?.locked);
  });
}

function identifyReady(snapshot: FitwordSnapshot): boolean {
  return snapshot.players.every((player) =>
    neededIdentify(snapshot, player.id).every((item) => Boolean(identifyFor(snapshot, item.prompt.id, item.answer.id, player.id)?.locked)),
  );
}

function fillWriteTimeouts(snapshot: FitwordSnapshot) {
  if (snapshot.game.round === 1) {
    return;
  }
  for (const prompt of roundPrompts(snapshot)) {
    if (!prompt.adjective1) {
      prompt.adjective1 = FALLBACK_ADJECTIVES[0];
    }
    if (!prompt.adjective2) {
      prompt.adjective2 = FALLBACK_ADJECTIVES[1];
    }
    if (!prompt.adjective3) {
      prompt.adjective3 = FALLBACK_ADJECTIVES[2];
    }
  }
}

function startVotePhase(snapshot: FitwordSnapshot, now: Date) {
  for (const prompt of voteBuckets(snapshot)) {
    for (const player of snapshot.players) {
      if (eligibleBallots(snapshot, prompt, player.id).length > 0) {
        ensureVote(snapshot, prompt, player.id);
      }
    }
  }
  snapshot.game.phase = "vote";
  snapshot.game.phaseEndsAt = addMs(now, voteSecondsTotal(voteBuckets(snapshot).length, snapshot.game.guessSeconds) * 1000);
}

function startJudgePhase(snapshot: FitwordSnapshot, now: Date) {
  for (const prompt of roundPrompts(snapshot)) {
    if (answersForBucket(snapshot, prompt).length > 0) {
      ensureVote(snapshot, prompt, prompt.authorId);
    }
  }
  snapshot.game.phase = "judge";
  snapshot.game.phaseEndsAt = addMs(now, voteSecondsTotal(FITWORD_PROMPTS_PER_ROUND, snapshot.game.guessSeconds) * 1000);
}

function startIdentifyPhase(snapshot: FitwordSnapshot, now: Date) {
  for (const player of snapshot.players) {
    for (const item of neededIdentify(snapshot, player.id)) {
      ensureIdentify(snapshot, item.prompt, item.answer, player.id);
    }
  }
  const count = Math.max(0, ...snapshot.players.map((player) => neededIdentify(snapshot, player.id).length));
  snapshot.game.phase = "identify";
  snapshot.game.phaseEndsAt = addMs(now, voteSecondsTotal(count, snapshot.game.guessSeconds) * 1000);
}

function startAnswerPhase(snapshot: FitwordSnapshot, now: Date) {
  snapshot.game.phase = "answer";
  snapshot.game.phaseEndsAt = addMs(now, snapshot.game.clueSeconds * 1000);
}

function startReveal(snapshot: FitwordSnapshot) {
  snapshot.game.phase = "reveal";
  snapshot.game.phaseEndsAt = null;
}

function addScore(snapshot: FitwordSnapshot, playerId: string, points: number) {
  const player = snapshot.players.find((row) => row.id === playerId);
  if (player) {
    player.score += points;
  }
}

function scoreVotePhase(snapshot: FitwordSnapshot) {
  for (const prompt of voteBuckets(snapshot)) {
    const answers = answersForBucket(snapshot, prompt);
    const votes = snapshot.votes
      .filter((vote) => vote.promptId === prompt.id && vote.locked && vote.answerId)
      .map((vote) => ({ answerId: vote.answerId, voterId: vote.voterId }));
    const scored = scoreVotes(
      answers.map((answer) => ({ answerId: answer.id, authorId: answer.playerId })),
      votes,
    );
    for (const [authorId, points] of Object.entries(scored.pointsByAuthor)) {
      addScore(snapshot, authorId, points);
    }
  }
}

function scoreJudgePhase(snapshot: FitwordSnapshot) {
  for (const prompt of roundPrompts(snapshot)) {
    const vote = voteFor(snapshot, prompt.id, prompt.authorId);
    const answers = answersForBucket(snapshot, prompt);
    let chosen = answers.find((answer) => answer.id === vote?.answerId);
    if (!chosen) {
      chosen = answers[0];
    }
    if (chosen) {
      addScore(snapshot, chosen.playerId, FITWORD_JUDGE_POINTS);
      if (vote) {
        vote.answerId = chosen.id;
        vote.locked = true;
      }
    }
  }
}

function scoreIdentifyPhase(snapshot: FitwordSnapshot) {
  for (const guess of snapshot.authorGuesses) {
    const answer = snapshot.answers.find((row) => row.id === guess.answerId);
    if (!answer) {
      continue;
    }
    if (!guess.locked) {
      guess.locked = true;
    }
    guess.points = scoreAuthorGuess(guess.pickedPlayerId, answer.playerId);
    addScore(snapshot, guess.guesserId, guess.points);
  }
}

function afterWrite(snapshot: FitwordSnapshot, now: Date) {
  fillWriteTimeouts(snapshot);
  if (snapshot.game.round === 1) {
    startVotePhase(snapshot, now);
    return;
  }
  if (isReverse(snapshot)) {
    for (const prompt of roundPrompts(snapshot)) {
      const answer = ensureAnswer(snapshot, prompt, prompt.authorId);
      answer.word = promptText(prompt);
      answer.locked = true;
    }
    startVotePhase(snapshot, now);
    return;
  }
  startAnswerPhase(snapshot, now);
}

function afterAnswer(snapshot: FitwordSnapshot, now: Date) {
  if (isJudge(snapshot)) {
    startJudgePhase(snapshot, now);
    return;
  }
  startVotePhase(snapshot, now);
}

function afterVote(snapshot: FitwordSnapshot, now: Date) {
  scoreVotePhase(snapshot);
  if (isGuessAuthor(snapshot)) {
    startIdentifyPhase(snapshot, now);
    return;
  }
  startReveal(snapshot);
}

function makePrompt(
  snapshot: FitwordSnapshot,
  input: {
    authorId: string;
    round: number;
    slot: number;
    adjective1?: string;
    adjective2?: string;
    adjective3?: string;
    constraintText?: string;
    seedWord?: string;
    targetPlayerId?: string | null;
  },
): FitwordPromptRow {
  const prompt: FitwordPromptRow = {
    id: createId("fprompt"),
    gameId: snapshot.game.id,
    familyId: snapshot.game.familyId,
    authorId: input.authorId,
    targetPlayerId: input.targetPlayerId ?? null,
    round: input.round,
    slot: input.slot,
    adjective1: input.adjective1 ?? "",
    adjective2: input.adjective2 ?? "",
    adjective3: input.adjective3 ?? "",
    constraintText: input.constraintText ?? "",
    seedWord: input.seedWord ?? "",
  };
  snapshot.prompts.push(prompt);
  return prompt;
}

function startRound(snapshot: FitwordSnapshot, round: number, now: Date, random: () => number) {
  snapshot.game.round = round;
  snapshot.game.phase = "write";
  snapshot.game.status = "playing";
  snapshot.game.phaseEndsAt = addMs(now, snapshot.game.clueSeconds * 1000);
  snapshot.game.expiresAt = addMs(now, PLAY_HOURS * 3600_000);
  const players = sortedPlayers(snapshot);
  if (round === 1) {
    const triples = drawTriples(FITWORD_PROMPTS_PER_ROUND, random);
    const hostId = hostPlayer(snapshot).id;
    triples.forEach((triple, index) => {
      const prompt = makePrompt(snapshot, {
        authorId: hostId,
        round,
        slot: index + 1,
        adjective1: triple[0],
        adjective2: triple[1],
        adjective3: triple[2],
      });
      for (const player of players) {
        ensureAnswer(snapshot, prompt, player.id);
      }
    });
    return;
  }
  if (round === 3 && snapshot.game.round3Variant === "reverse") {
    const seeds = drawSeedWords(FITWORD_PROMPTS_PER_ROUND, random);
    for (const player of players) {
      for (let slot = 1; slot <= FITWORD_PROMPTS_PER_ROUND; slot += 1) {
        makePrompt(snapshot, {
          authorId: player.id,
          round,
          slot,
          seedWord: seeds[slot - 1] ?? seeds[0] ?? "Pickle",
        });
      }
    }
    return;
  }
  for (const [index, player] of players.entries()) {
    const target = players[(index + 1) % players.length];
    for (let slot = 1; slot <= FITWORD_PROMPTS_PER_ROUND; slot += 1) {
      makePrompt(snapshot, {
        authorId: player.id,
        round,
        slot,
        constraintText: round === 3 && snapshot.game.round3Variant === "constraint" ? constraintForSlot(slot) : "",
        targetPlayerId: round === 3 && snapshot.game.round3Variant === "targeted" ? (target?.id ?? null) : null,
      });
    }
  }
}

function tick(snapshot: FitwordSnapshot, now: Date, random: () => number): boolean {
  if (expired(snapshot, now) && snapshot.game.status === "lobby") {
    snapshot.game.status = "expired";
    snapshot.game.phase = "finished";
    bump(snapshot);
    return true;
  }
  const timedOut = snapshot.game.phaseEndsAt != null && now.getTime() >= new Date(snapshot.game.phaseEndsAt).getTime();
  if (snapshot.game.phase === "write" && (writeReady(snapshot) || timedOut)) {
    afterWrite(snapshot, now);
    bump(snapshot);
    return true;
  }
  if (snapshot.game.phase === "answer" && (answerReady(snapshot) || timedOut)) {
    afterAnswer(snapshot, now);
    bump(snapshot);
    return true;
  }
  if (snapshot.game.phase === "vote" && (voteReady(snapshot) || timedOut)) {
    afterVote(snapshot, now);
    bump(snapshot);
    return true;
  }
  if (snapshot.game.phase === "judge" && (judgeReady(snapshot) || timedOut)) {
    scoreJudgePhase(snapshot);
    startReveal(snapshot);
    bump(snapshot);
    return true;
  }
  if (snapshot.game.phase === "identify" && (identifyReady(snapshot) || timedOut)) {
    scoreIdentifyPhase(snapshot);
    startReveal(snapshot);
    bump(snapshot);
    return true;
  }
  void random;
  return false;
}

function currentVote(snapshot: FitwordSnapshot, playerId: string): { prompt: FitwordPromptRow; vote: FitwordVoteRow } | null {
  for (const prompt of voteBuckets(snapshot)) {
    if (eligibleBallots(snapshot, prompt, playerId).length === 0) {
      continue;
    }
    const vote = voteFor(snapshot, prompt.id, playerId);
    if (!vote?.locked) {
      return { prompt, vote: vote ?? ensureVote(snapshot, prompt, playerId) };
    }
  }
  return null;
}

function currentJudge(snapshot: FitwordSnapshot, playerId: string): { prompt: FitwordPromptRow; vote: FitwordVoteRow } | null {
  const prompts = roundPrompts(snapshot)
    .filter((prompt) => prompt.authorId === playerId)
    .sort((a, b) => a.slot - b.slot);
  for (const prompt of prompts) {
    if (answersForBucket(snapshot, prompt).length === 0) {
      continue;
    }
    const vote = voteFor(snapshot, prompt.id, playerId);
    if (!vote?.locked) {
      return { prompt, vote: vote ?? ensureVote(snapshot, prompt, playerId) };
    }
  }
  return null;
}

function currentIdentify(
  snapshot: FitwordSnapshot,
  playerId: string,
): { prompt: FitwordPromptRow; answer: FitwordAnswerRow; guess: FitwordAuthorGuessRow } | null {
  for (const item of neededIdentify(snapshot, playerId)) {
    const guess = identifyFor(snapshot, item.prompt.id, item.answer.id, playerId);
    if (!guess?.locked) {
      return { ...item, guess: guess ?? ensureIdentify(snapshot, item.prompt, item.answer, playerId) };
    }
  }
  return null;
}

function writePromptsFor(snapshot: FitwordSnapshot, player: PlayerRow) {
  if (snapshot.game.phase !== "write" && snapshot.game.phase !== "answer") {
    return [];
  }
  if (snapshot.game.phase === "write" && snapshot.game.round === 1) {
    return roundPrompts(snapshot)
      .sort((a, b) => a.slot - b.slot)
      .map((prompt) => ({
        id: prompt.id,
        slot: prompt.slot,
        adjective1: prompt.adjective1,
        adjective2: prompt.adjective2,
        adjective3: prompt.adjective3,
        constraintText: prompt.constraintText,
        seedWord: prompt.seedWord,
        targetPlayerId: prompt.targetPlayerId,
        targetPlayerName: prompt.targetPlayerId ? playerName(snapshot, prompt.targetPlayerId) : "",
        word: answerFor(snapshot, prompt.id, player.id)?.word ?? "",
      }));
  }
  if (snapshot.game.phase === "write") {
    return roundPrompts(snapshot)
      .filter((prompt) => prompt.authorId === player.id)
      .sort((a, b) => a.slot - b.slot)
      .map((prompt) => ({
        id: prompt.id,
        slot: prompt.slot,
        adjective1: prompt.adjective1,
        adjective2: prompt.adjective2,
        adjective3: prompt.adjective3,
        constraintText: prompt.constraintText,
        seedWord: prompt.seedWord,
        targetPlayerId: prompt.targetPlayerId,
        targetPlayerName: prompt.targetPlayerId ? playerName(snapshot, prompt.targetPlayerId) : "",
        word: "",
      }));
  }
  return roundPrompts(snapshot)
    .filter((prompt) => (isTargeted(snapshot) ? prompt.targetPlayerId === player.id : prompt.authorId !== player.id))
    .sort((a, b) => {
      const authorA = snapshot.players.find((row) => row.id === a.authorId)?.joinOrder ?? 0;
      const authorB = snapshot.players.find((row) => row.id === b.authorId)?.joinOrder ?? 0;
      return authorA - authorB || a.slot - b.slot;
    })
    .map((prompt) => ({
      id: prompt.id,
      slot: prompt.slot,
      adjective1: prompt.adjective1,
      adjective2: prompt.adjective2,
      adjective3: prompt.adjective3,
      constraintText: prompt.constraintText,
      seedWord: prompt.seedWord,
      targetPlayerId: prompt.targetPlayerId,
      targetPlayerName: prompt.targetPlayerId ? playerName(snapshot, prompt.targetPlayerId) : "",
      word: answerFor(snapshot, prompt.id, player.id)?.word ?? "",
    }));
}

export function presentFitwordState(snapshot: FitwordSnapshot, code: string, player: PlayerRow | null): FitwordState {
  const revealPhase = snapshot.game.phase === "reveal" || snapshot.game.phase === "finished";
  const pendingVote =
    player && snapshot.game.phase === "vote"
      ? currentVote(snapshot, player.id)
      : player && snapshot.game.phase === "judge"
        ? currentJudge(snapshot, player.id)
        : null;
  const pendingIdentify = player && snapshot.game.phase === "identify" ? currentIdentify(snapshot, player.id) : null;
  const remainingVotes =
    player && snapshot.game.phase === "vote"
      ? voteBuckets(snapshot).filter((prompt) => eligibleBallots(snapshot, prompt, player.id).length > 0 && !voteFor(snapshot, prompt.id, player.id)?.locked)
          .length
      : player && snapshot.game.phase === "judge"
        ? roundPrompts(snapshot).filter(
            (prompt) => prompt.authorId === player.id && answersForBucket(snapshot, prompt).length > 0 && !voteFor(snapshot, prompt.id, player.id)?.locked,
          ).length
        : player && snapshot.game.phase === "identify"
          ? neededIdentify(snapshot, player.id).filter((item) => !identifyFor(snapshot, item.prompt.id, item.answer.id, player.id)?.locked).length
          : 0;
  const reveal: FitwordRevealItem[] = revealPhase
    ? voteBuckets(snapshot).map((prompt) => {
        const answers = answersForBucket(snapshot, prompt);
        const votes = snapshot.votes.filter((vote) => vote.promptId === prompt.id && vote.locked && vote.answerId);
        const scored = scoreVotes(
          answers.map((answer) => ({ answerId: answer.id, authorId: answer.playerId })),
          votes.map((vote) => ({ answerId: vote.answerId, voterId: vote.voterId })),
        );
        const sourcePrompts = groupedVote(snapshot)
          ? roundPrompts(snapshot).filter((row) => row.slot === prompt.slot)
          : [prompt];
        return {
          promptId: prompt.id,
          slot: prompt.slot,
          adjective1: prompt.adjective1,
          adjective2: prompt.adjective2,
          adjective3: prompt.adjective3,
          constraintText: prompt.constraintText,
          seedWord: prompt.seedWord,
          adjectiveAuthorName: snapshot.game.round === 1 ? "Fitword" : playerName(snapshot, prompt.authorId),
          targetPlayerName: prompt.targetPlayerId ? playerName(snapshot, prompt.targetPlayerId) : "",
          answers: answers.map((answer) => ({
            answerId: answer.id,
            word: ballotText(snapshot, answer),
            authorName: playerName(snapshot, answer.playerId),
            votes: scored.votesByAnswer[answer.id] ?? 0,
            bonus: scored.winningAnswerIds.includes(answer.id) || (isJudge(snapshot) && voteFor(snapshot, answer.promptId, snapshot.prompts.find((row) => row.id === answer.promptId)?.authorId ?? "")?.answerId === answer.id),
          })),
          authorGuesses: snapshot.authorGuesses
            .filter((guess) => sourcePrompts.some((row) => row.id === guess.promptId) || guess.promptId === prompt.id)
            .map((guess) => ({
              guesserName: playerName(snapshot, guess.guesserId),
              word: snapshot.answers.find((answer) => answer.id === guess.answerId)?.word ?? "",
              pickedName: playerName(snapshot, guess.pickedPlayerId),
              points: guess.points,
            })),
        };
      })
    : [];
  return {
    code,
    joined: Boolean(player),
    status: snapshot.game.status,
    phase: snapshot.game.phase,
    round: snapshot.game.round,
    version: snapshot.game.version,
    writeSeconds: snapshot.game.clueSeconds,
    voteSeconds: snapshot.game.guessSeconds,
    round3Variant: snapshot.game.round3Variant,
    phaseEndsAt: snapshot.game.phaseEndsAt,
    rematchCode: snapshot.game.rematchCode,
    playerCount: snapshot.players.length,
    you: player ? { id: player.id, displayName: player.displayName, isHost: player.isHost, score: player.score } : null,
    players: sortedPlayers(snapshot).map((row) => ({
      id: row.id,
      displayName: row.displayName,
      isHost: row.isHost,
      score: snapshot.game.phase === "lobby" ? 0 : row.score,
      joinOrder: row.joinOrder,
      you: player?.id === row.id,
    })),
    writePrompts: player ? writePromptsFor(snapshot, player) : [],
    votePrompt: pendingVote
      ? {
          id: pendingVote.prompt.id,
          slot: pendingVote.prompt.slot,
          adjective1: pendingVote.prompt.adjective1,
          adjective2: pendingVote.prompt.adjective2,
          adjective3: pendingVote.prompt.adjective3,
          constraintText: pendingVote.prompt.constraintText,
          seedWord: pendingVote.prompt.seedWord,
          ballots: shuffle(
            (snapshot.game.phase === "judge" ? answersForBucket(snapshot, pendingVote.prompt) : eligibleBallots(snapshot, pendingVote.prompt, player!.id)).map(
              (answer) => ({
                id: answer.id,
                text: ballotText(snapshot, answer),
              }),
            ),
            seededRandom(`${pendingVote.prompt.id}:${player?.id ?? ""}`),
          ),
          draftAnswerId: pendingVote.vote.answerId,
        }
      : null,
    identifyPrompt: pendingIdentify
      ? {
          promptId: pendingIdentify.prompt.id,
          answerId: pendingIdentify.answer.id,
          text: pendingIdentify.answer.word,
          adjective1: pendingIdentify.prompt.adjective1,
          adjective2: pendingIdentify.prompt.adjective2,
          adjective3: pendingIdentify.prompt.adjective3,
          players: sortedPlayers(snapshot)
            .filter((row) => row.id !== player?.id)
            .map((row) => ({ id: row.id, displayName: row.displayName })),
          draftPlayerId: pendingIdentify.guess.pickedPlayerId,
        }
      : null,
    remainingVotes,
    reveal,
    winners: snapshot.game.phase === "finished" ? winnersOf(snapshot) : [],
  };
}

async function uniqueCode(store: FitwordRepository): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = newGameCode();
    if (!(await store.codeTaken(hashGameCode(code)))) {
      return code;
    }
  }
  throw new ConflictError("Could not allocate a game code");
}

export function createFitwordService(store: FitwordRepository = records, deps: FitwordDeps = defaultDeps) {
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

  async function loadPlayable(code: string): Promise<{ code: string; hash: string; snapshot: FitwordSnapshot }> {
    const normalized = normalizeGameCode(code);
    if (!isGameCode(normalized)) {
      throw new NotFoundError("Game not found");
    }
    const hash = hashGameCode(normalized);
    const snapshot = await store.findByCodeHash(hash);
    if (!snapshot || snapshot.game.gameType !== "fitword" || expired(snapshot, deps.now())) {
      throw new NotFoundError("Game not found");
    }
    return { code: normalized, hash, snapshot };
  }

  async function persist(hash: string, snapshot: FitwordSnapshot, expectedVersion: number) {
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

  async function recordScores(hash: string, snapshot: FitwordSnapshot) {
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
        id: createId("fscore"),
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

  const api = {
    async createFitword(actor: Actor) {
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
        record("games.fitword.create", "success", startedAt);
        return {
          code,
          path: fitwordPath(code),
          url: `${appOrigin().replace(/\/$/, "")}${fitwordPath(code)}`,
          token,
          state: presentFitwordState(snapshot, code, snapshot.players[0] ?? null),
        };
      } catch (error) {
        record("games.fitword.create", "error", startedAt);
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
      return presentFitwordState(snapshot, normalized, player);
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
        let snapshot: FitwordSnapshot | null = null;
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
          return { token: input.token as string, state: presentFitwordState(snapshot, normalized, existing) };
        }

        let personId: string | null = null;
        let displayName = cleanDisplayName(input.displayName ?? "");
        const expectedVersion = snapshot.game.version;
        if (input.actor?.userId) {
          personId = await deps.findPersonId(input.actor.userId);
          const seated = personId ? snapshot.players.find((player) => player.personId === personId) : null;
          if (seated) {
            const token = newPlayerToken();
            seated.tokenHash = hashGameSecret(token);
            bump(snapshot);
            await persist(hashGameCode(normalized), snapshot, expectedVersion);
            return { token, state: presentFitwordState(snapshot, normalized, seated) };
          }
          displayName = cleanDisplayName(await deps.findPersonName(input.actor.userId)) || displayName;
        }

        if (snapshot.game.status !== "lobby" || snapshot.game.phase !== "lobby") {
          throw new ConflictError("This game has already started");
        }
        if (snapshot.players.length >= FITWORD_MAX_PLAYERS) {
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
        bump(snapshot);
        await persist(hashGameCode(normalized), snapshot, expectedVersion);
        return { token, state: presentFitwordState(snapshot, normalized, player) };
      });
    },

    async updateSettings(
      code: string,
      token: string | null,
      input: { writeSeconds?: number; voteSeconds?: number; round3Variant?: string },
    ) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can change settings");
      }
      if (snapshot.game.phase !== "lobby") {
        throw new ConflictError("Settings can only change before the game starts");
      }
      if (input.writeSeconds != null) {
        if (input.writeSeconds < FITWORD_WRITE_SECONDS_MIN || input.writeSeconds > FITWORD_WRITE_SECONDS_MAX) {
          throw new ValidationError("Write time is out of range");
        }
        snapshot.game.clueSeconds = Math.round(input.writeSeconds);
      }
      if (input.voteSeconds != null) {
        if (input.voteSeconds < FITWORD_VOTE_SECONDS_MIN || input.voteSeconds > FITWORD_VOTE_SECONDS_MAX) {
          throw new ValidationError("Vote time is out of range");
        }
        snapshot.game.guessSeconds = Math.round(input.voteSeconds);
      }
      if (input.round3Variant != null) {
        if (!isRound3Variant(input.round3Variant)) {
          throw new ValidationError("Choose a Round 3 variant");
        }
        snapshot.game.round3Variant = input.round3Variant;
      }
      bump(snapshot);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
    },

    async start(code: string, token: string | null) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can start the game");
      }
      if (snapshot.game.phase !== "lobby") {
        throw new ConflictError("This game has already started");
      }
      if (snapshot.players.length < FITWORD_MIN_PLAYERS) {
        throw new ValidationError("Need at least 2 players");
      }
      startRound(snapshot, 1, deps.now(), deps.random);
      bump(snapshot);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
    },

    async submitWrite(
      code: string,
      token: string | null,
      input: { promptId: string; word?: string; adjective1?: string; adjective2?: string; adjective3?: string },
    ) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "write") {
        throw new ConflictError("Writing is closed");
      }
      const prompt = snapshot.prompts.find((row) => row.id === input.promptId && row.round === snapshot.game.round);
      if (!prompt) {
        throw new NotFoundError("Prompt not found");
      }
      if (snapshot.game.round === 1) {
        const word = cleanWord(input.word ?? "");
        if (!word) {
          throw new ValidationError("Enter a word");
        }
        const answer = ensureAnswer(snapshot, prompt, player.id);
        answer.word = word;
        answer.locked = true;
      } else {
        if (prompt.authorId !== player.id) {
          throw new ForbiddenError("Write adjectives for your own prompts");
        }
        const adjective1 = cleanAdjective(input.adjective1 ?? "");
        const adjective2 = cleanAdjective(input.adjective2 ?? "");
        const adjective3 = cleanAdjective(input.adjective3 ?? "");
        if (!adjectivesReady(adjective1, adjective2, adjective3)) {
          throw new ValidationError("Enter three adjectives");
        }
        prompt.adjective1 = adjective1;
        prompt.adjective2 = adjective2;
        prompt.adjective3 = adjective3;
      }
      bump(snapshot);
      tick(snapshot, deps.now(), deps.random);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
    },

    async submitAnswer(code: string, token: string | null, input: { promptId: string; word: string }) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "answer") {
        throw new ConflictError("Answers are closed");
      }
      const prompt = snapshot.prompts.find((row) => row.id === input.promptId && row.round === snapshot.game.round);
      if (!prompt) {
        throw new NotFoundError("Prompt not found");
      }
      if (isTargeted(snapshot)) {
        if (prompt.targetPlayerId !== player.id) {
          throw new ForbiddenError("Only the targeted player writes this word");
        }
      } else if (prompt.authorId === player.id) {
        throw new ForbiddenError("You do not answer your own adjectives");
      }
      const word = cleanWord(input.word);
      if (!word) {
        throw new ValidationError("Enter a word");
      }
      const answer = ensureAnswer(snapshot, prompt, player.id);
      answer.word = word;
      answer.locked = true;
      bump(snapshot);
      tick(snapshot, deps.now(), deps.random);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
    },

    async submitVote(code: string, token: string | null, input: { promptId: string; answerId: string }) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "vote" && snapshot.game.phase !== "judge") {
        throw new ConflictError("Voting is closed");
      }
      const pending = snapshot.game.phase === "judge" ? currentJudge(snapshot, player.id) : currentVote(snapshot, player.id);
      if (!pending || pending.prompt.id !== input.promptId) {
        throw new ValidationError("Vote on the current prompt first");
      }
      const answer = snapshot.answers.find((row) => row.id === input.answerId);
      if (!answer || !answer.word) {
        throw new ValidationError("Choose a word");
      }
      if (snapshot.game.phase === "vote" && answer.playerId === player.id) {
        throw new ValidationError("You cannot vote for your own word");
      }
      const allowed =
        snapshot.game.phase === "judge"
          ? answersForBucket(snapshot, pending.prompt)
          : eligibleBallots(snapshot, pending.prompt, player.id);
      if (!allowed.some((row) => row.id === answer.id)) {
        throw new ValidationError("That word is not on this ballot");
      }
      pending.vote.answerId = answer.id;
      pending.vote.locked = true;
      bump(snapshot);
      tick(snapshot, deps.now(), deps.random);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
    },

    async submitIdentify(code: string, token: string | null, input: { promptId: string; answerId: string; pickedPlayerId: string }) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player) {
        throw new ForbiddenError("Join the game first");
      }
      if (snapshot.game.phase !== "identify") {
        throw new ConflictError("Author guesses are closed");
      }
      const pending = currentIdentify(snapshot, player.id);
      if (!pending || pending.prompt.id !== input.promptId || pending.answer.id !== input.answerId) {
        throw new ValidationError("Guess the current word first");
      }
      if (!snapshot.players.some((row) => row.id === input.pickedPlayerId) || input.pickedPlayerId === player.id) {
        throw new ValidationError("Pick another player");
      }
      pending.guess.pickedPlayerId = input.pickedPlayerId;
      pending.guess.locked = true;
      bump(snapshot);
      tick(snapshot, deps.now(), deps.random);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
    },

    async advance(code: string, token: string | null) {
      const { snapshot, player, hash, code: normalized, expectedVersion } = await sync(code, token);
      if (!player?.isHost) {
        throw new ForbiddenError("Only the host can continue");
      }
      if (snapshot.game.phase !== "reveal") {
        throw new ConflictError("The round is not ready to continue");
      }
      if (snapshot.game.round >= FITWORD_ROUNDS) {
        snapshot.game.phase = "finished";
        snapshot.game.status = "finished";
        snapshot.game.phaseEndsAt = null;
        bump(snapshot);
        await persist(hash, snapshot, expectedVersion);
        await recordScores(hash, snapshot);
        return presentFitwordState(snapshot, normalized, player);
      }
      startRound(snapshot, snapshot.game.round + 1, deps.now(), deps.random);
      bump(snapshot);
      await persist(hash, snapshot, expectedVersion);
      return presentFitwordState(snapshot, normalized, player);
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
      const created = await this.createFitword(actor);
      snapshot.game.rematchCode = created.code;
      bump(snapshot);
      await persist(hashGameCode(normalizeGameCode(code)), snapshot, expectedVersion);
      return created;
    },
  };

  return {
    createFitword: (actor: Actor) => withRetry(() => api.createFitword(actor)),
    scores: (actor: Actor) => withRetry(() => api.scores(actor)),
    publicState: (code: string, token: string | null) => withRetry(() => api.publicState(code, token)),
    join: (
      code: string,
      input: { displayName?: string; token?: string | null; actor?: Actor | null; ip?: string },
    ) => withRetry(() => api.join(code, input)),
    updateSettings: (
      code: string,
      token: string | null,
      input: { writeSeconds?: number; voteSeconds?: number; round3Variant?: string },
    ) => withRetry(() => api.updateSettings(code, token, input)),
    start: (code: string, token: string | null) => withRetry(() => api.start(code, token)),
    submitWrite: (
      code: string,
      token: string | null,
      input: { promptId: string; word?: string; adjective1?: string; adjective2?: string; adjective3?: string },
    ) => withRetry(() => api.submitWrite(code, token, input)),
    submitAnswer: (code: string, token: string | null, input: { promptId: string; word: string }) =>
      withRetry(() => api.submitAnswer(code, token, input)),
    submitVote: (code: string, token: string | null, input: { promptId: string; answerId: string }) =>
      withRetry(() => api.submitVote(code, token, input)),
    submitIdentify: (
      code: string,
      token: string | null,
      input: { promptId: string; answerId: string; pickedPlayerId: string },
    ) => withRetry(() => api.submitIdentify(code, token, input)),
    advance: (code: string, token: string | null) => withRetry(() => api.advance(code, token)),
    rematch: (code: string, token: string | null, actor: Actor | null) => withRetry(() => api.rematch(code, token, actor)),
    stop: (code: string, token: string | null) => withRetry(() => api.stop(code, token)),
  };
}

export type FitwordService = ReturnType<typeof createFitwordService>;

export { FITWORD_DEFAULT_WRITE_SECONDS, FITWORD_DEFAULT_VOTE_SECONDS };
