# Family

Modernize Utah app boilerplate. People sign in with [mu-auth](https://mu-auth.org). Machines call the notes API with a JWT or an API key. The MCP server exposes the same tools and accepts an API key only.

## Stack

- Next.js 16.5.3 App Router on Vercel
- Prisma 7 with PostgreSQL
- Tailwind CSS, shadcn/ui, and React Icons
- Auth.js sessions after Modernize Utah OAuth
- Hono at `/api/v1` and MCP at `/mcp`

Prisma 8 is current, and this template stays on Prisma 7 because the shared tenant filter uses `$extends` and Auth.js still expects the Prisma 7 client.

## Start here

```bash
npm install
cp .env.example .env.local
npm test
npm run dev
```

The public home page renders without credentials. Sign-in, the workspace, the API, and MCP start working after Postgres and the Modernize Utah client are set.

## Setup

1. Create a Prisma Postgres database and put the pooled URL in `DATABASE_URL`. Put the direct URL in `DATABASE_URL_UNPOOLED` when you have one.
2. Generate `AUTH_SECRET` with `npx auth secret`.
3. Register an application at [mu-auth.org](https://mu-auth.org). Save `http://localhost:3000/api/v1/auth/callback` as a callback. Production uses `https://familyis.life/api/v1/auth/callback`. Put the client id and secret in `MU_AUTH_CLIENT_ID` and `MU_AUTH_SECRET`.
4. Apply the schema and seed the demo tenant:

```bash
npm run db:migrate
npm run db:seed
```

## Auth

| Caller | Credential | Surface |
| --- | --- | --- |
| Person in the browser | Modernize Utah sign-in, then an Auth.js session cookie | `/families`, `/workspace`, `/api/bff` |
| HTTP client | `Authorization: Bearer <jwt>` or a `wak_` API key | `/api/v1` |
| MCP client | `wak_` API key in `Authorization` or `X-Api-Key` | `/mcp` |

A signed-in person can issue a 15-minute JWT from the workspace. The first successful sign-in creates a personal tenant. Family owners and editors can create a Modernize Utah account for a child member. The child then signs in with Modernize Utah.

```bash
npx tsx scripts/create-api-key.ts <tenantId> [name]
```

## API and MCP

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| `GET` | `/api/v1/notes` | JWT or API key | `{ notes }` |
| `POST` | `/api/v1/notes` | JWT or API key | `{ note }` |
| MCP | `notes_list` | API key | `{ notes }` |
| MCP | `notes_create` | API key | `{ note }` |
| MCP | `profile_get` | user-bound API key | tokenized custom fields; secrets never returned |
| MCP | `profile_interpolate` | user-bound API key | non-secret token values only |
| `GET` | `/p/:slug` | none | public profile page |
| `GET` | `/api/public/profiles/:slug` | none | public non-secret fields |

```json
{
  "mcpServers": {
    "family": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer wak_…"
      }
    }
  }
}
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm run build` | Generate Prisma Client and build Next.js. Production Vercel builds also run `prisma migrate deploy`. |
| `npm test` | Jest |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:seed` | Insert the demo tenant |
