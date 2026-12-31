import type { Profile, Person } from "@family/core/types";
export type { Profile, Person };

export type ProfileInput = {
  givenName?: string;
  middleName?: string;
  familyName?: string;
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
  preferredName?: string;
  familyTitle?: string;
  slug?: string;
  altEmail?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  sex?: string | null;
};
