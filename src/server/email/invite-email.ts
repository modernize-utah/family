import { sendEmail } from "@/server/email/send-email";

function appUrl(): string {
  return (process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "https://familyis.life").replace(/\/$/, "");
}

export async function sendFamilyInviteEmail(input: {
  to: string;
  familyName: string;
  inviteeName: string;
  inviterName: string;
}): Promise<void> {
  const signInUrl = `${appUrl()}/sign-in`;
  const subject = `You're invited to ${input.familyName} on Family`;
  const text = [
    `${input.inviterName} invited ${input.inviteeName} to join ${input.familyName} on Family.`,
    "",
    `Sign in with this email address to accept the invite: ${signInUrl}`,
  ].join("\n");
  const html = `
    <p>${escapeHtml(input.inviterName)} invited ${escapeHtml(input.inviteeName)} to join <strong>${escapeHtml(input.familyName)}</strong> on Family.</p>
    <p><a href="${escapeHtml(signInUrl)}">Sign in with this email address</a> to accept the invite.</p>
  `;
  const result = await sendEmail({ to: input.to, subject, html, text });
  if (result.skipped) {
    throw new Error("Email is not configured");
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
