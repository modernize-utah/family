import { redirect } from "next/navigation";
import { io } from "next/cache";
import { auth } from "@/auth";
import { runWithActingContext } from "@/server/auth/acting-context";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { getFamilyService, getMemberInfoService } from "@/server/composition";

export const instant = false;

export default async function HomePage() {
  await io();
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    redirect("/sign-in?callbackUrl=/home");
  }
  const actor = (await authenticateSessionActor()) ?? {
    tenantId: "tenant",
    userId,
    method: "session" as const,
  };
  const family = await runWithActingContext(actor, () => getFamilyService().getDefault(actor));
  if (!family) {
    const shared = await runWithActingContext(actor, () => getMemberInfoService().isEmergencyContact(actor)).catch(() => false);
    if (shared) {
      redirect("/shared");
    }
    redirect("/families/new");
  }
  redirect("/dashboard");
}
