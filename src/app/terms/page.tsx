import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Terms of service",
  description: "Terms for using the Family workspace.",
};

export default function TermsOfServicePage() {
  return (
    <PolicyPage title="Terms of service" updated="December 28, 2026">
      <section className="flex flex-col gap-2">
        <h2>Agreement</h2>
        <p>
          These terms apply when you use Family at{" "}
          <a href="https://familyis.life" className="text-primary underline-offset-4 hover:underline">
            https://familyis.life
          </a>
          . By signing in or using the workspace, you agree to these terms and the{" "}
          <a href="/privacy" className="text-primary underline-offset-4 hover:underline">
            privacy policy
          </a>
          .
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>The service</h2>
        <p>
          Family is a private workspace for immediate family members. It includes profiles, messages, turns,
          responsibilities, and optional Google Calendar, Google Tasks, and Canvas integrations. Features may change as the
          product develops.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Accounts</h2>
        <ul>
          <li>You sign in with Modernize Utah. You are responsible for keeping that account secure.</li>
          <li>Family owners and editors manage membership, child accounts, and family settings.</li>
          <li>You may use Switch Member only for people you are allowed to act for, after the required pincode or password check.</li>
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Acceptable use</h2>
        <ul>
          <li>Use Family only for lawful family coordination.</li>
          <li>Do not try to access another family’s data, bypass visibility rules, or unlock secret fields without authorization.</li>
          <li>Do not interfere with the service, scrape it, or share API keys or session access with unauthorized people.</li>
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Google Calendar</h2>
        <p>
          Connecting Google Calendar is optional. If you connect it, you authorize Family to read selected calendars and
          to create or update events you add in the app. The family owner may designate a family calendar. You can
          disconnect at any time in Settings. Google’s own terms also apply to your Google account.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Google Tasks</h2>
        <p>
          Connecting Google Tasks is optional. If you connect it, you authorize Family to read your task lists and to
          create or update lists and tasks you add in the app. Family members can see those lists. You can disconnect at
          any time in Settings. Google’s own terms also apply to your Google account.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Canvas</h2>
        <p>
          Connecting Canvas is optional. If you connect it, you authorize Family to read your due work and, if you add a
          calendar feed, your school calendar events. Parents may see a child’s Canvas items. Family does not submit work
          or change Canvas. You can disconnect at any time in Settings. Your school’s Canvas terms also apply.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Your content</h2>
        <p>
          You keep ownership of the information you add. You give Family permission to store and display that information
          to provide the workspace to your family.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Availability</h2>
        <p>
          Family is provided as available. We work to keep it reliable, but we do not guarantee uninterrupted service or
          that every synced calendar or task change will appear immediately.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Ending use</h2>
        <p>
          You may stop using Family at any time. A family owner may remove members or close a family workspace. We may
          suspend access that violates these terms.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Contact</h2>
        <p>
          Questions about these terms can be sent through the Family workspace or to the operator of{" "}
          <a href="https://familyis.life" className="text-primary underline-offset-4 hover:underline">
            familyis.life
          </a>
          .
        </p>
      </section>
    </PolicyPage>
  );
}
