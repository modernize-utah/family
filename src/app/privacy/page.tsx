import type { Metadata } from "next";
import { PolicyPage } from "@/components/policy-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "How Family is Life collects, uses, stores, shares, and deletes personal information, including Google user data.",
};

const linkClass = "text-primary underline underline-offset-4";

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-2">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function PrivacyPolicyPage() {
  return (
    <PolicyPage title="Privacy policy" updated="December 30, 2026">
      <Section title="Who we are">
        <p>
          Family is Life (&quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) is a private family workspace at{" "}
          <a href="https://familyis.life" className={linkClass}>
            https://familyis.life
          </a>
          , operated by Modernize Utah. Families use it to share profiles, messages, calendars, lists, responsibilities,
          school work, meals, and recipes.
        </p>
        <p>
          This privacy policy explains what personal information Family is Life collects, how we use, store, share, and
          protect it, how long we keep it, and how you can delete it. It applies to the Family is Life website, the
          installed app, and the API and connected-agent access we provide. Our handling of information from Google is
          described in{" "}
          <a href="#google-user-data" className={linkClass}>
            Google user data
          </a>
          .
        </p>
      </Section>

      <Section title="Information we collect">
        <h3>Account information</h3>
        <ul>
          <li>
            Details from Modernize Utah sign-in, such as your name, email address, username, profile image, and account
            identifier, along with the sign-in tokens that keep your account connected.
          </li>
          <li>
            Passwords you enter are passed to Modernize Utah to be checked or saved. We do not keep your Modernize Utah
            password.
          </li>
        </ul>
        <h3>Information you and your family add</h3>
        <ul>
          <li>
            Profile details, such as names, biography, birth date, sex, phone number, alternate email, photo, and profile
            color.
          </li>
          <li>Family membership, roles, invitations, relationships, and connections to extended families.</li>
          <li>Addresses and emergency contacts.</li>
          <li>Favorites, interests, and custom profile fields, including fields marked secret.</li>
          <li>Messages and the images or documents you attach to them.</li>
          <li>Responsibilities, turns, comments, calendar events, and lists.</li>
          <li>Meal plans, meal suggestions, and meal rules.</li>
          <li>Recipes, including ingredients, instructions, dish photos, and the original link or photos used to import them.</li>
          <li>Your dashboard layout and widget settings, including any city you choose for a Weather widget.</li>
          <li>Your color palette, including the colors you choose and any notes about your color preferences.</li>
          <li>Chats with the optional AI assistant and the files you attach to them.</li>
        </ul>
        <h3>Information from services you connect</h3>
        <ul>
          <li>Google Calendar and Google Tasks data, described in detail below.</li>
          <li>
            If you connect Canvas, the school host, your Canvas user name, due work, calendar feed events, and encrypted
            access tokens or calendar feed URLs.
          </li>
        </ul>
        <h3>Technical and security information</h3>
        <ul>
          <li>Sign-in sessions, hashed API keys, and records of connected agents.</li>
          <li>A record of who unlocked a secret field and when.</li>
          <li>
            Standard request logs kept by our hosting provider, such as IP address, browser type, and the page requested.
          </li>
        </ul>
      </Section>

      <Section title="How we use information">
        <ul>
          <li>To create your account, sign you in, and keep your family workspace available.</li>
          <li>To show family members the information they are allowed to see.</li>
          <li>To deliver messages, notifications, and emails about invitations, reminders, responsibilities, and secret access.</li>
          <li>To sync Google Calendar and Google Tasks when you connect them.</li>
          <li>
            To read Canvas due work and calendar feeds so students and parents can see school items. Family is Life does
            not write back to Canvas or copy school events into Google Calendar.
          </li>
          <li>To answer requests made through the AI assistant, the API, or an agent you connect.</li>
          <li>To protect accounts, enforce usage limits, and fix problems with the service.</li>
        </ul>
        <p>We do not sell personal information, and Family is Life does not show advertising.</p>
      </Section>

      <Section id="google-user-data" title="Google user data">
        <p>
          Connecting Google Calendar or Google Tasks is optional. You sign in to Family is Life with Modernize Utah, and
          we access your Google account only after you choose to connect one of these integrations in Settings →
          Integrations and approve the request on Google&apos;s consent screen. Each integration is connected separately.
        </p>

        <h3>Google user data we access</h3>
        <ul>
          <li>
            <strong>Google account information:</strong> your Google account identifier and email address. Google may
            also make basic profile information, such as your name and profile picture, available. We keep only the
            identifier and email address.
          </li>
          <li>
            <strong>Google Calendar list:</strong> the name, identifier, and time zone of each calendar in your account,
            whether it is your primary calendar, and whether you can edit it.
          </li>
          <li>
            <strong>Google Calendar events:</strong> events on the calendars you share. Your primary calendar is shared
            automatically when you first connect, and you can change that selection at any time. We keep each
            event&apos;s title, description, location, start and end times, time zone, visibility, status, and the
            identifiers needed to keep it in sync.
          </li>
          <li>
            <strong>Google Tasks:</strong> all of your task lists and their tasks, including titles, notes, due dates,
            completion status and time, subtask relationships, and order.
          </li>
          <li>
            <strong>Authorization tokens:</strong> the access and refresh tokens Google issues, and the permissions you
            granted.
          </li>
        </ul>

        <h3>How we use Google user data</h3>
        <ul>
          <li>To identify the connected Google account and show you which account is connected.</li>
          <li>To let you choose which calendars to share and to show their events on your family&apos;s calendar and dashboard.</li>
          <li>
            To create, update, and delete events in Google Calendar when you do so in Family is Life, including meal
            preparation items you add to the calendar.
          </li>
          <li>To let a family owner choose one Google calendar as the shared family calendar.</li>
          <li>To show your Google Tasks lists to your family, including on the dashboard, and to create, update, complete, and delete lists and tasks in Google Tasks when you do so in Family is Life.</li>
          <li>
            To keep this information in sync automatically in the background, when the calendar or lists are opened, and
            when you choose to sync.
          </li>
          <li>To let family members download visible events as an .ics calendar file.</li>
          <li>To answer requests made through the AI assistant or a connected agent, as described below.</li>
        </ul>

        <h3>How we store and protect Google user data</h3>
        <p>
          Security procedures are in place to protect the confidentiality of your data. We store a copy of the Google
          user data listed above in our PostgreSQL database, which is hosted for us by our infrastructure providers. Access and refresh tokens are encrypted with AES-256-GCM before they are stored.
          They are used only on our servers to provide the integration and are never sent to your browser, an AI
          provider, or a connected agent. All traffic between your browser, our servers, and Google is encrypted with
          HTTPS. The connection flow uses PKCE and a signed, short-lived cookie to prevent tampering. Database row-level
          security and server-side permission checks limit each record to the family it belongs to.
        </p>

        <h3>How we share, transfer, and disclose Google user data</h3>
        <p>Sharing with your household is the purpose of these integrations. Google user data is shared only as follows:</p>
        <ul>
          <li>
            <strong>Your immediate family:</strong> every member of your family workspace can see events from the
            calendars you share. Events marked private or confidential in Google appear to other members only as
            &quot;Busy&quot;, with the time but without the title, description, or location. Only you can change events
            on your personal calendars. If a family owner chooses a family calendar, other members can see its name and
            can add, edit, and delete its events. Every member can see all of your synced Google Tasks lists and tasks,
            and only you can change them. Connected extended families cannot see your Google user data.
          </li>
          <li>
            <strong>AI providers:</strong> when you or another family member uses the optional AI assistant and asks
            about the calendar or lists, the information that person is allowed to see is sent to the AI provider that
            handles the request. This can include event and task details and, for the person who connected the account,
            their Google email address and calendar names. The providers are listed under AI assistant and connected
            agents below. They process the data only to answer that request.
          </li>
          <li>
            <strong>Connected agents and API clients:</strong> if you or another family member connects an outside agent
            or creates an API key, that client can read and change the same calendar and list information that person
            can. The client&apos;s own privacy policy applies to what it receives.
          </li>
          <li>
            <strong>Infrastructure providers:</strong> Vercel hosts the app and our database provider stores the data.
            They process it on our behalf to run the service.
          </li>
          <li>
            <strong>Legal and security reasons:</strong> we may disclose data when required by law or when needed to
            investigate abuse or a security issue. If the service is part of a merger, acquisition, or sale of assets, we
            will ask for your explicit consent before transferring your Google user data.
          </li>
        </ul>
        <p>
          People who operate Family is Life do not read your Google user data unless you give explicit permission for
          specific data, it is needed for security or to fix a bug, it is required by law, or the data has been
          aggregated and anonymized for internal operations.
        </p>

        <h3>Limited Use and prohibited uses of Google user data</h3>
        <p>
          Family is Life&apos;s use and transfer to any other app of information received from Google APIs will adhere
          to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" className={linkClass}>
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. The use of information received from Google Workspace APIs will
          adhere to the{" "}
          <a href="https://developers.google.com/workspace/workspace-api-user-data-developer-policy" className={linkClass}>
            Google User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
        <ul>
          <li>
            We use and transfer Google user data only to provide and improve the user-facing features described in this
            policy, or for the security, legal, and business-transfer reasons listed above. We do not transfer or
            disclose it to third parties for any other purpose.
          </li>
          <li>We do not sell Google user data or transfer it to data brokers, information resellers, or advertising platforms.</li>
          <li>We do not use Google user data for advertising, including personalized, retargeted, or interest-based advertising.</li>
          <li>We do not use Google user data to determine creditworthiness or for lending.</li>
          <li>
            We do not use data from Google Workspace APIs to develop, improve, or train generalized or non-personalized
            artificial intelligence or machine learning models, and we do not transfer it to others for that purpose.
          </li>
        </ul>

        <h3>Retention and deletion of Google user data</h3>
        <ul>
          <li>We keep Google user data only while the integration is connected.</li>
          <li>
            When you stop sharing a calendar, we delete its stored events. Events, lists, and tasks deleted in Google are
            removed from Family is Life on the next sync.
          </li>
          <li>
            To disconnect, open Settings → Integrations and choose Disconnect. Syncing stops, and we immediately delete
            the stored tokens, account details, calendars, events, lists, and tasks from that connection. Your data in
            Google is not changed. We also ask Google to revoke our access, except when you disconnect Google Tasks while
            Google Calendar is still connected, so that Calendar keeps working.
          </li>
          <li>
            You can remove our access at any time from your{" "}
            <a href="https://myaccount.google.com/connections" className={linkClass}>
              Google Account connections page
            </a>
            . That stops syncing. To delete the copy we store, also disconnect in Family is Life or contact us.
          </li>
          <li>
            Disconnect before you leave a family or are removed from it. If you no longer have access, contact us and we
            will delete your stored Google user data.
          </li>
          <li>
            Google user data included in an AI assistant chat stays in that chat until the person who owns the chat
            deletes it. You can also contact us to have it deleted. Copies that someone downloaded or sent to an outside
            agent are outside our control.
          </li>
        </ul>
      </Section>

      <Section title="Push notifications">
        <p>
          Push notifications are optional. If you turn them on in the installed app, Family is Life stores a delivery
          address and encryption keys for that device, linked to your sign-in session. Notifications can include a
          sender&apos;s name, a short preview of a message, or the title of a responsibility or meal request, and may
          appear on your lock screen. They are encrypted and delivered through your browser&apos;s push service, such as
          Google, Apple, Mozilla, or Microsoft. Turning notifications off in Settings or signing out removes that
          device&apos;s delivery address.
        </p>
      </Section>

      <Section title="AI assistant and connected agents">
        <p>
          The AI assistant is optional. When you use it, Family is Life sends your messages, any files you attach,
          earlier messages in that chat, and the family information the assistant looks up for you to the provider of
          the model you choose, or of the model we switch to so it can read your attachments: OpenAI, Anthropic, Google,
          xAI, or OpenRouter. OpenRouter passes the request to a company that hosts the chosen model and does not retain
          it. That information can include profiles, messages, calendar events, lists, school work, and meals that you
          are allowed to see. Some providers also receive a one-way identifier used to detect abuse. Secret field values
          are never sent to an AI provider. They are shown only in your browser after you unlock them. Family is Life
          does not use your chats to train AI models.
        </p>
        <p>
          When you ask for complementary color suggestions in My Palette and AI is available, Family is Life sends your
          chosen colors and color notes to one of these providers. The same daily limits and child safeguards apply.
        </p>
        <p>
          We store your assistant chats and the files you attach so you can return to them, and you can delete them from
          the assistant panel. We also record how much each request used and its estimated cost to enforce daily limits.
        </p>
        <p>
          Children get a limited assistant. Their messages, attachments, and the replies are checked by an AI model
          before they are shown or saved. When a message is blocked, we record the time and general category without the
          message, and parents may be emailed after several blocks in one day. Parents can turn the assistant off for a
          child.
        </p>
        <p>
          If you connect an outside AI agent, it can read and change information on your behalf within the access you
          approve. That agent&apos;s own privacy policy applies to what it receives. You can disconnect agents and revoke
          API keys in Settings → Workspace.
        </p>
      </Section>

      <Section title="Recipes and AI import">
        <p>
          Recipes are visible to your immediate family. The person who added a recipe, or a parent who manages meals,
          can share it with connected extended families, who can read it but cannot change it. Sharing includes the
          recipe, your family name, the dish photo, and the original link or photos. Turning sharing off removes that
          access.
        </p>
        <p>
          When you import a recipe, Family is Life sends the photos you provide or the text of the public web page you
          link to an AI model through Vercel AI Gateway. The model provider, OpenAI by default, processes that content
          to fill in the recipe. We also copy the main photo from a linked web page so you can use it as the dish photo.
          For children, the result and that photo are also checked by an AI model for age-appropriate content, and a
          parent can turn AI features off. We save the recipe only after you review it. Before then, we record only the
          time of each import for your family to enforce a daily limit.
        </p>
        <p>
          Recipe photos are stored in Vercel Blob with embedded metadata such as location removed. Anyone who has the
          direct address of a photo can open it. Photos from an import you do not save expire after about one day.
          Deleting a recipe also deletes its photos.
        </p>
      </Section>

      <Section title="Who can see information">
        <p>
          Immediate family members can see family workspace data according to membership and field visibility rules.
          Public profile pages show only fields marked public.
          Your display name is public by default, and fields shared with extended family are visible to connected
          families. Secret field values stay hidden until unlocked. Calendar events are
          visible to immediate family members. Google events marked private or confidential show as busy to other family
          members. Synced Google Tasks lists are visible to immediate family members. Only the list owner can change a
          list or its tasks. Canvas due work and school calendar events are visible to the student and to qualifying
          parents. Siblings do not see each other’s Canvas items.
        </p>
        <p>
          Messages are visible to the people in the conversation. Your color palette is private to you. Profile photos
          and favorite item images are stored in Vercel Blob, and anyone who has the direct address of one can open it.
        </p>
      </Section>

      <Section title="Service providers and other sharing">
        <p>We share information with these providers only as needed to run Family is Life:</p>
        <ul>
          <li>Modernize Utah for sign-in.</li>
          <li>Vercel for hosting, photo storage, and AI Gateway.</li>
          <li>Our managed PostgreSQL database provider for storage.</li>
          <li>Resend for sending email.</li>
          <li>Google, when a member connects Google Calendar or Google Tasks.</li>
          <li>Canvas, when a member connects a school account or calendar feed.</li>
          <li>
            OpenAI, Anthropic, Google Gemini, xAI, and OpenRouter, when a member uses an AI feature.
          </li>
          <li>
            Open-Meteo, when a member adds a Weather widget. Our server sends it the city search and the coordinates of
            the chosen city, without account details.
          </li>
        </ul>
        <p>
          We may also disclose information when required by law, to protect the safety and security of our users or the
          service, or as part of a merger or sale of the service. Google user data is subject to the stricter limits
          above.
        </p>
      </Section>

      <Section title="Cookies and local storage">
        <p>
          We use only the cookies needed to run the app: to keep you signed in, to remember that you unlocked secret
          fields or switched to another member, and to complete a connection to Google or Canvas. Your browser also
          stores preferences such as your theme. We do not use advertising or third-party tracking cookies.
        </p>
      </Section>

      <Section title="Security">
        <p>
          We protect information with HTTPS encryption in transit, AES-256-GCM encryption for secret fields and
          integration tokens, one-way hashing of API keys, and database rules that keep each family&apos;s records
          separate. Message attachments are stored privately and are available only to people in the conversation. No
          method of transmission or storage is completely secure.
        </p>
      </Section>

      <Section title="Children's privacy">
        <p>
          Family is Life is designed for families. A parent or guardian who manages the family creates a child&apos;s
          account and decides what information to add. Parents can review and manage a child&apos;s profile, act on the
          child&apos;s behalf, and turn off the child&apos;s AI features. A parent who wants a child&apos;s information
          corrected or deleted can edit it in the app or contact us.
        </p>
      </Section>

      <Section title="Retention and deletion">
        <p>
          We keep workspace data while your account and family workspace are active. You can edit or delete most items
          directly in the app.
        </p>
        <ul>
          <li>Disconnecting Google Calendar or Google Tasks deletes the data from that connection, as described above.</li>
          <li>Disconnecting Canvas removes stored tokens, planner items, calendar feeds, and school events from that connection.</li>
          <li>Deleting an assistant chat removes its messages and attachments. Uploaded files that are never sent expire after about a day.</li>
          <li>A family owner or editor can remove a member from the family.</li>
          <li>
            A family owner can permanently delete a family and its data by asking the AI assistant or using the API.
          </li>
          <li>
            To delete your Family is Life account and the personal information tied to it, contact us. You can delete
            your separate Modernize Utah sign-in identity on the{" "}
            <a href="https://mu-auth.org/data-deletion" className={linkClass}>
              Modernize Utah data deletion page
            </a>
            .
          </li>
        </ul>
        <p>
          Deleted information may remain for a limited time in backups kept by our infrastructure providers, and we may
          keep information longer when the law requires it.
        </p>
      </Section>

      <Section title="Your choices and rights">
        <p>
          You can review and correct your profile, choose who sees each profile field, disconnect integrations, and
          revoke connected agents in the app. Depending on where you live, you may have the right to access, correct,
          delete, or receive a copy of your personal information, or to object to how it is used. Contact us to make a
          request.
        </p>
      </Section>

      <Section title="Changes to this policy">
        <p>
          When we change this policy, we post the new version on this page and update the date at the top. If we change
          how we use Google user data, we will tell you and ask for your consent before using it in a new way.
        </p>
      </Section>

      <Section id="contact" title="Contact">
        <p>
          For questions about this policy or requests to access or delete your information, including Google user data,
          contact Modernize Utah, the operator of Family is Life at{" "}
          <a href="https://familyis.life" className={linkClass}>
            familyis.life
          </a>
          . You can also reach us at the developer contact email shown on the Google consent screen for Family is Life.
        </p>
      </Section>
    </PolicyPage>
  );
}
