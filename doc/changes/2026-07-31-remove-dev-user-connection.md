# Session Change Log — 2026-07-31 — Remove Dev User Connection (X-Dev-UserId)

- **Date:** 2026-07-31
- **Session type:** Cleanup + CORS fix (removal of a dev-only mechanism, no new features)
- **Scope:** `src/app/app.config.ts`, `src/app/core/auth/dev-user.interceptor.ts` (+ spec), documentation
- **Status:** Complete — Tasks 1-2 implemented and reviewed; server-side CORS evidence verified; user confirmed the app works in a real browser

## Problem

The development-only `devUserInterceptor` attached an `X-Dev-UserId` header to API requests from local builds. The deployed API Gateway CORS preflight allowlist does **not** include that header (`Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token`), so every dev request failed the CORS preflight. The backend (`TrunkOakRecipe`) already supported the header; the original plan was a backend allowlist fix, but the frontend fix is strictly better: remove the non-standard header entirely.

## Root cause

The frontend sent a non-standard header (`X-Dev-UserId`) that the deployed API Gateway `defaultCorsPreflightOptions.allowHeaders` does not allow. Browsers enforce the allowlist on the preflight response, so dev API calls were blocked with CORS errors.

## Changes

### 1. `src/app/app.config.ts` — unregistered `devUserInterceptor`

Removed the `devUserInterceptor` import and its entry in the interceptor array:

```typescript
// Before:
provideHttpClient(withInterceptors([authInterceptor, devUserInterceptor])),
// After:
provideHttpClient(withInterceptors([authInterceptor])),
```

`authInterceptor` (Bearer token) is now the **only** HTTP interceptor. The `environment` import is retained (still consumed by `provideAuth`).

### 2. Deleted the interceptor and its spec

- `src/app/core/auth/dev-user.interceptor.ts`
- `src/app/core/auth/dev-user.interceptor.spec.ts`

`grep` over `src/` for `devUserInterceptor` / `dev-user.interceptor` / `X-Dev-UserId` / `local-test-user` / `devUserId` yields **zero matches**.

## Behavioral shift

- Dev requests now authenticate as the **real Cognito user's `sub`** — the same `Authorization: Bearer <id_token>` flow as production.
- The `localStorage.devUserId` key is **no longer read** (developers may clear any stale key).
- Recipes previously created under `local-test-user` / a custom `devUserId` will **no longer appear** for the real user — an empty dev list is expected, not a regression.

## Verification

| Check                                                                                                                   | Result                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                                                                             | 41/41 passing across 12 files (baseline 42/13; the deleted spec contained exactly 1 test) — pristine output                                                                                     |
| `pnpm build`                                                                                                            | SUCCESS — initial chunk 404.85 kB raw, under the 500 kB warning budget                                                                                                                          |
| `grep` over `src/`                                                                                                      | Zero residual references                                                                                                                                                                        |
| OPTIONS preflight (simulated browser, `Origin: http://localhost:4200`, `Access-Control-Request-Headers: authorization`) | 204; `access-control-allow-origin: *`; allow-headers `Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token` (includes `authorization` + `content-type`, **no** `x-dev-user-id`) |
| Unauthenticated `GET /recipes` (`Authorization: Bearer invalid`)                                                        | 401 `{"message":"Unauthorized"}` with CORS headers — not `net::ERR_FAILED`                                                                                                                      |
| Real browser (user)                                                                                                     | Confirmed working                                                                                                                                                                               |

## Documentation updates (this follow-up)

Per the plan (Task 3), documentation was updated in this follow-up session:

- `AGENTS.md` — removed the obsolete "Known dev limitation" paragraph.
- `doc/api-reference.md` — removed the `X-Dev-UserId` header section, the CORS "Known gap" note, the interceptor registration snippet, and the Local Development code block; the Local Development section now states that dev requests use the real Cognito user.
- `doc/architecture.md` — removed `devUserInterceptor` from the dependency graph, the Core layer request-flow box, and the layer-responsibilities table (`localStorage` dependency removed too — no production consumer remains).
- `doc/changes/2026-07-31-oidc-login-fix.md` — the deferred "Dev CORS" follow-up is now marked **resolved** (frontend fix chosen over backend allowlist fix).
- `doc/changes/2026-07-28-backend-integration.md` — annotated as historical; the interceptor's creation bullets point to this removal entry.

## Files changed (frontend)

| File                                             | Change                                            |
| ------------------------------------------------ | ------------------------------------------------- |
| `src/app/app.config.ts`                          | Removed `devUserInterceptor` import + array entry |
| `src/app/core/auth/dev-user.interceptor.ts`      | **Deleted**                                       |
| `src/app/core/auth/dev-user.interceptor.spec.ts` | **Deleted**                                       |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.
