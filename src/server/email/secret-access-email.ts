import { sendEmail } from "@/server/email/send-email";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendSecretAccessEmail(input: {
  to: string;
  ownerName: string;
  viewerName: string;
  fieldLabel: string;
}): Promise<void> {
  const subject = `${input.viewerName} viewed a secret field on your profile`;
  const text = [
    `${input.viewerName} unlocked and viewed "${input.fieldLabel}" on your Family profile.`,
    "",
    "If this was unexpected, review who can see that field and change your pincode in Settings.",
  ].join("\n");
  const html = `
    <p>${escapeHtml(input.viewerName)} unlocked and viewed <strong>${escapeHtml(input.fieldLabel)}</strong> on your Family profile.</p>
    <p>If this was unexpected, review who can see that field and change your pincode in Settings.</p>
  `;
  await sendEmail({ to: input.to, subject, html, text });
}
