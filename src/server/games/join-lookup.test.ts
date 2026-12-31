jest.mock("@vercel/functions", () => ({ metric: jest.fn() }));
jest.mock("../db/game-records", () => ({
  findGameLookup: jest.fn(),
  readJoinAttempt: jest.fn(),
  writeJoinAttempt: jest.fn(),
}));
jest.mock("../db/scoped", () => ({ createId: () => "gjoin_test" }));

import { findGameLookup, readJoinAttempt, writeJoinAttempt } from "../db/game-records";
import { lookupGameByCode } from "./join-lookup";
import { NotFoundError, ValidationError } from "../tenancy/errors";

const findGameLookupMock = findGameLookup as jest.MockedFunction<typeof findGameLookup>;
const readJoinAttemptMock = readJoinAttempt as jest.MockedFunction<typeof readJoinAttempt>;
const writeJoinAttemptMock = writeJoinAttempt as jest.MockedFunction<typeof writeJoinAttempt>;

describe("lookupGameByCode", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    readJoinAttemptMock.mockResolvedValue(null);
    writeJoinAttemptMock.mockResolvedValue(undefined);
  });

  it("returns the play path for a live game", async () => {
    findGameLookupMock.mockResolvedValue({
      gameType: "know-me",
      status: "lobby",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await expect(lookupGameByCode(" wxyz ")).resolves.toEqual({
      code: "WXYZ",
      gameType: "know-me",
      path: "/games/know-me/WXYZ",
    });
    expect(writeJoinAttemptMock).not.toHaveBeenCalled();
  });

  it("rejects invalid and missing codes", async () => {
    await expect(lookupGameByCode("ab1d")).rejects.toBeInstanceOf(ValidationError);
    findGameLookupMock.mockResolvedValue(null);
    await expect(lookupGameByCode("ABCD")).rejects.toBeInstanceOf(NotFoundError);
    expect(writeJoinAttemptMock).toHaveBeenCalled();
  });
});
