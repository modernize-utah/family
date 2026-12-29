import { listActivePushSubscriptions } from "@/server/db/push-records";
import { applyScope } from "@/server/tenancy/apply-scope";

const mockRows = jest.fn();
const mockSessions = jest.fn();
jest.mock("./client", () => ({ getPrisma: () => ({ session: { findMany: mockSessions } }) }));
jest.mock("./scoped", () => ({
  createId: jest.fn(),
  withScope: (_mode: unknown, run: (db: unknown) => unknown) => run({ pushSubscription: { findMany: mockRows } }),
}));

describe("push records", () => {
  it("skips devices whose session expired", async () => {
    mockRows.mockResolvedValue([
      { id: "a", personId: "p", userId: "u", sessionId: "live" },
      { id: "b", personId: "p", userId: "u", sessionId: "expired" },
    ]);
    mockSessions.mockResolvedValue([{ id: "live", userId: "u" }]);
    expect((await listActivePushSubscriptions(["p"])).map((row) => row.id)).toEqual(["a"]);
    expect(mockSessions.mock.calls[0][0].where.expires.gt).toBeInstanceOf(Date);
  });

  it("keeps subscriptions inside the push scope", () => {
    expect(() => applyScope({ type: "push" }, "Person", "findMany", {})).toThrow();
    expect(() => applyScope({ type: "user", userId: "user_1" }, "PushSubscription", "findMany", {})).toThrow();
  });
});
