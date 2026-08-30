# Task 5 Report

## Status

Task 5 verification is complete. The only failing full-suite assertion was a test isolation
assumption, not an overlay implementation defect.

## Diagnosis and Fix

`RecipeListBookManagement.activateDrawer()` snapshots `document.body.style.overflow`, sets it to
`hidden`, and `deactivateDrawer()` restores the snapshot. `BookModal` does the same while nested,
so closing the modal restores the drawer lock and closing the drawer restores the value that
existed before the drawer opened.

The management spec unconditionally expected an empty overflow value. During the full suite, a
separate overlay test can leave the shared test document with an existing `hidden` lock when this
test starts. The drawer correctly restored that preexisting value, making the unconditional empty
assertion invalid. The spec now captures `document.body.style.overflow` immediately before opening
the drawer and asserts that exact value after closing it. This verifies restoration without
resetting global state or weakening nested overlay semantics.

The existing Prettier-only edits in `book-catalog.service.ts` and `recipe-list.spec.ts` were kept.
No production overlay code, API contract, AWS configuration, or unrelated formatting file was
changed.

## Focused Tests

All required commands passed:

- `pnpm exec ng test --include='src/app/shared/ui/book-selector/book-selector.spec.ts'`: 12 passed
- `pnpm exec ng test --include='src/app/features/recipes/recipe-list/recipe-list.spec.ts'`: 39 passed
- `pnpm exec ng test --include='src/app/features/recipes/recipe-list/recipe-list-book-management.spec.ts'`: 15 passed
- `pnpm exec ng test --include='src/app/shared/ui/book-badge/book-badge.spec.ts'`: 7 passed
- `pnpm exec ng test --include='src/app/shared/ui/book-modal/book-modal.spec.ts'`: 18 passed
- `pnpm exec ng test --include='src/app/core/api/http-book-api.spec.ts'`: 28 passed

## Full Tests

`pnpm test` passed with 26 test files and 495 tests. There were zero skipped, todo, pending, or
unhandled failures.

## Formatting and Builds

`pnpm format:check` still exits non-zero because of four unrelated pre-existing files:

- `doc/api-reference.md`
- `doc/changes/2026-08-23-recipe-detail-focus-and-add-labels.md`
- `opencode.jsonc`
- `pnpm-lock.yaml`

They were not altered. `git diff --check` passed.

Production build passed with the configured component-style budgets. It reports the existing
initial bundle warning: 550.45 kB against the 500 kB warning budget, below the 1 MB error budget.
Development build passed.

## Serve and Browser Checks

Angular CLI `ng serve` started successfully. After a temporary selector-template edit, the CLI
reported an incremental rebuild and `Component update sent to client(s)`, confirming HMR delivery
without a page reload. The temporary edit was removed and is not part of the commit.

The local browser was closed after checks. The unauthenticated `/recipes` page showed the login
state with no large Books block, had no console errors, and emitted no API, Cognito, OAuth, or
token requests. At a 320px viewport, `document.documentElement.scrollWidth` equaled
`clientWidth` (320px), so there was no horizontal overflow.

Authenticated catalog, selector, drawer, CRUD, Undo, focus, keyboard, and mobile workflows could
not be exercised because no authenticated browser session was available. No local Express Book
endpoint readiness is claimed.

## Commit

The commit is recorded by the final repository commit created for Task 5.
