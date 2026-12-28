export const GOOGLE_CALENDAR_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events",
] as const;

export const GOOGLE_CALENDAR_CALLBACK_PATH = "/api/integrations/google-calendar/callback";
export const GOOGLE_OAUTH_COOKIE = "family.gcal_oauth";
export const CONNECTION_CONNECTED = "connected";
export const CONNECTION_NEEDS_RECONNECT = "needs_reconnect";
export const SOURCE_PERSONAL = "personal";
export const SOURCE_FAMILY = "family";
export const DESTINATION_PERSONAL = "personal";
export const DESTINATION_FAMILY = "family";

export function isCalendarDestination(value: string): value is "personal" | "family" {
  return value === DESTINATION_PERSONAL || value === DESTINATION_FAMILY;
}
