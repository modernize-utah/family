import type { Metadata } from "next";
import { KnowMePlay } from "@/components/know-me-play";

export const instant = false;

export const metadata: Metadata = {
  title: "Know Me?",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function KnowMePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <KnowMePlay code={code} />;
}
