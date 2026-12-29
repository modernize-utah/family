import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { auth } from "@/auth";
import { LandingHome } from "@/components/landing-home";
import { muAuthConfigured } from "@/server/auth/mu-auth";

export const instant = false;

export const metadata: Metadata = {
  title: "Family is Life",
  description:
    "A private family home for messages, calendar, lists, school, and the everyday work of living together.",
};

export default async function HomePage() {
  await io();
  if (process.env.AUTH_SECRET) {
    const session = await auth();
    if (session?.user) {
      redirect("/home");
    }
  }

  return <LandingHome signInConfigured={muAuthConfigured()} />;
}
