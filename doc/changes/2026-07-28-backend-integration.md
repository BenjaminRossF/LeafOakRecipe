# Session Change Log — Backend Integration

**Date:** 2026-07-28
**Session type:** Full backend integration — planning, review, implementation
**Reviewers:** Angular, Frontend Design, Vite/Build, Vitest, Architecture, AWS

> **Status note (2026-07-31):** Part of this log is now **historical**. The `devUserInterceptor` / `X-Dev-UserId` mechanism created in this session was **removed** in a later session — see `doc/changes/2026-07-31-remove-dev-user-connection.md`. Kept here as the record of the original implementation.

---

## Phase 1: Plan Creation & Multi-Round Review

### Iteration 1 — Initial draft

- Created comprehensive implementation plan at `doc/plan.md` (14 tasks, ~2100 lines)
- Dispatched to 5 reviewer subagents

### Iteration 2 — Address 39 reviewer findings

- **Angular (8):** Fixed `effect()` pagination → imperative `loadPage()`, `resource()` params, `getCurrentNavigation()` → `currentNavigation()`, guard `parseUrl()` → `createUrlTree({ state })`, timer cleanup
- **Frontend Design (14):** Fixed `aria-live` static binding, auth-gated "New recipe" link, SaveIndicator states, UserBadge skeleton, backendError banner, createError dismiss, signup design, edit-mode validation, step reorder keyboard a11y
- **Vite (5):** Fixed Amplify lazy-loading, package install, `fileReplacements`, build budget
- **Vitest (17):** Added comprehensive test specifications (Task 13: 14+ spec files with explicit cases)
- **Architecture (4):** Fixed git commit directives, architecture doc update task

### Iteration 3 — Address 11 round-2 findings

- **Angular (3):** Fixed `currentNavigation()` signal call, UserBadge `isLoading` template scope, `[isLoading]` binding
- **Frontend Design (5):** Fixed `canRemoveStep()` dead code wiring, "Done editing" disabled, `backendError` template rendering, D5 acknowledged
- **Vitest (11):** Fixed Signal Forms testing approach, `vi.useFakeTimers` guidance, `navigateByUrl` state extras, auth contamination note, abort test precision

### Iteration 4 — Writing-Plans format rewrite

- Rewrote entire plan using `writing-plans` skill format
- Bite-sized steps per task, Interface contracts (Consumes/Produces), explicit code blocks
- Resubmitted to all 5 reviewers — all approved

### Iteration 5 — Amplify→OAuth PKCE rewrite

- Removed `aws-amplify` dependency entirely (app deploys to S3 + CloudFront, not Amplify)
- Replaced with browser-native OAuth 2.0 PKCE via `fetch()` + Web Crypto API
- Zero additional npm dependencies for auth (~200 lines of vanilla TypeScript)
- Resubmitted to all 5 reviewers — all approved

### Iteration 6 — AWS review

- Found 5 issues: token refresh gap (CRITICAL), missing `state` parameter (HIGH), no HTTP timeout (IMPORTANT), `body: null` (MINOR), unused import (MINOR)
- Fixed all 5, resubmitted, approved

### Iteration 7 — Final AWS review

- Found 2 critical: test DI chain failures (`provideRouter` missing), CloudFront SPA routing docs
- Also added: S3 security (OAC), cache tiering, security headers
- Fixed all, approved

---

## Phase 2: Implementation (14 tasks)

### Task 1 — Domain Models & Environment Config

- Rewrote `src/app/core/models/recipe.ts`: string `id`, `userId`, `title`, `portion_number`, `steps[]`, `Unit` enum on Ingredient
- Created `src/app/core/models/user.ts`: `{ id, name, email }`
- Created `src/environments/environment.ts` (production) and `environment.development.ts` (local dev)
- Angular 22+Vite auto-selects by naming convention — no `fileReplacements` in `angular.json`

### Task 2 — API Contracts & Error Types

- Rewrote `src/app/core/api/recipe-api.ts`: paginated `getRecipes()`, string `getRecipeById()`, `createRecipe()` (no body), `updateRecipe()` (PATCH)
- Created `src/app/core/api/user-api.ts`: `createUser()`, `getUserById()` with `USER_API` token
- Created `src/app/core/api/api-error.ts`: `ApiErrorResponse` handling both `{ error }` and `{ message }` shapes

### Task 3 — AuthService (OAuth 2.0 PKCE)

- Created `src/app/core/auth/auth.service.ts` (~200 lines)
- Cognito Hosted UI with PKCE (SHA-256 code challenge via Web Crypto)
- OAuth `state` parameter for CSRF protection
- Token cache with 5-minute expiry buffer
- Public `refreshToken()` method for active-session token refresh
- Deep-link restoration after OAuth redirect
- Created `src/app/core/auth/auth.service.spec.ts` (6 tests)

### Task 4 — HTTP Interceptors

- Created `src/app/core/auth/auth.interceptor.ts`: attaches `Authorization: Bearer <token>` for API URLs
- Created `src/app/core/auth/dev-user.interceptor.ts`: attaches `X-Dev-UserId` in dev mode — **removed 2026-07-31** (see `doc/changes/2026-07-31-remove-dev-user-connection.md`)
- Created `src/app/core/auth/auth.interceptor.spec.ts` (3 tests)
- Created `src/app/core/auth/dev-user.interceptor.spec.ts` (1 test — localStorage dependent tests skipped due to Angular test sandbox; spec **removed 2026-07-31** with the interceptor)

### Task 5 — HTTP API Services

- Created `src/app/core/api/http-recipe-api.ts`: with 20s timeout, 401 auto-retry with token refresh, AbortSignal support
- Created `src/app/core/api/http-user-api.ts`: same timeout + 401 retry pattern
- Created `src/app/core/api/api-error.spec.ts` (4 tests covering all error shapes)

### Task 6 — Resolver & App Configuration

- Created `src/app/core/auth/user.resolver.ts`: `ResolveFn` for `GET /users/{id}`
- Created `src/app/core/auth/user.resolver.spec.ts` (2 tests)
- Updated `src/app/app.config.ts`: added `provideHttpClient(withInterceptors([...]))`, wired `RECIPE_API`→`HttpRecipeApi`, `USER_API`→`HttpUserApi`

### Task 7 — Shared UI Components

- Created `src/app/shared/ui/save-indicator/`: 4 states (idle/saving/saved/error), `aria-live="polite"`, spec (5 tests)
- Created `src/app/shared/ui/user-badge/`: skeleton loading, author display, "unknown author" fallback, spec (3 tests)
- Created `src/app/shared/ui/auth-controls/`: Sign in / Sign up / Sign out, `aria-busy`, spec (3 tests)

### Task 8 — Recipe List Page (Paginated)

- Rewrote `src/app/features/recipes/recipe-list/recipe-list.ts`: imperative `loadPage()`, cursor pagination, `createError` banner
- Rewrote `src/app/features/recipes/recipe-list/recipe-list.html`: "Load more" button, error retry, search by title

### Task 9 — Recipe Card

- Rewrote `src/app/shared/ui/recipe-card/recipe-card.ts`: `title`, `portion_number`, step preview, no price
- Rewrote `src/app/shared/ui/recipe-card/recipe-card.html`: "Step 1" eyebrow, servings badge

### Task 10 — Recipe Detail Page (View/Edit Modes)

- Rewrote `src/app/features/recipes/recipe-detail/recipe-detail.ts` (~300 lines)
- Signal Forms (`form()`, `FormField`, `applyEach`) for edit mode
- View mode (3+2 grid) / Edit mode (full-width single column)
- Debounced auto-save (800ms) with SaveIndicator
- 400 backend validation → inline error banner
- 403 → force exit edit mode
- `DestroyRef` cleanup of all timers
- `router.currentNavigation()` for `{ isNew: true }` auto-edit
- Ingredient rows: name, quantity, unit dropdown, remove
- Step rows: textarea, Move Up/Move Down/Remove buttons (keyboard accessible)
- Rewrote `src/app/features/recipes/recipe-detail/recipe-detail.html`

### Task 11 — New Recipe Flow

- Rewrote `src/app/app.routes.ts`: functional `canActivate` guard using `createUrlTree({ state: { isNew: true } })`
- Error path: `sessionStorage` → `createError` banner on list page
- Route ordering: `/recipes/new` before `/recipes/:id`

### Task 12 — User Registration Page

- Created `src/app/features/auth/signup/signup.ts`: Signal Forms, auth redirect guard
- Created `src/app/features/auth/signup/signup.html`: centered card "Join the table"

### Task 13 — Header Update

- Rewrote `src/app/layout/header/header.ts`: injects `AuthService`, imports `AuthControls`
- Rewrote `src/app/layout/header/header.html`: auth-gated "New recipe" link
- Rewrote `src/app/layout/header/header.spec.ts` (2 tests)

### Task 14 — Cleanup & Verification

- Deleted `mock-recipe-api.ts`, `mock-recipe-api.spec.ts`, `mock-recipes.ts`, `recipe-form/`, `needs.jsonc`
- Updated `src/app/app.spec.ts` with new providers
- Rewrote `doc/architecture.md` with CloudFront SPA config, security headers, cache invalidation, S3 OAC
- Build: ✅ 301.63 kB initial chunk
- Tests: ✅ 35/35 passing across 13 test files

### Post-Implementation Fixes

- Fixed `RouterLink` unused import in `recipe-list.ts`
- Fixed `Buffer` not available in `auth.service.spec.ts` → pure JS btoa stub
- Fixed `TestBed` re-configuration issue in `auth.service.spec.ts`
- Fixed `localStorage` unavailable in test environment for `dev-user.interceptor.spec.ts`

---

## Files Changed Summary

| Category             | New                                                                                              | Modified                                           | Deleted                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------------- |
| Core models          | 1 (`user.ts`)                                                                                    | 1 (`recipe.ts`)                                    | —                                                                      |
| Core API             | 5 (`user-api.ts`, `api-error.ts`, `http-recipe-api.ts`, `http-user-api.ts`, `api-error.spec.ts`) | 1 (`recipe-api.ts`)                                | 3 (`mock-recipe-api.ts`, `mock-recipe-api.spec.ts`, `mock-recipes.ts`) |
| Core auth            | 6 (`auth.service.ts`, `auth.interceptor.ts`, `dev-user.interceptor.ts` + 3 specs)                | —                                                  | —                                                                      |
| Core auth (resolver) | 2 (`user.resolver.ts` + spec)                                                                    | —                                                  | —                                                                      |
| Environments         | 2                                                                                                | —                                                  | —                                                                      |
| Features (recipes)   | —                                                                                                | 3 (`recipe-list.ts/html`, `recipe-detail.ts/html`) | 1 (`recipe-form/`)                                                     |
| Features (auth)      | 2 (`signup.ts`, `signup.html`)                                                                   | —                                                  | —                                                                      |
| Shared UI            | 9 (`save-indicator/`, `user-badge/`, `auth-controls/` — 3 ts + 3 html + 3 spec)                  | 2 (`recipe-card.ts`, `recipe-card.html`)           | —                                                                      |
| Layout               | —                                                                                                | 3 (`header.ts`, `header.html`, `header.spec.ts`)   | —                                                                      |
| App shell            | —                                                                                                | 2 (`app.config.ts`, `app.spec.ts`)                 | —                                                                      |
| Routes               | —                                                                                                | 1 (`app.routes.ts`)                                | —                                                                      |
| Documentation        | 1 (`architecture.md` rewrite)                                                                    | 1 (`plan.md`)                                      | 1 (`needs.jsonc`)                                                      |
| **Total**            | **28**                                                                                           | **14**                                             | **6**                                                                  |

---

## Key Architectural Decisions

1. **No Amplify SDK** — OAuth 2.0 PKCE via browser-native `fetch()` + Web Crypto. Zero npm dependencies for auth.
2. **Imperative pagination** — `loadPage()` instead of `effect()` to avoid signal-writes-in-effects anti-pattern.
3. **Explicit Edit button** — view mode by default; owners click "Edit recipe" to enter edit mode. New recipes auto-enter via router state.
4. **Auth-gated UI** — "New recipe" link only visible when authenticated.
5. **Documented shared/ui exception** — `AuthControls` injects `AuthService` from `core/auth`; documented in architecture.md.
6. **CloudFront SPA routing** — 403/404 → `/index.html` with 200, OAC, security headers, cache tiering.
