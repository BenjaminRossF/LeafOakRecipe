# Final Fix Wave Report

Date: 2026-08-25

## Changes

- `BookCatalogService` now invalidates on `AuthService.sessionGeneration`, clears prior-user state, aborts tracked collection and direct lookup requests, and discards stale results. A regression test covers identity change without a logout callback.
- Book create/update submissions trim names, reject trimmed-empty and over-limit values, and map `409` duplicate conflicts to an inline message. The shared modal normalization output is consumed by both feature owners.
- Active and pending direct `bookId` links have an accessible `Clear book filter` control. Clearing uses merged query parameters, preserving unrelated parameters. Tests cover uncached active and pending links.
- Attached-book hydration omits expected `404` missing resources and inactive/pending books, while other failures expose an accessible alert and retry control.
- All book, recipe, and relationship path IDs use `encodeURIComponent`; special-character URL tests cover direct, attach, and relationship paths.

## Verification

| Command | Result |
| --- | --- |
| `pnpm test -- --include='src/app/core/books/book-catalog.service.spec.ts' --include='src/app/core/api/http-book-api.spec.ts' --include='src/app/shared/ui/book-modal/book-modal.spec.ts' --include='src/app/features/recipes/recipe-list/recipe-list-book-management.spec.ts'` | Passed: 28 tests |
| `pnpm test` | Passed: 25 files, 401 tests |
| `pnpm build` equivalent: Angular CLI `build --configuration production` | Passed with initial bundle warning: 545.82 kB vs 500 kB warning budget |
| Angular CLI `build --configuration development` | Passed |
| `pnpm format:check` | Failed only on pre-existing `doc/changes/2026-08-23-recipe-detail-focus-and-add-labels.md`, `opencode.jsonc`, and `pnpm-lock.yaml`; touched files were formatted individually with Prettier |
| `git diff --check` | Passed |

## Remaining Concerns

- Deployed authenticated API/browser verification remains a prerequisite: deployed routes, CORS and `OPTIONS`, exact frontend-origin allowlist, authorization/content-type headers, gateway-error CORS, Cognito ID-token authorizer, opaque `sub` ownership, lifecycle/relationship writes, GSI/cursor behavior, token refresh, timeout behavior, and backend `undoUntil` expiry were not verified here.
- The production initial bundle remains above the configured 500 kB warning threshold. The build did not fail and the 1 MB error threshold was not reached.
- The repository-wide formatter check remains blocked by the three unrelated pre-existing files listed above.
