import { sendEmail } from "@/server/email/send-email";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendAssignmentCommentEmail(input: {
  to: string;
  recipientName: string;
  authorName: string;
  assignmentTitle: string;
  comment: string;
  assignmentUrl: string;
}): Promise<void> {
  const subject = `${input.authorName} commented on "${input.assignmentTitle}"`;
  const text = [
    `${input.authorName} commented on the responsibility "${input.assignmentTitle}".`,
    "",
    input.comment,
    "",
    `Open the responsibility: ${input.assignmentUrl}`,
  ].join("\n");
  const html = `
    <p>${escapeHtml(input.authorName)} commented on the responsibility <strong>${escapeHtml(input.assignmentTitle)}</strong>.</p>
    <p>${escapeHtml(input.comment)}</p>
    <p><a href="${escapeHtml(input.assignmentUrl)}">Open the responsibility</a></p>
  `;
  await sendEmail({ to: input.to, subject, html, text });
}
