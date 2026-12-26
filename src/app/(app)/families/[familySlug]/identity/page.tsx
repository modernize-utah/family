import { redirect } from "next/navigation";

export const instant = false;

export default async function FamilyIdentityPage({ params }: { params: Promise<{ familySlug: string }> }) {
  const { familySlug } = await params;
  redirect(`/families/${familySlug}/settings`);
}
