import type { Address } from "@/lib/addresses";
import type { EmergencyPriority } from "@/lib/emergency-contacts";
import type { Person } from "@/server/profile/types";

export type EmergencyContactRelationship = {
  id: string;
  memberPersonId: string;
  memberName: string;
  relationship: string;
  label: string;
};

export type EmergencyContact = {
  id: string;
  familyId: string;
  personId: string;
  priority: EmergencyPriority;
  notes: string;
  person: Person;
  member: boolean;
  pendingInvite: boolean;
  relationships: EmergencyContactRelationship[];
  addresses: Address[];
  createdAt: string;
  updatedAt: string;
};

export type EmergencyContactInput = {
  priority: string;
  personId?: string | null;
  givenName?: string;
  middleName?: string;
  familyName?: string;
  preferredName?: string;
  email?: string | null;
  altEmail?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  sex?: string | null;
  notes?: string | null;
  relationships?: Array<{ memberPersonId: string; relationship: string }>;
};
