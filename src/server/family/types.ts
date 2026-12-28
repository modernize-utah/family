import type { Person } from "@/server/profile/types";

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

export type FamilyInvite = {
  id: string;
  familyId: string;
  personId: string;
  email: string;
  status: string;
};

export type Relationship = {
  id: string;
  fromPersonId: string;
  toPersonId: string;
  type: string;
  subtype: string;
  familyId: string | null;
};

export type FamilyTreeNode = {
  family: Family;
  members: FamilyMember[];
  linkedFamilies: Family[];
};

export type FamilyConnection = {
  id: string;
  familyId: string;
  otherFamilyId: string;
  otherFamilyName: string;
  otherFamilySlug: string;
  relationship: string;
  status: string;
  incoming: boolean;
};

export type FamilyConnectionInvite = {
  id: string;
  familyId: string;
  email: string;
  relationship: string;
  status: string;
};
