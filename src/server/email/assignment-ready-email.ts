import { sendEmail } from "@/server/email/send-email";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendAssignmentReadyEmail(input: {
  to: string;
  recipientName: string;
  assigneeName: string;
  assignmentTitle: string;
  taskTitle: string | null;
  assignmentUrl: string;
}): Promise<void> {
  const item = input.taskTitle ? `${input.assigneeName} → ${input.taskTitle}` : input.assignmentTitle;
  const subject = `Ready for check: ${item}`;
  const text = [
    `${input.assigneeName} marked "${item}" ready for check.`,
    input.taskTitle ? `Responsibility: ${input.assignmentTitle}` : "",
    "",
    `Open the responsibility: ${input.assignmentUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
  const html = `
    <p>${escapeHtml(input.assigneeName)} marked <strong>${escapeHtml(item)}</strong> ready for check.</p>
    ${input.taskTitle ? `<p>Responsibility: ${escapeHtml(input.assignmentTitle)}</p>` : ""}
    <p><a href="${escapeHtml(input.assignmentUrl)}">Open the responsibility</a></p>
  `;
  await sendEmail({ to: input.to, subject, html, text });
}
