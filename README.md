# Family

Modernize Utah app boilerplate. People sign in with [mu-auth](https://mu-auth.org). Machines call the notes API with a JWT or an API key. The MCP server exposes the same tools and accepts an API key, a JWT, or an OAuth access token.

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
| Expo app | Mobile access token, see [docs/mobile-auth.md](docs/mobile-auth.md) | `/api/v1`, assistant routes |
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
| MCP | `favorites_people` | user-bound API key | caller and linked family members with `personId` |
| MCP | `favorites_list` | user-bound API key | visible favorites for a person, filterable by status and text |
| MCP | `favorites_get` | user-bound API key | one favorite with items, links, images, and preference |
| MCP | `favorites_create` | user-bound API key | create a favorite on the caller's profile |
| MCP | `favorites_update` | user-bound API key | change a favorite; provided lists replace existing ones |
| MCP | `favorites_add_item` | user-bound API key | add one liked or disliked item |
| MCP | `favorites_update_item` | user-bound API key | edit, reorder, or switch one item |
| MCP | `favorites_remove_item` | user-bound API key | remove one item |
| MCP | `favorites_retire` | user-bound API key | mark a favorite as retired |
| MCP | `favorites_restore` | user-bound API key | make a retired favorite active |
| MCP | `favorites_delete` | user-bound API key | permanently delete a favorite |
| MCP | `favorites_set_item_image` | user-bound API key | attach an image from an https URL or base64 data |
| MCP | `favorites_remove_item_image` | user-bound API key | remove an item's image |
| MCP | `interests_list` | user-bound API key | visible Interested In and Not Interested In entries |
| MCP | `interests_get` | user-bound API key | one interest entry |
| MCP | `interests_create` | user-bound API key | create an Interested In or Not Interested In entry |
| MCP | `interests_update` | user-bound API key | change an interest entry |
| MCP | `interests_delete` | user-bound API key | permanently delete an interest entry |
| MCP | `recipes_list` | user-bound API key | family recipes and recipes shared by extended family |
| MCP | `recipes_get` | user-bound API key | one recipe, optionally scaled to a number of servings |
| MCP | `recipes_import_preview` | user-bound API key | read a recipe from a public URL or photos without saving it |
| MCP | `recipes_photo_upload_link` | user-bound API key | 30-minute link where the user uploads recipe photos |
| MCP | `recipes_create` | user-bound API key | save a reviewed recipe; requires `confirmed: true` |
| `GET` | `/p/:slug` | none | public profile page |
| `GET` | `/api/public/profiles/:slug` | none | public non-secret fields and favorites |

Favorites tools return plain content because favorites have no secret option. They change only the favorites of the person the API key belongs to. To manage a child's favorites, use an API key issued for that child.

Interest tools work the same way. `interests_create` takes `kind` (`interested` or `not_interested`), `name`, `description`, and `level` from 1 to 5. For Interested In, 1 is sometimes enjoy and 5 is might want to major in. For Not Interested In, 1 is can handle and 5 is loath. They change only the lists of the person the API key belongs to.

Recipe import takes two steps. `recipes_import_preview` accepts a page URL, photos as https URLs or base64 data, or the `uploadId` from `recipes_photo_upload_link`, and returns the extracted fields with a `sourceToken`. The assistant shows those fields to the user, then calls `recipes_create` with the reviewed fields, the same `sourceToken`, and `confirmed: true`. The token keeps the original link or photos with the recipe for up to 12 hours. For a page URL, the preview also returns the page's main photo as `imageUrl`, and saving with the token makes it the recipe's photo unless `skipImportedImage` is `true`. Children's accounts can list, read, and create recipes but cannot import them through MCP.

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

## Mobile apps

The Next.js app stays at the repository root. `packages/core` holds shared types, the API client, and React Query hooks, and `packages/mobile-auth` holds the client side of mobile sign-in. `npm install` at the root links both packages.

The apps in `apps/capacitor` and `apps/mobile` install separately, so web installs and Vercel builds skip their dependencies.

```bash
npm run mobile:install
npm run capacitor sync
npm run mobile start
```

Read [docs/mobile-builds.md](docs/mobile-builds.md) to build and distribute the apps and [docs/mobile-auth.md](docs/mobile-auth.md) for how sign-in works.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm run build` | Generate Prisma Client and build Next.js. Production Vercel builds also run `prisma migrate deploy`. |
| `npm test` | Jest |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:seed` | Insert the demo tenant |
| `npm run mobile:install` | Install dependencies for both mobile apps |
| `npm run capacitor <script>` | Run a script in `apps/capacitor` |
| `npm run mobile <script>` | Run a script in `apps/mobile` |
| `npm run mobile:check` | Typecheck both mobile apps |
