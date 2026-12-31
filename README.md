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
| MCP client | `wak_` API key in `Authorization` or `X-Api-Key` | `/mcp` |

A signed-in person can issue a 15-minute JWT from the workspace. The first successful sign-in creates a personal tenant. Family owners and editors can create a Modernize Utah account for a child member. The child then signs in with Modernize Utah.

```bash
npx tsx scripts/create-api-key.ts <tenantId> [name]
```

## API and MCP

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| `GET` | `/api/v1/notes` | user-bound JWT or API key | `{ notes }` |
| `POST` | `/api/v1/notes` | user-bound JWT or API key | `{ note }` |
| `GET` | `/api/v1/notes/:id` | user-bound JWT or API key | `{ note }` |
| `PUT` | `/api/v1/notes/:id` | user-bound JWT or API key | `{ note }` |
| `DELETE` | `/api/v1/notes/:id` | user-bound JWT or API key | empty |
| MCP | `notes_list` | user-bound API key | `{ notes }` |
| MCP | `notes_get` | user-bound API key | `{ note }` |
| MCP | `notes_create` | user-bound API key | `{ note }` |
| MCP | `notes_update` | user-bound API key | `{ note }` |
| MCP | `notes_delete` | user-bound API key | deleted |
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
| MCP | `info_types_list` | user-bound API key | built-in and family information types |
| MCP | `info_type_get` | user-bound API key | one type's fields and choices |
| MCP | `info_type_schema` | user-bound API key | JSON Schema and versioning rules for type definitions |
| MCP | `info_type_draft` | user-bound API key | validate a proposed type and return its JSON without saving |
| MCP | `info_type_create` | user-bound API key | create a family type |
| MCP | `info_type_version_create` | user-bound API key | publish the next version of a family type |
| MCP | `info_entries_list` | user-bound API key | visible important information for a person; secure values never returned |
| MCP | `info_entry_get` | user-bound API key | one entry |
| MCP | `info_entry_create` | user-bound API key | add an entry |
| MCP | `info_entry_update` | user-bound API key | change an entry or move it to a newer version |
| MCP | `info_entry_delete` | user-bound API key | permanently delete an entry |
| MCP | `recipes_list` | user-bound API key | family recipes and recipes shared by extended family |
| MCP | `recipes_get` | user-bound API key | one recipe, optionally scaled to a number of servings |
| MCP | `recipes_import_preview` | user-bound API key | read a recipe from a public URL or photos without saving it |
| MCP | `recipes_photo_upload_link` | user-bound API key | 30-minute link where the user uploads recipe photos |
| MCP | `recipes_create` | user-bound API key | save a reviewed recipe; requires `confirmed: true` |
| MCP | `contacts_import_preview` | user-bound API key | draft of people to import, with possible duplicates; saves nothing to the family |
| MCP | `contacts_import_confirm` | user-bound API key | save chosen people from a draft |
| MCP | `contacts_export` | user-bound API key | vCard, CSV, or GEDCOM file contents |
| `GET` | `/contact-form/:token` | self-entry link | form where a relative submits their own contact details |
| `GET` | `/care/:token` | share link | read-only shared important information |
| `GET` | `/p/:slug` | none | public profile page |
| `GET` | `/api/public/profiles/:slug` | none | public non-secret fields and favorites |

Favorites tools return plain content because favorites have no secret option. They change only the favorites of the person the API key belongs to. To manage a child's favorites, use an API key issued for that child.

Interest tools work the same way. `interests_create` takes `kind` (`interested` or `not_interested`), `name`, `description`, and `level` from 1 to 5. For Interested In, 1 is sometimes enjoy and 5 is might want to major in. For Not Interested In, 1 is can handle and 5 is loath. They change only the lists of the person the API key belongs to.

Important information tools manage typed records such as insurance, school, and medications. Built-in types are JSON definitions in `src/lib/member-info/global-types/`, and families can add their own. `info_type_draft` returns validated type JSON without saving it, and `info_type_create` saves it. Secure field values, images, and share links are available only in the app. Production requires `MEMBER_INFO_ENCRYPTION_KEYS`; see [docs/setup.md](docs/setup.md#important-information).

Recipe import takes two steps. `recipes_import_preview` accepts a page URL, photos as https URLs or base64 data, or the `uploadId` from `recipes_photo_upload_link`, and returns the extracted fields with a `sourceToken`. The assistant shows those fields to the user, then calls `recipes_create` with the reviewed fields, the same `sourceToken`, and `confirmed: true`. The token keeps the original link or photos with the recipe for up to 12 hours. For a page URL, the preview also returns the page's main photo as `imageUrl`, and saving with the token makes it the recipe's photo unless `skipImportedImage` is `true`. Children's accounts can list, read, and create recipes but cannot import them through MCP.

Family owners and editors can import contacts from vCard, CSV, Excel, GEDCOM, AI extraction, phone contacts, Google, Microsoft, and self-entry links, and export them as vCard, CSV, or GEDCOM. `contacts_import_preview` accepts structured people or file text and returns an `importId`. `contacts_import_confirm` saves the chosen people, by default into the extended family directory. See [docs/setup.md](docs/setup.md#contact-import-and-export).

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
| `npm run test:db` | Important information and add-member tests against the local database in `MEMBER_INFO_TEST_DATABASE_URL` |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:seed` | Insert the demo tenant |
