export type Profile = {
  id: string;
  userId: string;
  givenName: string;
  middleName: string;
  familyName: string;
  preferredName: string;
  familyTitle?: string;
  profileColor?: string | null;
  displayName: string;
  bio: string;
  birthDate: string | null;
  sex: string | null;
  phone: string;
  altEmail: string;
  image: string | null;
  onboardingCompletedAt: string | null;
};

export type Person = {
  id: string;
  userId: string | null;
  email: string | null;
  username: string | null;
  slug: string;
  altEmail: string;
  givenName: string;
  middleName: string;
  familyName: string;
  preferredName?: string;
  familyTitle?: string;
  profileColor?: string | null;
  displayName: string;
  /** Set when the viewer shares an immediate family with this person. */
  householdName?: string;
  birthDate: string | null;
  sex: string | null;
  phone: string;
  living: boolean;
};

export type Family = {
  id: string;
  name: string;
  slug: string;
  description: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  default: boolean;
};

export type FamilyMember = {
  id: string;
  familyId: string;
  personId: string;
  kinship: string;
  accessRole: string;
  invitedByUserId: string | null;
  person: Person;
  pendingInvite: boolean;
};

export type ProxyTarget = {
  personId: string;
  displayName: string;
  slug: string;
  username: string | null;
  hasAccount: boolean;
  familyNames: string[];
  /** Profile photo, when the signed-in user may see it. */
  image?: string | null;
  profileColor?: string | null;
};

export type ProxyState = {
  active: boolean;
  actingPerson: Person | null;
  targets: ProxyTarget[];
  /** The signed-in user, who stays the same while switched to another member. */
  self?: { displayName: string; image: string | null; profileColor?: string | null };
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

export type MeResponse = {
  userId: string;
  profile: Profile;
  person: Person;
  onboardingComplete: boolean;
  familyCount: number;
  proxy?: ProxyState;
  isAppAdmin?: boolean;
};
