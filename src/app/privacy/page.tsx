import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How Family collects, uses, and shares personal information.",
};

export default function PrivacyPolicyPage() {
  return (
    <PolicyPage title="Privacy policy" updated="December 28, 2026">
      <section className="flex flex-col gap-2">
        <h2>Who we are</h2>
        <p>
          Family is a private family workspace at{" "}
          <a href="https://familyis.life" className="text-primary underline-offset-4 hover:underline">
            https://familyis.life
          </a>
          . This policy explains what information the app stores and how it is used.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Information we collect</h2>
        <ul>
          <li>Account details from Modernize Utah sign-in, such as name, email, and account identifiers.</li>
          <li>Family membership, profiles, relationships, messages, turns, responsibilities, calendar events, and task lists you create or sync.</li>
          <li>Custom profile fields, including secret fields that stay encrypted until an authorized person unlocks them.</li>
          <li>Session cookies, API keys, and security records needed to keep the workspace signed in and scoped to the right family.</li>
          <li>If you connect Google Calendar, Google account email, calendar list, selected calendar events, and encrypted OAuth tokens.</li>
          <li>If you connect Google Tasks, Google account email, task lists, tasks, and encrypted OAuth tokens.</li>
          <li>If you connect Canvas, the school host, Canvas user name, due work, calendar feed events, and encrypted access tokens or calendar feed URLs.</li>
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2>How we use information</h2>
        <ul>
          <li>To sign you in and keep your family workspace available.</li>
          <li>To show family members the information they are allowed to see.</li>
          <li>To send invite, reminder, and secret-access emails.</li>
          <li>To sync selected Google calendars and write events you create in Family back to Google Calendar.</li>
          <li>To sync Google Tasks lists and write lists and tasks you create in Family back to Google Tasks.</li>
          <li>To read Canvas due work and calendar feeds so students and parents can see school items. Family does not write back to Canvas or copy school events into Google Calendar.</li>
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Google user data</h2>
        <p>
          Family uses Google Calendar and Google Tasks only after a member chooses to connect them. We request calendar
          list and event access so the app can show shared events, keep them in sync, and create or update events you add
          in Family. We request Tasks access so the app can show family-visible lists, keep them in sync, and create or
          update lists and tasks you add in Family. Google tokens are stored encrypted and used only to provide these
          integrations. We do not sell Google user data, use it for advertising, or use it to train generalized AI models.
          You can disconnect Google Calendar or Google Tasks in Settings, which stops sync and removes the stored grant
          for that integration.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Who can see information</h2>
        <p>
          Immediate family members can see family workspace data according to membership and field visibility rules.
          Public profile pages show only fields marked public. Secret field values stay hidden until unlocked. Synced
          calendar events are visible to immediate family members. Google events marked private or confidential show as
          busy to other family members. Synced Google Tasks lists are visible to immediate family members. Only the list
          owner can change a list or its tasks. Canvas due work and school calendar events are visible to the student and
          to qualifying parents. Siblings do not see each other’s Canvas items.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Service providers</h2>
        <p>
          Family uses Modernize Utah for sign-in, Vercel for hosting, PostgreSQL for storage, and Resend for email. Google
          is used only when a member connects Google Calendar or Google Tasks. Canvas is used only when a member connects
          a school account or calendar feed.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Retention and deletion</h2>
        <p>
          We keep workspace data while the family account is active. Disconnecting Google Calendar removes stored Google
          tokens and imported events from that connection. Disconnecting Google Tasks removes stored Google tokens and
          imported lists from that connection. Disconnecting Canvas removes stored tokens, planner items, calendar feeds,
          and school events from that connection. You can ask a family owner to remove a member or delete family data.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Contact</h2>
        <p>
          Questions about this policy can be sent through the Family workspace or to the operator of{" "}
          <a href="https://familyis.life" className="text-primary underline-offset-4 hover:underline">
            familyis.life
          </a>
          .
        </p>
      </section>
    </PolicyPage>
  );
}
