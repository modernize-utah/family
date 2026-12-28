export type CanvasHostRecord = {
  id: string;
  host: string;
  displayName: string;
  clientId: string;
  clientSecretCipher: string;
  enabled: boolean;
};

export type VisibleCanvasHost = {
  id: string;
  host: string;
  displayName: string;
  clientId: string;
  enabled: boolean;
  hasSecret: boolean;
};

export type CanvasConnection = {
  id: string;
  familyId: string;
  personId: string;
  hostId: string | null;
  host: string;
  authMethod: string;
  canvasUserId: string;
  canvasUserName: string;
  accessTokenCipher: string;
  refreshTokenCipher: string | null;
  expiresAt: string | null;
  scopes: string;
  status: string;
};

export type CanvasPlannerItemRecord = {
  id: string;
  familyId: string;
  connectionId: string;
  personId: string;
  canvasItemKey: string;
  title: string;
  courseName: string;
  plannableType: string;
  dueAt: string | null;
  htmlUrl: string;
  submitted: boolean;
  missing: boolean;
  late: boolean;
  graded: boolean;
  complete: boolean;
};

export type CanvasCalendarFeed = {
  id: string;
  familyId: string;
  personId: string;
  host: string;
  feedUrlCipher: string;
  status: string;
  lastSyncedAt: string | null;
};

export type CanvasCalendarEventRecord = {
  id: string;
  familyId: string;
  feedId: string;
  personId: string;
  uid: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  htmlUrl: string;
};

export type CanvasIntegrationStatus = {
  connected: boolean;
  status: string | null;
  host: string | null;
  canvasUserName: string | null;
  authMethod: string | null;
  expiresAt: string | null;
  calendarConnected: boolean;
  calendarHost: string | null;
  calendarStatus: string | null;
  canConnect: boolean;
};

export type VisibleSchoolItem = {
  id: string;
  personId: string;
  ownerName: string;
  title: string;
  courseName: string;
  plannableType: string;
  dueAt: string | null;
  htmlUrl: string;
  submitted: boolean;
  missing: boolean;
  late: boolean;
  complete: boolean;
  source: "planner" | "calendar";
};

export type SchoolItemsResponse = {
  people: Array<{ personId: string; name: string; connected: boolean }>;
  items: VisibleSchoolItem[];
};

export type CanvasOAuthState = {
  state: string;
  userId: string;
  personId: string;
  familyId: string;
  host: string;
  hostId: string;
  exp: number;
};

export type CanvasUserProfile = {
  id: string;
  name: string;
};

export type CanvasCourse = {
  id: string;
  name: string;
};

export type CanvasPlannerRemoteItem = {
  plannable_id?: string | number;
  plannable_type?: string;
  html_url?: string;
  course_id?: number;
  plannable_date?: string;
  planner_override?: { marked_complete?: boolean } | null;
  submissions?:
    | false
    | {
        submitted?: boolean;
        excused?: boolean;
        graded?: boolean;
        late?: boolean;
        missing?: boolean;
      };
  plannable?: {
    id?: string | number;
    title?: string;
    name?: string;
    due_at?: string | null;
    todo_date?: string | null;
    html_url?: string;
  };
};

export type ParsedIcsEvent = {
  uid: string;
  title: string;
  description: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  htmlUrl: string;
};
