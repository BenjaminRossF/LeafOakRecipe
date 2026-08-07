# Session Change Log — 2026-08-05 — Route Behavior Updates

- **Date:** 2026-08-05
- **Session type:** Route/behavior hardening (authenticated detail read + 401 refresh fix, token-presence gate, 403→404 alignment, `emailVerified` on `User`)
- **Scope:** `src/app/core/auth/auth.service.ts` (+ spec), `src/app/core/models/user.ts`,
  `src/app/core/api/http-recipe-api.ts`, `src/app/core/api/http-user-api.ts`,
  `src/app/features/recipes/recipe-detail/` (`recipe-detail.ts`, `recipe-detail.html`,
  `recipe-detail.spec.ts`), docs (`doc/architecture.md`, `doc/features/reactive-state.md`, `AGENTS.md`)
- **Status:** Code complete and reviewed (Approved). Automated suite green
  (`pnpm run test --watch=false` → 78/78), production build within budgets
  (initial total 430.81 kB < 500 kB warn).

## Per-route verdicts

| Route                 | Verdict                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /users`         | Model-only — `User.emailVerified?: boolean` added (present after Cognito email confirmation); no client behavior change                                                                                                                                                                                                                                                                                               |
| `GET /users/{id}`     | Model-only — same `emailVerified?` model addition; endpoint stays public per `doc/api-reference.md`                                                                                                                                                                                                                                                                                                                   |
| `POST /recipes`       | No change — create-stub guard untouched                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /recipes`        | No change — cursor-based list untouched                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /recipes/{id}`   | **Authenticated read path** — `HttpRecipeApi` now 401-retries once after `AuthService.refreshToken()`; a 401 that survives refresh redirects the detail component to login exactly once (`loginRedirected` guard) so `authReturnPath` restores the deep link; a 404 (owner-scoped miss) renders the not-found UI and the title effect distinguishes 404 ("Recipe not found") from other errors ("Recipe unavailable") |
| `PATCH /recipes/{id}` | **403 branch removed** — the backend never emits 403 (cross-user access is 404 via the DynamoDB key shape, per `doc/api-reference.md` §PATCH); the 404 branch ("This recipe no longer exists" + navigate `/recipes`, no retry) is unchanged and now also covers the ownership case                                                                                                                                    |

## AuthService.refreshToken() cached-token fix (AWS review findings)

1. **Cached-token fix:** `refreshToken()` no longer trusts a re-read of unchanged
   storage. It records the token that was just rejected by the API (401), then
   only accepts a token that **differs from the rejected one**, polling up to ~1 s
   (`TOKEN_RENEW_POLL_INTERVAL_MS = 250` × `TOKEN_RENEW_POLL_ATTEMPTS = 4`) for it
   to land. On success the freshly cached token feeds the interceptor's Bearer
   header on the retried request.
2. **Silent-renew no-op guard:** with `silentRenew: true` + `useRefreshToken: true`
   the library runs its own background renew; while it is in flight
   `forceRefreshSession()` short-circuits (`startRefreshSession`) and the result
   merely re-reads the same storage — never trust that as a refresh.
3. **Public-events deferral:** `PublicEventsService` events (`EventTypes.SilentRenewStarted` /
   `SilentRenewFailed` / `NewAuthenticationResult`, subscribed once from the
   `AuthService` constructor — the events observable is a hot `ReplaySubject(1)`,
   so only the most recent event is replayed to late subscribers) distinguish
   "renew in flight" from "session dead". While a renew is in flight the failure
   is deferred (bounded ~2 s, `TOKEN_RENEW_DEFER_MS`); `SilentRenewFailed` or the
   defer window ending clears `cachedToken`/`isAuthenticated`/`userId` and forces
   re-login. This prevents spurious logout mid-renew. `readTokenFromLibrary()` is
   never-rejecting (a getter failure yields null) so `refreshToken()` keeps its
   never-reject `Promise<boolean>` contract.

## checkSession() token-presence gate (round-2 Angular/Architecture finding)

`checkAuth` may report `isAuthenticated: true` while returning no tokens (a
degenerate state). Both the `isAuthenticated` signal and the `userId` /
`authReturnPath` block are now gated on `isAuthenticated && cachedToken !== null`
— a token-less "authenticated" result must not leave `userId` set, because
`isOwner()` reads `auth.userId()` and would render edit affordances that 401-fail
without a Bearer header.

## Tests added/removed

- `src/app/core/auth/auth.service.spec.ts` — `PublicEventsService` mock added
  (`createPublicEventsMock`); the two refreshToken tests were reworked
  (renamed) and **nine new tests** added:
  - token-presence gate (authenticated without tokens → not authenticated, no `userId`);
  - refresh resolves `true` **and caches** the refreshed token;
  - refresh resolves `false` **and clears** `cachedToken`/`isAuthenticated`/`userId`;
  - catches a renewed token that lands during the poll window;
  - does not cache a stale token when no refresh actually occurred (no-op guard);
  - waits out an in-flight silent renew instead of declaring the session dead;
  - declares the session dead after an in-flight silent renew fails (`SilentRenewFailed`);
  - defers the failure when `forceRefreshSession` throws during an in-flight renew;
  - resolves `false` without throwing when a token getter rejects (never-rejecting `readTokenFromLibrary()`).
- `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` — the detail
  spec grew from 26 to 27 tests across Tasks 3-4 (+2 read-path tests in Task 3 —
  "redirects to login exactly once when the recipe fetch is unauthorized" and
  "shows the not-found state when the recipe fetch returns 404" — and −1 obsolete
  403 test in Task 4). The 403 failure-semantics path was removed from the
  save-path tests (no 403 branch remains in `doSave`); the current tree holds 27
  test declarations.

## Doc updates in this session

- `doc/architecture.md` — removed the `403 → close editor (read-only)` row from the
  saveQueue legend; replaced the OIDC "On 401 from any API call" block with the
  `AuthService.refreshToken()` flow (cached-token poll + event-gated defer);
  appended the token-presence-gate note to the `checkSession` block; added
  `emailVerified?` to the `User` key type.
- `doc/features/reactive-state.md` — removed the 403 row from the failure-semantics
  table and amended the `other (incl. 401)` row (401 retried once by the API layer);
  fixed the section intro; replaced the title-effect snippet (404 vs other-error
  titles); retitled `## Effect usage (document titles only)` to
  `## Effect usage (side effects only)`; added the 401→login effect description;
  reconciled the `effect()`-claim intro and state-model comment; added a new
  **`## Auth state`** section describing the `checkSession` token-presence gate,
  the 401 retry contract, the `refreshToken()` no-op guard, and the event-gated
  defer.
- `AGENTS.md` — widened the `effect()` bullet to `(document title updates, route-param reset, 401→login redirect)`.

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.

## Post-review test hardening (2026-08-05)

- `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` — grew from 27 to
  30 test declarations (production code untouched):
  - the 404 test now also asserts `recipeResource.error()` is an
    `ApiErrorResponse`, pinning the pantry card to the `isNotFoundError` error
    branch (`recipe-detail.html:17-27`) rather than the no-data fallback
    (`recipe-detail.html:38-48`), which renders the same heading and cannot be
    told apart by text alone;
  - two new `document.title` assertions: "Recipe not found · LeafOak" (404) and
    "Recipe unavailable · LeafOak" (non-404 error), covering the title effect's
    error split (`recipe-detail.ts:114-132`); `afterEach` now resets
    `document.title` for suite hermeticity;
  - a new test pins the `loginRedirected` guard (`recipe-detail.ts:153`): a 401
    that re-fires on the same component instance after a route-param change
    (`/recipes/7` → `/recipes/8`) does not call `auth.login()` a second time
    (call-count assertions prove the re-fire occurred).
- Full suite: 13 files / 81 tests PASS; production build unchanged (no
  production-code edits in this pass).
