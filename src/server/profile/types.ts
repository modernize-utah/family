export type Profile = {
  id: string;
  userId: string;
  givenName: string;
  middleName: string;
  familyName: string;
  suffix?: string;
  maidenName?: string;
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
  suffix?: string;
  maidenName?: string;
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

export type ProfileInput = {
  givenName?: string;
  middleName?: string;
  familyName?: string;
  suffix?: string;
  maidenName?: string;
  preferredName?: string;
  familyTitle?: string;
  profileColor?: string | null;
  displayName?: string;
  bio?: string;
  birthDate?: string | null;
  sex?: string | null;
  phone?: string;
  altEmail?: string;
  slug?: string;
  image?: string | null;
};

export type PersonDetailsPatch = {
  givenName?: string;
  middleName?: string;
  familyName?: string;
  suffix?: string;
  maidenName?: string;
  preferredName?: string;
  familyTitle?: string;
  slug?: string;
  altEmail?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  sex?: string | null;
};
