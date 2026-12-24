import "server-only";
import { metric } from "@vercel/functions";
import { Resend } from "resend";

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.FROM_EMAIL);
}

function fromAddress(): string {
  const from = process.env.FROM_EMAIL?.trim() ?? "";
  return from.includes("<") ? from : `Family <${from}>`;
}

export async function sendEmail(input: SendEmailInput): Promise<{ id: string | null; skipped: boolean }> {
  const startedAt = performance.now();
  if (!emailConfigured()) {
    metric("email.sent", 1, { outcome: "skipped" });
    return { id: null, skipped: true };
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: fromAddress(),
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    if (error) {
      throw new Error(error.message);
    }
    metric("email.sent", 1, { outcome: "success" });
    return { id: data?.id ?? null, skipped: false };
  } catch (error) {
    metric("email.sent", 1, { outcome: "error" });
    throw error;
  } finally {
    metric("email.duration_ms", performance.now() - startedAt);
  }
}
