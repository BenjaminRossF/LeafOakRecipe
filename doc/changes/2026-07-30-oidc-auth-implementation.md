# Session Change Log — OIDC Auth Implementation & Documentation Alignment

**Date:** 2026-07-30
**Session type:** Documentation update — aligning docs with `angular-auth-oidc-client` implementation
**Scope:** Auth flow documentation, routing docs, agent guide, README

---

## Context

The authentication implementation pivoted from the original plan (manual OAuth 2.0 PKCE with `fetch()` + Web Crypto) to using the **`angular-auth-oidc-client`** library for OIDC/OAuth2 with Cognito Hosted UI. The documentation still described the old approach.

The actual auth flow is: **App page → AuthService.login() → oidcSecurityService.authorize() → Cognito Hosted UI → redirect back to app → OIDC library handles callback → AuthService signals update.** There is no dedicated `/login` or `/callback` route — the library handles the redirect transparently.

## Changes Made

### `doc/architecture.md`

| Section          | Change                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Component tree   | Removed `<app-login />` and `<app-callback />` entries; updated `<app-auth-controls />` and `<app-signup />` descriptions to reflect OIDC inline flow |
| Dependency graph | Updated AuthService to "wraps angular-auth-oidc-client"; added `provideAuth({ config })` to app.config.ts entry                                       |
| OAuth data flow  | Replaced manual PKCE flow diagram with OIDC library flow (delegates to `OidcSecurityService` for token exchange, session check, and logout)           |
| Routing table    | Removed `/login`, `/callback`, `/login/custom` routes; added note explaining no auth routes needed — OIDC handles inline                              |
| Layers table     | Updated `core/auth` entry: depends on `angular-auth-oidc-client` instead of Web Crypto                                                                |

### `doc/features/lazy-routing.md`

- Added missing routes: `recipes/new`, `signup`
- Added auth note explaining no `/login` or `/callback` routes
- Updated production chunk graph with `recipe-new` and `signup` lazy chunks

### `README.md`

- Updated project description from "mock API layer" to "HTTP API layer backed by AWS serverless"
- Updated architecture diagram to show current folder structure (auth, signup, shared components)
- Key tech choices: added `angular-auth-oidc-client`, removed mock API references
- Added Status section listing implemented/in-progress features

### `AGENTS.md`

- Updated project description to include OIDC auth and AWS serverless
- Added **Authentication** section documenting the `angular-auth-oidc-client` flow
- Updated folder layout to match current structure (auth, signup, shared components)
- Added `AuthService` signals to reactive state section

### `README.md`

- Updated README description to use "angular-auth-oidc-client" and "OIDC authentication"
- Updated stack list
- Added "Status" section

## Files Changed

| File                                                 | Change                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| `doc/architecture.md`                                | Auth flow, component tree, routing, dependency graph, layers table |
| `doc/features/lazy-routing.md`                       | Route table, chunk graph, auth note                                |
| `README.md`                                          | Description, architecture, tech choices, status                    |
| `AGENTS.md`                                          | Project description, folder layout, auth section, reactive state   |
| `doc/changes/2026-07-30-oidc-auth-implementation.md` | **NEW** — this file                                                |

## Not Yet Documented (Known Gaps)

- User profile detection from Cognito (`userData.sub`) — partially implemented but `userId` signal usage is not fully wired
- Auth guard (`canActivate`) — not yet implemented; all routes are currently public
- OIDC callback handling — the library handles it transparently; no custom code needed

## Pending Documentation Work

- `doc/api-reference.md` — the auth section (Section 3) still describes Amplify-based auth and manual PKCE. Needs alignment with `angular-auth-oidc-client` approach.
- `doc/plan.md` — the secure auth implementation plan is superseded; keeping as historical record
