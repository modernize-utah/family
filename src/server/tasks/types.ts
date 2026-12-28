export type GoogleTasksConnection = {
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

export type GoogleTaskListRecord = {
  id: string;
  familyId: string;
  connectionId: string;
  googleTaskListId: string;
  title: string;
};

export type GoogleTaskRecord = {
  id: string;
  familyId: string;
  listId: string;
  googleTaskId: string;
  title: string;
  notes: string;
  status: string;
  due: string | null;
  completedAt: string | null;
  parentGoogleTaskId: string | null;
  position: string;
  hidden: boolean;
};

export type VisibleGoogleTask = {
  id: string;
  listId: string;
  title: string;
  notes: string;
  status: string;
  due: string | null;
  completed: boolean;
  parentGoogleTaskId: string | null;
  canEdit: boolean;
};

export type VisibleGoogleTaskList = {
  id: string;
  title: string;
  ownerPersonId: string;
  ownerName: string;
  canEdit: boolean;
  tasks: VisibleGoogleTask[];
};

export type TasksIntegrationStatus = {
  configured: boolean;
  connected: boolean;
  status: string | null;
  googleEmail: string | null;
  canConnect: boolean;
};

export type TaskListInput = {
  title: string;
};

export type TaskInput = {
  title: string;
  notes?: string;
  due?: string | null;
  completed?: boolean;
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

export type GoogleTaskListEntry = {
  id: string;
  title: string;
};

export type GoogleTaskEntry = {
  id: string;
  title?: string;
  notes?: string;
  status?: string;
  due?: string;
  completed?: string;
  parent?: string;
  position?: string;
  hidden?: boolean;
  deleted?: boolean;
};
