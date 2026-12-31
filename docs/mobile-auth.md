# Mobile sign-in

Both mobile apps sign people in through the system browser using OAuth 2.0 authorization codes with PKCE (S256). The existing mu-auth sign-in handles parents and children, including Google and passkeys. `MU_AUTH_SECRET` stays on the server.

## Flow

1. The app creates a PKCE verifier, a challenge, and a `state` value with `startSignIn` from `packages/mobile-auth`.
2. The app opens `/oauth/mobile` in the system browser. Signed-out visitors go through `/sign-in` first.
3. The person confirms "Continue as ..." or switches accounts. The page posts the answer to `/api/mobile/authorize`.
4. The server redirects to the app with a one-time `code`, the original `state`, and `iss`. Cancelling returns `error=access_denied`.
5. `finishSignIn` checks the callback. The app then exchanges the code and verifier.

The app always signs in as the account owner, even when the browser is acting as another family member. Eligibility is independent of MCP consent, so a child whose parent turned off AI can still sign in.

## Clients and endpoints

| Client ID | App | Exchange | Result |
| --- | --- | --- | --- |
| `family-capacitor` | Capacitor wrapper | `POST /api/mobile/session` with JSON `{ code, verifier, redirectUri }` | 30-day Auth.js session cookie |
| `family-expo` | Expo app | `POST /api/mobile/token` with form fields | Access and refresh tokens |

Only these two client IDs are accepted. Dynamically registered MCP clients cannot use this flow, and a code works only for the client that requested it.

- `POST /api/mobile/authorize` requires a browser session and a same-origin request.
- `POST /api/mobile/session` is called from inside the wrapper's web view and requires a same-origin request.
- `POST /api/mobile/token` accepts `grant_type=authorization_code` (`client_id`, `code`, `code_verifier`, `redirect_uri`) and `grant_type=refresh_token` (`client_id`, `refresh_token`).
- `POST /api/mobile/revoke` accepts an access or refresh `token` and deletes the session.

## Lifetimes

- Authorization codes last 60 seconds and work once. A failed exchange also consumes the code.
- Access tokens last 15 minutes. Their audience is `<issuer>#mobile`, so they do not work on `/mcp`, and MCP and workspace tokens do not work as mobile tokens.
- Refresh tokens last 30 days and rotate on every use. The database stores only their SHA-256 hashes.
- Retrying the previous refresh token within 30 seconds returns the same new token, which covers dropped connections. Any later reuse deletes the session.
- Every request checks that the session still exists, so revocation takes effect immediately. Deleting a session also deletes its push devices.

The Expo app keeps the access token in memory and the refresh token in `expo-secure-store`. `createTokenSession` runs one refresh at a time.

## What a mobile token can reach

`authenticateProduction` turns a mobile token into an actor with `method: "mobile"` and a `mobileSessionId`. A request that carries a bearer token or `X-Api-Key` never falls back to a cookie.

- `/api/v1` accepts mobile tokens. Checks that require `method === "session"`, such as member switching, secret fields, API keys, and connecting integrations, stay closed.
- `/api/agent`, `/api/agent/chat`, and `/api/agent/conversations` opt in through `withAgentUser`. Routes guarded by `withAgentSession` remain browser-only.
- `/api/mobile/push` and `/api/mobile/push/test` manage notifications for the calling session.

Review a session-only feature before opening it to mobile tokens.

## Redirects

- `https://<origin>/mobile/auth/callback` is the verified link for release builds (Universal Links on iOS, App Links on Android). It is accepted when the server origin uses https.
- `life.familyis.app://auth/callback` is the custom scheme used by default, for local development, and on iOS before 17.4. Set `MOBILE_ALLOW_CUSTOM_SCHEME=false` to turn it off. That locks out iOS versions before 17.4 and any build without verified links.

The issuer comes from `AUTH_URL` (or `NEXT_PUBLIC_APP_URL`). The origin built into the app must match it exactly, because the app compares it with `iss`.

## Server settings

Mobile sign-in needs `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, and the migrations applied. See [mobile-builds.md](mobile-builds.md) for verified links and push settings.
