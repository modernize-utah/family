import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "nextjs",
  buildCommand: "npm run build",
  crons: [
    { path: "/api/cron/responsibility-reminders", schedule: "*/15 * * * *" },
    { path: "/api/cron/google-calendar-sync", schedule: "*/15 * * * *" },
    { path: "/api/cron/google-tasks-sync", schedule: "*/15 * * * *" },
    { path: "/api/cron/canvas-sync", schedule: "*/15 * * * *" },
    { path: "/api/cron/ai-model-rates", schedule: "0 6 * * *" },
    { path: "/api/cron/contact-drafts-cleanup", schedule: "30 6 * * *" },
  ],
};
