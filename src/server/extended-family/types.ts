import type { Address } from "@/lib/addresses";
import type { DirectoryEmergencyPriority } from "@/lib/emergency-contacts";
import type { ConnectionRelationship } from "@/server/family/constants";
import type { Person } from "@/server/profile/types";

export type ExtendedFamilyContactRelationship = {
  id: string;
  memberPersonId: string;
  memberName: string;
  relationship: string;
  relatedThrough: string;
  label: string;
};

export type ExtendedFamilyContact = {
  id: string;
  familyId: string;
  personId: string;
  relationship: ConnectionRelationship;
  emergencyPriority: DirectoryEmergencyPriority;
  notes: string;
  /** Email kept on this entry when the address belongs to a separate account. Also shown as `person.email`. */
  contactEmail?: string;
  deceased?: boolean;
  person: Person;
  member: boolean;
  otherFamilyId: string | null;
  connected: boolean;
  pendingInvite: boolean;
  relationships: ExtendedFamilyContactRelationship[];
  addresses: Address[];
  createdAt: string;
  updatedAt: string;
};

export type ExtendedFamilyContactInput = {
  personId?: string | null;
  givenName?: string;
  middleName?: string;
  familyName?: string;
  suffix?: string;
  maidenName?: string;
  preferredName?: string;
  email?: string | null;
  altEmail?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  sex?: string | null;
  relationship?: string;
  emergencyPriority?: string;
  notes?: string | null;
  deceased?: boolean;
  relationships?: Array<{ memberPersonId: string; relationship: string; relatedThrough?: string }>;
};
