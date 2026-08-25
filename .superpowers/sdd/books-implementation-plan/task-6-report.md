# Task 6 Report

## Status

Documentation updated for the implemented Books feature. The existing
intentional `doc/api-reference.md` changes were preserved and integrated with
the required deployment-verification boundary. No deployed API or authenticated
browser verification is claimed.

## Verification

- Focused Books/API, normalization, catalog, modal, picker, management, coordinator, list, detail, badge, and chip specs: passed, 9 test files and 300 tests. Normalization is covered in the HTTP API spec.
- Full `pnpm test`: passed, 25 test files and 396 tests.
- `pnpm build`: passed; initial `545.79 kB`, lazy chunks emitted with hashed names.
- `ng build --configuration development`: passed with the configured environment file replacement.
- Prettier check for all Task 6 docs: passed.
- `git diff --check`: passed.
- No `vite.config.*`, `tailwind.config.*`, or legacy `@tailwind` directives found.
- Angular dev-server HMR probe: passed; a temporary stylesheet source change rebuilt in `1.043s`, and probe removal rebuilt in `0.709s`.

## Concerns

- Production initial chunk exceeds the configured `500 kB` warning budget at `545.79 kB`, but remains below the `1 MB` error budget.
- The local Express interface does not expose Book or RecipeBook endpoints; repository tests use typed fakes, with `HttpTestingController` for HTTP implementation tests.
- Deployment evidence remains required for routes, CORS and `OPTIONS`, the exact frontend-origin allowlist, authorization/content type, gateway-error CORS, Cognito ID-token authorizer and opaque `sub`, conditional writes, GSI/cursor behavior, environment replacements, and authenticated owner/cross-user/conflict/expiry/race/refresh/timeout checks.
- Hashed lazy assets, non-cached `index.html`, immutable asset metadata, and CloudFront invalidation remain separate frontend deployment prerequisites.
- The unrelated untracked `doc/books-implementation-plan.md` was not included.

## Task 6 Review Fix

- Corrected `doc/api-reference.md` current Angular wiring to describe the
  functional `authInterceptor`, API-URL guard, `inject(AuthService)`, cached
  token behavior, auth readiness, 20-second timeout, and one-time 401 refresh.
- Marked REST/API Gateway/CORS/authorizer/conditional-write/lifecycle behavior
  as intended contracts or deployment prerequisites, while retaining concrete
  endpoint/type and bodyless attach/detach documentation.
- Corrected retry guidance: only one 401 refresh is automatic; mutation,
  timeout, 429, 504, and other non-401 failures are surfaced without automatic
  retry. Safe-read retry is explicitly not implemented.
- Focused review-fix HTTP/auth checks: passed, 4 test files and 31 tests total
  across the two commands (`http-book-api` + `auth.interceptor`: 17;
  `http-recipe-api` + `http-user-api`: 14). Bodyless attach coverage remains in
  the HTTP Book API suite.
- Full `pnpm test`: passed, 25 test files and 396 tests.
- `pnpm build`: passed with the existing `545.79 kB` initial-chunk warning;
  `ng build --configuration development`: passed.
- `pnpm format:check`: failed only on pre-existing unrelated
  `doc/changes/2026-08-23-recipe-detail-focus-and-add-labels.md`, `opencode.jsonc`,
  and `pnpm-lock.yaml` after `doc/api-reference.md` was formatted separately.
- No deployed API or authenticated browser verification is claimed.
