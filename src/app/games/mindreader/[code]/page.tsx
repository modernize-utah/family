import type { Metadata } from "next";
import { MindreaderPlay } from "@/components/mindreader-play";

export const instant = false;

export const metadata: Metadata = {
  title: "Mindreader",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function MindreaderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <MindreaderPlay code={code} />;
}
