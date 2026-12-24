import { sendEmail } from "@/server/email/send-email";

const send = jest.fn();

jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send },
  })),
}));

jest.mock("@vercel/functions", () => ({
  metric: jest.fn(),
}));

describe("sendEmail", () => {
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.FROM_EMAIL;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test";
    process.env.FROM_EMAIL = "noreply@familyis.life";
  });

  afterAll(() => {
    process.env.RESEND_API_KEY = originalKey;
    process.env.FROM_EMAIL = originalFrom;
  });

  it("skips sending when email is not configured", async () => {
    delete process.env.RESEND_API_KEY;
    await expect(
      sendEmail({
        to: "ada@example.com",
        subject: "Hello",
        html: "<p>Hello</p>",
        text: "Hello",
      }),
    ).resolves.toEqual({ id: null, skipped: true });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends through Resend when configured", async () => {
    send.mockResolvedValue({ data: { id: "email_1" }, error: null });
    await expect(
      sendEmail({
        to: "ada@example.com",
        subject: "Hello",
        html: "<p>Hello</p>",
        text: "Hello",
      }),
    ).resolves.toEqual({ id: "email_1", skipped: false });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Family <noreply@familyis.life>",
        to: ["ada@example.com"],
        subject: "Hello",
      }),
    );
  });
});
