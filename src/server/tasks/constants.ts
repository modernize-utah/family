export const GOOGLE_TASKS_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/tasks",
] as const;

export const GOOGLE_TASKS_CALLBACK_PATH = "/api/integrations/google-tasks/callback";
export const GOOGLE_TASKS_OAUTH_COOKIE = "family.gtasks_oauth";
export const CONNECTION_CONNECTED = "connected";
export const CONNECTION_NEEDS_RECONNECT = "needs_reconnect";
export const TASK_NEEDS_ACTION = "needsAction";
export const TASK_COMPLETED = "completed";

export function isTaskStatus(value: string): value is "needsAction" | "completed" {
  return value === TASK_NEEDS_ACTION || value === TASK_COMPLETED;
}
