export const CANVAS_OAUTH_COOKIE = "family.canvas_oauth";
export const CANVAS_CALLBACK_PATH = "/api/integrations/canvas/callback";
export const CANVAS_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const CONNECTION_CONNECTED = "connected";
export const CONNECTION_NEEDS_RECONNECT = "needs_reconnect";
export const AUTH_METHOD_OAUTH = "oauth";
export const AUTH_METHOD_TOKEN = "token";

export const CANVAS_SCOPES = [
  "url:GET|/api/v1/users/self",
  "url:GET|/api/v1/courses",
  "url:GET|/api/v1/planner/items",
] as const;
