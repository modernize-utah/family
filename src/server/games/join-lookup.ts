import { metric } from "@vercel/functions";
import { gamePlayPath, isGameCode, normalizeGameCode } from "@/lib/games";
import { findGameLookup, readJoinAttempt, writeJoinAttempt } from "@/server/db/game-records";
import { createId } from "@/server/db/scoped";
import { hashGameCode, hashIp } from "@/server/games/crypto";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const JOIN_WINDOW_MS = 15 * 60 * 1000;
const JOIN_MAX_FAILURES = 12;

function record(outcome: "success" | "error", startedAt: number) {
  metric("games.join_lookup", 1, { outcome });
  metric("games.join_lookup.duration_ms", Date.now() - startedAt);
}

export async function lookupGameByCode(
  code: string,
  ip = "unknown",
): Promise<{ code: string; gameType: string; path: string }> {
  const startedAt = Date.now();
  try {
    const normalized = normalizeGameCode(code);
    if (!isGameCode(normalized)) {
      throw new ValidationError("Enter a 4-letter game code");
    }
    const hash = hashGameCode(normalized);
    const ipHash = hashIp(ip);
    const attempt = await readJoinAttempt(hash, ipHash);
    const now = new Date();
    if (attempt?.lockedUntil && new Date(String(attempt.lockedUntil)).getTime() > now.getTime()) {
      throw new ForbiddenError("Too many join attempts. Try again later.");
    }

    const game = await findGameLookup(hash);
    const expired =
      !game || game.status === "expired" || (game.expiresAt !== "" && new Date(game.expiresAt).getTime() <= now.getTime());
    const path = game ? gamePlayPath(game.gameType, normalized) : null;
    if (!game || expired || !path) {
      const windowStartedAt = attempt?.windowStartedAt ? new Date(String(attempt.windowStartedAt)) : now;
      const inWindow = now.getTime() - windowStartedAt.getTime() < JOIN_WINDOW_MS;
      const failedCount = inWindow ? Number(attempt?.failedCount ?? 0) + 1 : 1;
      await writeJoinAttempt(hash, {
        id: typeof attempt?.id === "string" ? attempt.id : createId("gjoin"),
        ipHash,
        failedCount,
        windowStartedAt: inWindow ? windowStartedAt : now,
        lockedUntil: failedCount >= JOIN_MAX_FAILURES ? new Date(now.getTime() + JOIN_WINDOW_MS) : null,
      });
      throw new NotFoundError("Game not found");
    }

    record("success", startedAt);
    return { code: normalized, gameType: game.gameType, path };
  } catch (error) {
    record("error", startedAt);
    throw error;
  }
}
