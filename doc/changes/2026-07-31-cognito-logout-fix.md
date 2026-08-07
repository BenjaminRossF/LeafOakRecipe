# Session Change Log — 2026-07-31 — Cognito Logout Fix

- **Date:** 2026-07-31
- **Session type:** Bug fix (OIDC logout flow)
- **Scope:** `src/app/app.config.ts`, `src/app/app.config.spec.ts`,
  `src/app/core/auth/auth.service.ts`, `src/app/core/auth/auth.service.spec.ts`,
  `package.json` (+ `pnpm-lock.yaml`)
- **Status:** Code fix implemented and committed (`2a9925d`); code-level tests
  passed. Live sign-out verification **BLOCKED** — pending registration of the
  no-slash sign-out URL `http://localhost:4200` in the Cognito console (only
  `http://localhost:4200/`, with trailing slash, is registered, per
  `backend-stack.ts:43`)

## Problem

Logout redirected to `https://oakrecipe.auth.us-east-1.amazoncognito.com/login?id_token_hint=...&post_logout_redirect_uri=...` and produced an error, instead of logging the user out and redirecting to the root endpoint.

## Root cause

`angular-auth-oidc-client` builds the end-session URL from the discovery doc's
`end_session_endpoint` (`.../logout`) and appends the OIDC-standard
`id_token_hint` + `post_logout_redirect_uri` params. Cognito's managed-login
`/logout` endpoint requires `client_id` + `logout_uri` (or `redirect_uri`);
without `client_id` it bounces the browser to `/login`.

## Changes

1. `src/app/app.config.ts` — extracted `authConfig: OpenIdConfiguration` and
   added `customParamsEndSessionRequest: { client_id, logout_uri }` sourced from
   `environment.cognito` (values NOT pre-encoded; the library encodes them).
2. `src/app/app.config.spec.ts` — regression spec for the end-session params.
3. `src/app/core/auth/auth.service.ts` — `logout()` now clears the stale
   `sessionStorage.authReturnPath` so the next login cannot bounce to an old deep link.
4. `package.json` / `pnpm-lock.yaml` — declared `angular-auth-oidc-client@21.0.2`
   (exact pin; was present only in `node_modules`).
5. `src/app/core/auth/auth.service.spec.ts` — regression test for the cleared return path.

## Verification

- `pnpm run test --watch=false` — all specs green (new `authConfig` + logout specs).
- `pnpm build` — production build passes; budgets unchanged.
- Live sign-out verification: **BLOCKED** — the sign-out URL used by the flow is
  `http://localhost:4200` (no trailing slash, per `environment.development.ts`),
  but the registered Cognito sign-out URL is `http://localhost:4200/` (with
  trailing slash, per `backend-stack.ts:43`). Live sign-out could not be verified
  until the no-slash URL is registered in the Cognito console.

## Files changed

| File                                     | Change                                                        |
| ---------------------------------------- | ------------------------------------------------------------- |
| `src/app/app.config.ts`                  | Extracted `authConfig`; added `customParamsEndSessionRequest` |
| `src/app/app.config.spec.ts`             | New — end-session param regression spec                       |
| `src/app/core/auth/auth.service.ts`      | `logout()` clears `authReturnPath`                            |
| `src/app/core/auth/auth.service.spec.ts` | New test for the cleared return path                          |
| `package.json` / `pnpm-lock.yaml`        | Declared `angular-auth-oidc-client@21.0.2`                    |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.
