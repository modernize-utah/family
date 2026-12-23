# Setup

Node.js 24 or newer is required.

```bash
npm install
cp .env.example .env.local
npm test
npm run dev
```

Register `http://localhost:3000/api/auth/callback/mu-auth` on the Modernize Utah account. The host must be an approved domain.

`/api/v1` accepts a JWT or a `wak_` API key. `/mcp` accepts the API key only.
