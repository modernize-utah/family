import { redirect } from "next/navigation";
import { io } from "next/cache";
import { auth } from "@/auth";
import { familyPath } from "@/lib/slug";
import { getFamilyService } from "@/server/composition";
import { findTenantIdForUser } from "@/server/db/records";

export const instant = false;

export default async function HomePage() {
  await io();
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    redirect("/sign-in?callbackUrl=/home");
  }
  const tenantId = (await findTenantIdForUser(userId)) ?? "tenant";
  const family = await getFamilyService().getDefault({
    tenantId,
    userId,
    method: "session",
  });
  if (!family) {
    redirect("/families/new");
  }
  redirect(familyPath(family));
}
