import { GET } from "@/app/api/cron/assignment-reminders/route";

describe("assignment reminder cron", () => {
  const original = process.env.CRON_SECRET;

  afterEach(() => {
    process.env.CRON_SECRET = original;
  });

  it("rejects a request without the cron secret", async () => {
    process.env.CRON_SECRET = "cron-secret";
    const response = await GET(new Request("http://localhost/api/cron/assignment-reminders"));
    expect(response.status).toBe(401);
  });

  it("fires due reminders when the cron secret matches", async () => {
    process.env.CRON_SECRET = "cron-secret";
    const response = await GET(
      new Request("http://localhost/api/cron/assignment-reminders", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );
    if (response.status === 503) {
      await expect(response.json()).resolves.toEqual({ error: "database is not configured" });
      return;
    }
    expect(response.status).toBe(200);
    const body = (await response.json()) as { fired: number };
    expect(typeof body.fired).toBe("number");
  });
});
