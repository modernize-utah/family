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

`/api/v1` accepts a JWT or a `wak_` API key. `/mcp` accepts the API key only.

Set `RESEND_API_KEY` and `FROM_EMAIL` to send family invite emails through Resend.

Set `FIELD_ENCRYPTION_KEY` to encrypt secret custom fields. If it is missing, the app derives a key from `AUTH_SECRET`.

Profile photos and favorite item images are stored in the public Vercel Blob store `family-avatars`. Connecting that store to the Vercel project adds `BLOB_READ_WRITE_TOKEN` (and `BLOB_STORE_ID` when OIDC is used). Pull development values with `vercel env pull .env.local --yes` after the store is connected.

Secret unlock and Switch Member accept a 6-digit pincode. Pincode checks call `POST /api/auth/authenticate-pincode` with the stored OAuth access token. Settings can save the pincode with create or update pincode routes.

A parent can set a child's Modernize Utah password from the family member page. Family calls `POST /api/auth/set-password` with the parent access token and the child username. The password must be 12 to 128 characters. Child sign-in uses the parent email, child username, and that password.

A signed-in child can change their own username and password in Settings → Sign-in. Family calls `POST /api/auth/update-username` and `POST /api/auth/change-password` with the child's access token. The current password is required. A parent who is switched into the child cannot change those credentials from this form.

Set `CRON_SECRET` so `/api/cron/responsibility-reminders` can send due responsibility reminder emails. Opening Responsibilities also fires due reminders for the person responsible. The same secret authorizes `/api/cron/google-calendar-sync`, `/api/cron/google-tasks-sync`, and `/api/cron/canvas-sync`.

Set `APP_ADMIN_EMAILS` to a comma-separated list of Modernize Utah emails. Those accounts can open Settings → App and store encrypted Canvas school URLs and developer keys.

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
