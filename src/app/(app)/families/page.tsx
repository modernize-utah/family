import { redirect } from "next/navigation";
import { io } from "next/cache";
import { auth } from "@/auth";
import { familyPath } from "@/lib/slug";
import { runWithActingContext } from "@/server/auth/acting-context";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { getFamilyService } from "@/server/composition";

export const instant = false;

export default async function HomePage() {
  await io();
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    redirect("/sign-in?callbackUrl=/families");
  }
  const actor = (await authenticateSessionActor()) ?? {
    tenantId: "tenant",
    userId,
    method: "session" as const,
  };
  const family = await runWithActingContext(actor, () => getFamilyService().getDefault(actor));
  if (!family) {
    redirect("/families/new");
  }
  redirect(familyPath(family));
}
