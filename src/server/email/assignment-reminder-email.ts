import { sendEmail } from "@/server/email/send-email";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendAssignmentReminderEmail(input: {
  to: string;
  assigneeName: string;
  assignmentTitle: string;
  deadlineLabel: string;
  assignmentUrl: string;
}): Promise<void> {
  const subject = `Reminder: ${input.assignmentTitle}`;
  const text = [
    `This is a reminder for "${input.assignmentTitle}".`,
    input.deadlineLabel ? `Deadline: ${input.deadlineLabel}` : "",
    "",
    `Open the responsibility: ${input.assignmentUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
  const html = `
    <p>This is a reminder for <strong>${escapeHtml(input.assignmentTitle)}</strong>.</p>
    ${input.deadlineLabel ? `<p>Deadline: ${escapeHtml(input.deadlineLabel)}</p>` : ""}
    <p><a href="${escapeHtml(input.assignmentUrl)}">Open the responsibility</a></p>
  `;
  await sendEmail({ to: input.to, subject, html, text });
}
