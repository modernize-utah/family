import type { Metadata } from "next";
import { YahtzeePlay } from "@/components/yahtzee-play";

export const instant = false;

export const metadata: Metadata = {
  title: "Yahtzee",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function YahtzeePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <YahtzeePlay code={code} />;
}
