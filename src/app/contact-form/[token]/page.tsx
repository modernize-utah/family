import type { Metadata } from "next";
import { ContactForm } from "@/components/contacts/contact-form";

export const instant = false;

export const metadata: Metadata = {
  title: "Share your contact details",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ContactFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ContactForm token={token} />;
}
