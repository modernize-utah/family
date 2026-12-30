import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How Family collects, uses, and shares personal information.",
};

export default function PrivacyPolicyPage() {
  return (
    <PolicyPage title="Privacy policy" updated="December 29, 2026">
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
          <li>Family membership, profiles, relationships, addresses, emergency contacts, messages and the files you attach to them, turns, responsibilities, calendar events, and task lists you create or sync.</li>
          <li>Recipes you add, including ingredients, instructions, dish photos, and the original link or photos used to import them.</li>
          <li>Your dashboard layout and widget settings, including any city you choose for a Weather widget.</li>
          <li>Your color palette, including the colors you choose and any notes about your color preferences.</li>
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
        <h2>Push notifications</h2>
        <p>
          Push notifications are optional. If you turn them on in the installed app, Family stores a delivery address
          and encryption keys for that device, linked to your sign-in session. Notifications can include a sender&apos;s
          name, a short preview of a message, or the title of a responsibility or meal request, and may appear on your
          lock screen. They are encrypted and delivered through your browser&apos;s push service, such as Google,
          Apple, Mozilla, or Microsoft. Turning notifications off in Settings or signing out removes that device&apos;s
          delivery address.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>AI assistant and connected agents</h2>
        <p>
          The AI assistant is optional. When you use it, Family sends your messages, any files you attach, earlier messages in that chat, and
          the family information the assistant looks up for you to the provider of the model you choose, or of the model
          Family switches to so it can read your attachments: OpenAI,
          Anthropic, Google, xAI, or OpenRouter. OpenRouter passes the request to a company that hosts the chosen
          model and does not retain it. That information can include profiles, messages, calendar events, lists, school
          work, and meals that you are allowed to see. Some providers also receive a one-way identifier used to detect
          abuse. Secret field values are never sent to an AI provider. They are shown only in your browser after you
          unlock them. Family does not use your chats to train AI models.
        </p>
        <p>
          When you ask for complementary color suggestions in My Palette and AI is available, Family sends your chosen
          colors and color notes to one of these providers. The same daily limits and child safeguards apply.
        </p>
        <p>
          Family stores your assistant chats and the files you attach so you can return to them, and you can delete them from the assistant
          panel. We also record how much each request used and its estimated cost to enforce daily limits.
        </p>
        <p>
          Children get a limited assistant. Their messages, attachments, and the replies are checked by an AI model before they are
          shown or saved. When a message is blocked, we record the time and general category without the message, and
          parents may be emailed after several blocks in one day. Parents can turn the assistant off for a child.
        </p>
        <p>
          If you connect an outside AI agent, it can read and change information on your behalf within the access you
          approve. That agent&apos;s own privacy policy applies to what it receives. You can disconnect agents and revoke
          API keys in Settings.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Recipes and AI import</h2>
        <p>
          Recipes are visible to your immediate family. The person who added a recipe, or a parent who manages meals,
          can share it with connected extended families, who can read it but cannot change it. Sharing includes the
          recipe, your family name, the dish photo, and the original link or photos. Turning sharing off removes that
          access.
        </p>
        <p>
          When you import a recipe, Family sends the photos you provide or the text of the public web page you link to
          an AI model through Vercel AI Gateway. The model provider, OpenAI by default, processes that content to fill
          in the recipe. Family also copies the main photo from a linked web page so you can use it as the dish photo.
          For children, the result and that photo are also checked by an AI model for age-appropriate content, and a
          parent can turn AI features off. Family saves the recipe only after you review it. Before then, we record
          only the time of each import for your family to enforce a daily limit.
        </p>
        <p>
          Recipe photos are stored in Vercel Blob with embedded metadata such as location removed. Anyone who has the
          direct address of a photo can open it. Photos from an import you do not save expire after about one day.
          Deleting a recipe also deletes its photos.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Who can see information</h2>
        <p>
          Immediate family members can see family workspace data according to membership and field visibility rules.
          Public profile pages show only fields marked public. Secret field values stay hidden until unlocked. Calendar
          events are visible to immediate family members. Google events marked private or confidential show as
          busy to other family members. Synced Google Tasks lists are visible to immediate family members. Only the list
          owner can change a list or its tasks. Canvas due work and school calendar events are visible to the student and
          to qualifying parents. Siblings do not see each other’s Canvas items.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Service providers</h2>
        <p>
          Family uses Modernize Utah for sign-in, Vercel for hosting, photo storage, and AI Gateway, PostgreSQL for storage, and Resend for email. Google
          is used only when a member connects Google Calendar or Google Tasks. Open-Meteo is used only when a member adds a Weather widget: our server sends it the city search and the coordinates of the chosen city, without account details. Canvas is used only when a member connects
          a school account or calendar feed. OpenAI, Anthropic, Google Gemini, xAI, and OpenRouter are used only when a member chats with the AI assistant.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Retention and deletion</h2>
        <p>
          We keep workspace data while the family account is active. Disconnecting Google Calendar removes stored Google
          tokens and imported events from that connection. Disconnecting Google Tasks removes stored Google tokens and
          imported lists from that connection. Disconnecting Canvas removes stored tokens, planner items, calendar feeds,
          and school events from that connection. Deleting an assistant chat removes its messages and attachments. You can ask a family owner to remove a member or delete family data.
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
