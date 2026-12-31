import type { Metadata } from "next";
import { CareView } from "@/components/member-info/shared-views";

export const instant = false;

export const metadata: Metadata = {
  title: "Shared family information",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function CarePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <CareView token={token} />;
}
