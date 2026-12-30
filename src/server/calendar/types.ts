export type GoogleCalendarConnection = {
  id: string;
  familyId: string;
  personId: string;
  googleAccountId: string;
  googleEmail: string;
  accessTokenCipher: string;
  refreshTokenCipher: string | null;
  expiresAt: string | null;
  scopes: string;
  status: string;
};

export type GoogleCalendarSource = {
  id: string;
  familyId: string;
  connectionId: string;
  googleCalendarId: string;
  summary: string;
  timeZone: string;
  role: string;
  selected: boolean;
  writable: boolean;
  syncToken: string | null;
  watchChannelId: string | null;
  watchResourceId: string | null;
  watchExpiresAt: string | null;
  watchToken: string | null;
};

export type CalendarEventRecord = {
  id: string;
  familyId: string;
  /** Null when the event is stored only in Family. */
  sourceId: string | null;
  googleEventId: string | null;
  googleRecurringEventId: string | null;
  etag: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  timeZone: string;
  visibility: string;
  status: string;
  createdByPersonId: string | null;
  destination: string;
};

export type VisibleCalendarEvent = {
  id: string;
  familyId: string;
  sourceId: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  timeZone: string;
  visibility: string;
  status: string;
  destination: string;
  sourceLabel: string;
  ownerPersonId: string;
  /** Profile color of the person the event belongs to, or null when they have none. */
  profileColor?: string | null;
  busyOnly: boolean;
  canEdit: boolean;
};

export type GoogleCalendarListItem = {
  id: string;
  summary: string;
  timeZone: string;
  primary: boolean;
  writable: boolean;
  selected: boolean;
};

export type CalendarIntegrationStatus = {
  configured: boolean;
  connected: boolean;
  status: string | null;
  googleEmail: string | null;
  calendars: GoogleCalendarListItem[];
  familyCalendar: { sourceId: string; googleCalendarId: string; summary: string } | null;
  isOwner: boolean;
  canConnect: boolean;
};

export type CalendarEventInput = {
  title: string;
  description?: string;
  location?: string;
  startsAt: string;
  endsAt: string;
  allDay?: boolean;
  timeZone?: string;
  destination: "personal" | "family";
};

export type GoogleTokenSet = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string;
  idToken: string | null;
};

export type GoogleUserInfo = {
  sub: string;
  email: string;
};

export type GoogleCalendarListEntry = {
  id: string;
  summary: string;
  timeZone: string;
  primary: boolean;
  accessRole: string;
};

export type GoogleEvent = {
  id: string;
  etag?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  visibility?: string;
  recurringEventId?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
};

export type GoogleEventList = {
  items: GoogleEvent[];
  nextPageToken?: string;
  nextSyncToken?: string;
};

export type GoogleWatchChannel = {
  id: string;
  resourceId: string;
  expiration: string | null;
};
