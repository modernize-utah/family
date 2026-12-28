import { addClaimedPersonToFamilyConversations } from "@/server/db/chat-records";
import { attachPendingConnectionInvites } from "@/server/db/connection-records";
import { ensureDefaultFamilyForUser, getDefaultFamilyForUser } from "@/server/db/family-records";
import { claimInvitesForUser, ensurePersonForUser, ensureProfile } from "@/server/db/profile-records";
import { ensurePersonalTenant } from "@/server/db/records";
import { normalizeEmail } from "@/server/family/email";

export async function completeUserSignIn(user: {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}) {
  await ensurePersonalTenant({ id: user.id, name: user.name, email: user.email });
  await claimInvitesForUser({ id: user.id, email: user.email });
  const person = await ensurePersonForUser({ id: user.id, name: user.name, email: user.email });
  await addClaimedPersonToFamilyConversations(user.id, person.id);
  await ensureDefaultFamilyForUser(user.id);
  const family = await getDefaultFamilyForUser(user.id);
  const email = normalizeEmail(user.email);
  if (family && email) {
    await attachPendingConnectionInvites(user.id, email, family.id);
  }
  await ensureProfile({ id: user.id, name: user.name, email: user.email, image: user.image });
}
