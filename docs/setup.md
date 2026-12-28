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

Secret unlock and Switch Member accept a 6-digit pincode or the intended person's Modernize Utah password. Password checks call `POST /api/auth/check-password` with the stored OAuth access token. Pincode checks call `POST /api/auth/authenticate-pincode`. Settings can change the current member password with `POST /api/auth/change-password` and the pincode with create or update pincode routes. The password must be 12 to 128 characters.

Set `CRON_SECRET` so `/api/cron/responsibility-reminders` can send due responsibility reminder emails. Opening Responsibilities also fires due reminders for the person responsible.
