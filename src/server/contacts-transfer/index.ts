import { normalizeAddress } from "@/lib/addresses";
import { gatewayContactExtractor } from "@/server/contacts-transfer/extractor";
import { fetchProviderContacts } from "@/server/contacts-transfer/providers";
import { createContactTransferService } from "@/server/contacts-transfer/service";
import { createAddress, linkAddress, listFamilyAddresses } from "@/server/db/contact-records";
import * as store from "@/server/db/contact-transfer-records";
import {
  createExtendedFamilyContactRecord,
  listExtendedFamilyContacts,
  replaceExtendedFamilyContactRelationships,
  updateExtendedFamilyContactRecord,
} from "@/server/db/extended-family-records";
import {
  createPersonRecord,
  findFamilyForUser,
  getDefaultFamilyForUser,
  getFamilyForUser,
  getMembershipForUser,
  listFamilyMembers,
  listRelationshipsForFamily,
  updatePersonDetailsRecord,
} from "@/server/db/family-records";
import { findPersonByEmail, findUserByEmail } from "@/server/db/profile-records";
import { isConnectionRelationship } from "@/server/family/constants";
import type { FamilyService } from "@/server/family/family-service";
import { redactPeople } from "@/server/privacy/fields-service";

export function contactTransferService(families: FamilyService) {
  return createContactTransferService({
    store,
    extractor: gatewayContactExtractor,
    fetchContacts: (state, code) => fetchProviderContacts(state, code),
    findFamily: async (userId, ref) => (await findFamilyForUser(userId, ref)) ?? (await getFamilyForUser(userId, ref)),
    defaultFamily: getDefaultFamilyForUser,
    membership: getMembershipForUser,
    members: listFamilyMembers,
    directory: listExtendedFamilyContacts,
    addresses: listFamilyAddresses,
    householdLinks: async (userId, familyId) =>
      (await listRelationshipsForFamily(userId, familyId)).flatMap((r) =>
        r.type === "parent_child" || r.type === "couple" ? [{ from: r.fromPersonId, to: r.toPersonId, type: r.type }] : [],
      ),
    redact: redactPeople,
    emailTaken: async (email) => Boolean((await findPersonByEmail(email)) ?? (await findUserByEmail(email))),
    addMember: (...args) => families.addMember(...args),
    sendInvite: (...args) => families.resendInvite(...args),
    async createDirectoryPerson(userId, familyId, person, { relationships, relationship, ...entry }) {
      const created = await createPersonRecord(userId, familyId, person);
      const contact = await createExtendedFamilyContactRecord(userId, familyId, {
        ...entry,
        personId: created.id,
        relationship: isConnectionRelationship(relationship) ? relationship : "other",
        emergencyPriority: "none",
      });
      if (relationships.length) await replaceExtendedFamilyContactRelationships(userId, familyId, contact.id, relationships);
      return created.id;
    },
    async updatePerson(userId, familyId, personId, patch) {
      await updatePersonDetailsRecord(userId, familyId, personId, patch);
    },
    async updateEntry(userId, familyId, contactId, { relationships, ...patch }) {
      if (Object.keys(patch).length) await updateExtendedFamilyContactRecord(userId, familyId, contactId, patch);
      if (relationships) await replaceExtendedFamilyContactRelationships(userId, familyId, contactId, relationships);
    },
    async addAddress(userId, familyId, personId, address, existingId, isPrimary) {
      if (existingId && (await linkAddress(userId, personId, existingId, isPrimary, familyId))) return existingId;
      return (await createAddress(userId, personId, normalizeAddress({ ...address, isPrimary }), familyId)).id;
    },
  });
}
