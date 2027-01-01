# Setup

Node.js 24 or newer is required.

```bash
npm install
cp .env.example .env.local
npm test
npm run dev
```

Register `http://localhost:3000/api/v1/auth/callback` on the Modernize Utah account for local sign-in. Production uses `https://familyis.life/api/v1/auth/callback`. The host must be an approved domain.

Production Vercel builds run `prisma migrate deploy` before `next build`. Preview builds skip migrations because the database URL is production-only.

`/api/v1` accepts a JWT or a `wak_` API key. `/mcp` accepts an API key, a JWT, or an OAuth access token. See [AI assistant and MCP](#ai-assistant-and-mcp).

Set `RESEND_API_KEY` and `FROM_EMAIL` to send family invite emails through Resend.

Set `FIELD_ENCRYPTION_KEY` to encrypt secret custom fields. If it is missing, the app derives a key from `AUTH_SECRET`.

Profile photos and favorite item images are stored in the public Vercel Blob store `family-avatars`. Connecting that store to the Vercel project adds `BLOB_READ_WRITE_TOKEN` (and `BLOB_STORE_ID` when OIDC is used). Pull development values with `vercel env pull .env.local --yes` after the store is connected.

Secret unlock and Switch Member accept a 6-digit pincode. Pincode checks call `POST /api/auth/authenticate-pincode` with the stored OAuth access token. Settings can save the pincode with create or update pincode routes.

A parent can set a child's Modernize Utah password from the family member page. Family calls `POST /api/auth/set-password` with the parent access token and the child username. The password must be 12 to 128 characters. Child sign-in uses the parent email, child username, and that password.

A signed-in child can change their own username and password in Settings → Sign-in. Family calls `POST /api/auth/update-username` and `POST /api/auth/change-password` with the child's access token. The current password is required. A parent who is switched into the child cannot change those credentials from this form.

Set `CRON_SECRET` so `/api/cron/responsibility-reminders` can send due responsibility reminder emails. Opening Responsibilities also fires due reminders for the person responsible. The same secret authorizes `/api/cron/google-calendar-sync`, `/api/cron/google-tasks-sync`, and `/api/cron/canvas-sync`.

Set `APP_ADMIN_EMAILS` to a comma-separated list of Modernize Utah emails. Those accounts can open Settings → App and store encrypted Canvas school URLs and developer keys.

## Message attachments

Apply the `20261230060000_message_attachments` migration. People can attach up to five images or documents to a message, each up to 4 MB and 10 MB in total, using the paperclip, drag and drop, or paste. The accepted file types match the AI assistant's. Images are re-encoded, which removes location and other metadata. Documents are stored as uploaded.

Files are stored privately in the database. Only the uploader can open an unsent file, and only people who can see the conversation can open a sent one. Each person can keep 500 MB of message attachments. Uploads that are never sent expire after a day. Agent tools see the names of attached files but cannot upload or open them.

## AI assistant and MCP

Apply the `20261229220000_ai_agent_and_mcp_oauth` and `20261229231000_ai_openrouter` migrations. They seed a starter model catalog.

Set at least one of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, or `OPENROUTER_API_KEY`. `CHATGPT_API_KEY` also works for OpenAI, and `CLAUDE_API_KEY` also works for Anthropic. These keys are shared by everyone in the app. The assistant is hidden when no key is set. A model is offered only when it is enabled and its provider key is set. Recipe import, contact AI import, Know Me? decoys, and color suggestions use the same keys and enabled models.

OpenRouter model IDs use the `vendor/model` form, such as `mistralai/mistral-large-4-0`. Requests go only to hosts that offer zero data retention, do not collect data, and charge no more than twice the model's stored rates. A model with no such host fails when used.

App admins manage models in Settings → App. They can add and edit models, set rates by hand, and refresh models and rates.

`/api/cron/ai-model-rates` runs daily using `CRON_SECRET`. It asks every provider that has a key for its chat models and saves them in the `ai_provider_models` table. xAI and OpenRouter supply their own prices. OpenAI, Anthropic, and Google do not publish prices through their APIs, so their prices and any other missing details come from [models.dev](https://models.dev). The OpenRouter list holds only models with a zero-retention host that supports tools, priced from the cheapest such host. If a source fails, its saved models are kept.

Discovered models are not offered in chat automatically. To offer one, choose Add model and pick it from the provider list. The same job updates rates and limits on models already added. Missing or implausible values leave the previous rates in place, and a later refresh replaces rates that were entered by hand.

- `AI_DAILY_BUDGET_USD` caps estimated spend per person per UTC day. The default is 2.
- `AI_CHILD_DAILY_BUDGET_USD` is the cap for children. The default is 0.25.
- `AI_CHILD_MAX_INPUT_RATE` and `AI_CHILD_MAX_OUTPUT_RATE` cap the price per million tokens of models offered to children. The defaults are 1.5 and 5.

Also set a spending limit in each provider's console, because the in-app cap is an estimate.

### Color suggestions

Apply the `20261230040000_color_palettes` migration. Each person's palette in Profile → My Palette is private to them. Suggesting complementary colors uses the lowest-cost enabled model available to that person, retries once with a low-cost model from another provider, and counts toward the same daily budget. Children's notes and suggestions are screened. When no model is available, AI access is off, the budget is spent, or the call fails, suggestions come from color-wheel rules on the server.

### Attachments

Apply the `20261230020000_agent_attachments` migration. People can attach up to five images or documents to a message, each up to 4 MB and 10 MB in total. PDFs can have up to 50 pages. Files are stored privately in the database with the chat and are deleted with it. Each person can keep 200 MB of attachments. Uploads that are never sent expire after a day.

Images and PDFs go to the model directly. The server extracts the text from Word, Excel, PowerPoint, OpenDocument, RTF, and plain text files. When a chat has attachments and the chosen model cannot read both images and PDFs, the chat switches to an available model that can, preferring the same provider and then a default model. Grok models through xAI count as image-only, because xAI accepts PDFs only through stored uploads. OpenRouter PDFs go only to the chosen host. If no available model reads PDFs, the PDF's extracted text is sent instead. What each model accepts comes from the provider or models.dev and refreshes with the daily sync.

### Web search

The assistant can search the web and read public web pages and PDFs. No extra key is needed. Each search is a separate call that receives only the search query and uses the built-in web search of OpenAI, Anthropic, xAI, or OpenRouter. It runs on the lowest-cost enabled model from the chat's provider and retries once with another provider. Gemini is not used for search, because Google's grounding terms require showing results unchanged beside Google's search suggestions. Gemini chats search through another configured provider.

Searches count toward the daily budget, including each provider's search fee. One reply can run up to four searches and open four pages, or two of each for children. Queries containing IDs, credentials, card numbers, or contact details and home addresses seen in Family data are refused. The assistant opens only links the user wrote in the chat or links returned by a search. Once web content is in a chat, every change needs approval. These tools are available only in the app, not over MCP.

For children, both the query and the results are screened, and sources are shown without links. Set `AI_WEB_SEARCH=adults` to turn web lookup off for children, or `AI_WEB_SEARCH=off` to turn it off for everyone.

### Children

A person is treated as a child when they are a child member of any family, use a child sign-in, or have a birth date under 18. Children see only models marked for children. A separate call to the cheapest child-allowed model screens each message, attachment, and reply, and the chat is refused if that check fails. Parents can turn AI access off in Settings → Family. After three blocked messages in a day, parents get an email with no message content. Self-harm and abuse signals get a supportive reply and are not logged or reported.

Before launch, review each provider's current terms for use by minors, including any parental consent, disclosure, and zero-retention requirements. Gemini models start with child use off because the Gemini API terms bar apps likely to be accessed by people under 18. Confirm that Gemini can be offered at all in this app before setting `GEMINI_API_KEY`. OpenRouter models also start with child use off, because each model and host has its own terms. If Google Calendar or Google Tasks is enabled, also confirm that sending that data to AI providers meets Google's Limited Use requirements.

### MCP

The MCP server is at `${AUTH_URL}/mcp`. Outside clients discover OAuth through `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server`, register themselves, and send the user to `/oauth/authorize`. `AUTH_URL` must match the public origin. Access tokens last 15 minutes and work only on `/mcp`. Refresh tokens rotate and last 30 days. Users revoke API keys and connected agents in Settings → Workspace.

Tools live in `src/server/tools/`. Every `/api/v1` route must be mapped to a tool or listed in `EXCLUDED_ROUTES`, and a test enforces this. Guidance for agents is in [agent-rules.md](agent-rules.md).

## Extended family and addresses

Apply the `20261230080000_emergency_contacts_and_addresses`, `20261230090000_shared_addresses_and_alternate_contacts`, `20261230091000_addresses_insert_returning`, `20261230120000_extended_family_directory`, and `20261231060000_directory_related_through` migrations. Family owners and editors can add as many extended family people as needed on Extended Family, with optional details, including suffix and maiden name, and addresses. A directory person can be marked as the primary emergency contact, the secondary emergency contact, or an alternate. A family can have one primary, one secondary, and as many alternates as needed. Directory people can be invited to connect their household. Each person can be related to a family member, such as Jason's Niece, and optionally related through another relative, such as Sister. Members can keep several labeled addresses on Profile → Details, share one address with other members or directory people, and mark one address as primary.

## Family tree

Apply the `20261231120000_family_tree_link_subtype` migration. Family → Tree shows a portrait pedigree centered on a home person. Household parent, child, and spouse links are stored with imported GEDCOM links. Owners and editors can add a parent, spouse, child, or sibling from the tree. A partner or child of this household can join Members; everyone else is saved to Extended Family. People who are not yet linked appear in Unplaced until someone connects them.

## Contact import and export

Apply the `20261231000000_contact_import_export` migration. Family owners and editors get Import and Export on Members and Extended Family. Every source creates a draft that the editor reviews before anyone is saved. The review warns about possible duplicates, matched by email, phone, or name, both among saved people and within the import. The editor can skip a duplicate, add it anyway, or merge it field by field. People who manage their own account cannot be changed by a merge. People go to the extended family directory by default, or to the household as a spouse, partner, child, son, or daughter. One import saves up to 200 people, and uploads are limited to 4 MB.

- **Files.** vCard 2.1, 3.0, and 4.0, CSV, `.xlsx`, and GEDCOM 5.5.1 and 7. Exports are vCard 3.0, CSV, and GEDCOM 5.5.1. Any member can download their own card from their profile.
- **Drafts.** Drafts and form submissions are encrypted with `FIELD_ENCRYPTION_KEY` (or `AUTH_SECRET`). Drafts expire after 24 hours, and the daily `/api/cron/contact-drafts-cleanup` job removes them. It needs `CRON_SECRET`.
- **AI extraction.** Uses the same provider keys and enabled models as the assistant. `CONTACT_AI_DAILY_LIMIT` caps requests per family in 24 hours and defaults to 20. Extraction fills suffix, maiden name, related to, relationship, and related through when the source supports them, and may set gender from a name or other clear clues.
- **Phones.** The contact picker appears in browsers that support it, such as Chrome on Android. The installed app accepts shared `.vcf` files and text at `/api/contacts/share` where the browser supports share targets.
- **Self-entry links.** Editors create expiring links on the Import screen. Visitors fill in `/contact-form/:token`, and submissions wait for review.

### Google Contacts

In the Google Cloud project used for Calendar and Tasks, enable the People API and add the `https://www.googleapis.com/auth/contacts.readonly` scope to the consent screen. This scope is sensitive, so Google must verify it before public use. Add `${AUTH_URL}/api/integrations/google-contacts/callback` to the OAuth client. The import reuses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, so the option appears wherever those are set. Finish this setup before deploying.

### Microsoft contacts

In the Microsoft Entra admin center, register an app that supports accounts in any organizational directory and personal Microsoft accounts. Add a Web redirect URI of `${AUTH_URL}/api/integrations/microsoft-contacts/callback`, add the delegated Microsoft Graph `Contacts.Read` permission, and create a client secret. Set `MICROSOFT_CLIENT_ID` to the application (client) ID and `MICROSOFT_CLIENT_SECRET` to the secret value. The option is hidden until both are set.

Both providers are read once. The access token is discarded and nothing syncs.

## Important information

Apply the `20261230230000_member_info` migration, which depends on `20261230120000_extended_family_directory`. Members keep typed entries on Profile → Important Info. Family owners and editors manage custom types and share links on the family's Important Info page.

Set `MEMBER_INFO_ENCRYPTION_KEYS` before deploying. Production cannot read or save entries without it. Outside production, the app derives a development key from `AUTH_SECRET`.

```bash
echo "k1:$(openssl rand -base64 32)"
```

The value is a comma-separated list of `id:key` pairs. The first key encrypts new data and the others only decrypt. To rotate, put a new key in front, such as `k2:...,k1:...`. Keep old keys for as long as any stored data uses them, because data is re-encrypted only when an entry is saved again. Back up the keys somewhere separate from the database. Losing a key makes its data unreadable.

Names, descriptions, websites, contacts, values, and images are encrypted with AES-256-GCM and stored in the database. The type, version, visibility, and access flags stay readable so the database can enforce access. This protects a leaked database or backup. It does not protect against someone who also has the server's keys.

Fields marked secure need a pincode unlock and are never available to API keys, MCP, or the assistant. Signed-in emergency contacts see shared entries at `/shared`. Share links open at `/care/<token>`, last 7 days by default and 90 at most, and can be turned off at any time.

Built-in types live in `src/lib/member-info/global-types/`, one JSON file per type holding its versions in order. To change one, append a new version to the array and record its hash in `released.json`. Published versions must stay unchanged. `npx jest src/lib/member-info` checks the rules and prints the expected hash for a new version. To add a type, create a file and register it in `index.ts`.

Run the database tests against a migrated local database with:

```bash
MEMBER_INFO_TEST_DATABASE_URL="postgresql://USER:PASSWORD@127.0.0.1:5432/family" npm run test:db
```

## Games

Apply the `20261231150000_games_mindreader`, `20261231151000_mindreader_score_rls`, `20261231160000_know_me`, `20261231170000_fitword`, `20261231190000_mindreader_reveal`, and `20261231200000_know_me_decoy_source` migrations. Signed-in members open Games and Host a Mindreader, Know Me?, or Fitword lobby. Each game also has Join, which accepts the case-insensitive 4-letter code. Guests open `/games/join`, type that code, and join with a display name and no login. Each lobby also has a QR code for `/games/mindreader/[code]`, `/games/know-me/[code]`, or `/games/fitword/[code]`. The host starts the game once at least one other player has joined, up to ten players. Mindreader is three rounds of clue writing and guessing. Each player keeps one color for the whole game. Clues stay anonymous and appear in a shuffled order. The host can turn on a lobby setting so everyone sees the same result while the host moves from result to result. Know Me? is three rounds of personal questions: obscure answers with either generated decoys or player-written wrong answers, a host-chosen Round 2 format, and Who wrote it? Fitword is three rounds of adjective triples and fitting words, with anonymous voting and a host-chosen Round 3 variant. Finished games keep scores for signed-in members on Games, separately for each title. Guest scores stay with that game only.

Know Me? decoys use the same provider keys and enabled models as the assistant. The host chooses whether wrong answers are generated or written by the player. Generated decoys avoid distinctive words from the true answer and follow that player's capitalization, grammar, and prose. `KNOW_ME_AI_DAILY_LIMIT` caps generated decoy answers per game in 24 hours and defaults to 200. If the model is missing, over the cap, or fails, the game uses stored fallback decoys. Players keep in-progress answers in the browser until they send the whole round in one save.

## Notes

Apply the `20261231140000_personal_notes` migration. Each person keeps private markdown notes on Notes. The editor can insert images, which are re-encoded and stored privately in the database. Family members cannot see another person's notes unless they switch into that person. Existing workspace notes move onto the tenant owner's person. Notes tools need a signed-in user. Image upload and download stay in the app.

## Milestones

Apply the `20261231130000_milestones` migration. Members keep dated milestones on Profile → Milestones. Each one has a name, type, description, location, and date, and can include supporting documents and images. Parents can manage any of their children's milestones, including children who have claimed an account. Files stay private in the database and are opened only by people who can see the milestone.

## Interests

Apply the `20261230070000_interests` migration. Members can add Interested In and Not Interested In entries on Profile → Interested In, through the API, and with the `interests_create` MCP tool. Each entry has a name, a description, a level from 1 to 5, and the same visibility choices as favorites.

## Recipes

Apply the `20261229230000_recipes` migration. Manual recipe entry needs no other setup.

Recipe import from photos and web pages uses the same provider keys and enabled models as the assistant. App admins choose those models in Settings → App. Photo import needs an enabled model that can read images. Without a provider key, the import options are disabled.

- `RECIPE_DAILY_IMPORT_LIMIT` caps imports per family in any 24 hours. The default is 30.

Recipe photos use the same Vercel Blob store as profile photos. Photos uploaded for an import, and the main photo taken from an imported web page, are stored under `recipe-imports/` and expire after one day. Saving the recipe copies them to `recipes/`. Import tokens and photo upload links are signed with `AUTH_SECRET`, and upload links use `AUTH_URL` as their origin.

Children can import recipes only while their AI access is on, and imported text is screened before it is shown to them. A photo taken from a web page is screened too and left out if it does not pass.

## Push notifications

Members who install Family from Chrome or Android can turn on notifications for new messages, responsibility alerts, and meal requests. Generate a key pair with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`https://familyis.life` or a `mailto:` address). Add the same variables to Vercel production. Keep the keys stable, because changing them requires every device to reopen the app. Without these variables notifications stay hidden.

## Calendar

Apply the `20261230050000_manual_calendar_events` migration. Members can add events to My calendar or Family calendar in the app, through the API, and with the `calendar_event_create` MCP tool, with or without Google Calendar. A new event goes to Google only when a writable Google calendar is set up for that destination. Otherwise it is saved in Family, where it stays even if Google Calendar is connected later.

`GET /api/v1/families/:familyId/calendar/export` downloads an `.ics` file. Pass `eventId` for one event, `from` for one day, or `from` and `to` (both included, as YYYY-MM-DD) for a range. `timeZone` decides which day a timed event falls on and defaults to UTC. The `calendar_export` tool returns the same file.

## Google Calendar

Google Calendar is an optional Settings integration. Sign-in stays on Modernize Utah. Each member can connect their own Google account. The family owner chooses which writable Google calendar is the family calendar.

1. Create or choose a Google Cloud project and enable the Google Calendar API.
2. Configure the OAuth consent screen. Add authorized domains for local development and `familyis.life`. Set the home page to `https://familyis.life`, the privacy policy to `https://familyis.life/privacy`, and the terms of service to `https://familyis.life/terms`. Request these scopes:
   - `openid`
   - `email`
   - `profile`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
   - `https://www.googleapis.com/auth/calendar.events`
3. Create an OAuth 2.0 Web client. Register these redirect URIs:
   - `http://localhost:3000/api/integrations/google-calendar/callback` (or `${AUTH_URL}/api/integrations/google-calendar/callback` when the local origin differs)
   - `https://familyis.life/api/integrations/google-calendar/callback`
4. Keep the consent screen in Testing and add test Google accounts until Google verifies the app. Calendar scopes are sensitive.
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Push notifications need a public HTTPS webhook at `/api/integrations/google-calendar/webhook`. Local development syncs when Calendar opens, when a member taps Sync now, and when the cron job runs.

## Google Tasks

Google Tasks is an optional Settings integration. Each member can connect their own Google account. Lists such as groceries stay owned by that member and sync with Google Tasks. Every family member can see those lists.

1. Use the same Google Cloud project as Calendar, or create one, and enable the Google Tasks API.
2. Configure the OAuth consent screen. Add authorized domains for local development and `familyis.life`. Set the home page to `https://familyis.life`, the privacy policy to `https://familyis.life/privacy`, and the terms of service to `https://familyis.life/terms`. Request these scopes:
   - `openid`
   - `email`
   - `profile`
   - `https://www.googleapis.com/auth/tasks`
3. Create an OAuth 2.0 Web client, or add these redirect URIs to the existing client:
   - `http://localhost:3000/api/integrations/google-tasks/callback` (or `${AUTH_URL}/api/integrations/google-tasks/callback` when the local origin differs)
   - `https://familyis.life/api/integrations/google-tasks/callback`
4. Keep the consent screen in Testing and add test Google accounts until Google verifies the app. The Tasks scope is sensitive.
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Google Tasks does not offer push notifications. Local development syncs when Lists opens, when a member taps Sync now, and when the cron job runs.

## Canvas

Canvas is an optional Settings integration. Each member can connect their own school Canvas account. Students see their own due and upcoming work. Qualifying parents also see each child’s items. School calendar events appear on the main Calendar as read-only and never sync to Google Calendar.

1. Add AppAdmin emails to `APP_ADMIN_EMAILS`.
2. When a school issues a developer key, an AppAdmin saves the school Canvas URL, client ID, and client secret in Settings → App. Register these redirect URIs on the key:
   - `http://localhost:3000/api/integrations/canvas/callback` (or `${AUTH_URL}/api/integrations/canvas/callback` when the local origin differs)
   - `https://familyis.life/api/integrations/canvas/callback`
3. Ask the school admin to enable these read scopes:
   - `url:GET|/api/v1/users/self`
   - `url:GET|/api/v1/courses`
   - `url:GET|/api/v1/planner/items`
4. If no developer key is stored for that school, the member can paste a personal access token. Family stores the token for 30 days.
5. A member can also paste a personal Canvas calendar feed URL ending in `.ics`.

Canvas does not offer push notifications for this integration. Local development syncs when School or Calendar opens, when a member taps Sync now, and when the cron job runs.
