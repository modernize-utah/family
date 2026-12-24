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
