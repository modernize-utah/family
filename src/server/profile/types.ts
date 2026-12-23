export type Profile = {
  id: string;
  userId: string;
  givenName: string;
  familyName: string;
  preferredName: string;
  displayName: string;
  bio: string;
  birthDate: string | null;
  sex: string | null;
  phone: string;
  image: string | null;
  onboardingCompletedAt: string | null;
};

export type Person = {
  id: string;
  userId: string | null;
  email: string | null;
  givenName: string;
  familyName: string;
  displayName: string;
  birthDate: string | null;
  sex: string | null;
  living: boolean;
};

export type ProfileInput = {
  givenName?: string;
  familyName?: string;
  preferredName?: string;
  displayName?: string;
  bio?: string;
  birthDate?: string | null;
  sex?: string | null;
  phone?: string;
  image?: string | null;
};
