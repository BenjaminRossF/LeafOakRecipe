# Task 3 Report

## Status

Implemented Task 3. The recipe deletion coordinator now supports typed recipe and book delete/Undo operations with composite `(kind, id)` keys, one global toast owner, auth-generation invalidation, and typed restoration events. Recipe list/detail callers retain their existing behavior through request closures.

Book management now uses the coordinator, invalidates the catalog only after confirmed deletion, reconciles restored active books, and emits selected-book clear/reload intents without implementing recipe filtering. Toast focus fallback includes book management controls and heading targets.

## Tests

- Focused coordinator, management, and toast outlet specs: 20 passed.
- Full Vitest suite: 25 files, 360 tests passed.
- Production build: passed.
- Intended-file Prettier check: passed after formatting `recipe-list.ts`.

## Concerns

- The production build reports the existing initial bundle budget warning: 542.29 kB against the 500 kB warning threshold. It remains below the 1 MB error threshold.
- `doc/api-reference.md` and `doc/books-implementation-plan.md` were pre-existing user changes and were not included in this task commit.
- Recipe-list query-param filtering and recipe-detail book attachment remain intentionally unimplemented for Tasks 4 and 5.

## Review Fixes

- Wired `RecipeListBookManagement` into the parent with selected `bookId`, query-param clearing, and unfiltered reload outputs.
- Added contextual inline book-delete messages for 400, 404, and 409 responses.
- Stored returned `undoUntil` metadata in the coordinator descriptor while leaving the five-second toast as UI-only expiry; backend Undo expiry is authoritative and is not retried.
- Renamed `restoredRecipe` to `restoredResource`, added discriminated recipe/book restoration events, and consumed each event once.
- Added focused coverage for parent integration, contextual statuses, backend-expired Undo, typed restoration, and toast arbitration.

Review-fix verification: 46 focused tests passed; full suite passed with 25 files and 365 tests; production build passed with a 542.35 kB initial-bundle warning.

## Remaining Review Gaps

- Added a parent-level RouterTestingHarness test that invokes the rendered management component's real `delete(book)` flow with a deferred Book API response, proving selected-filter clearing and recipe reload wait for server confirmation and catalog state reconciliation.
- Added book-management focus restoration coverage through the actual toast outlet fallback target.
- Added explicit management-spec fixture destruction, toast invalidation where available, TestBed reset, and real timer/mock restoration.

Remaining-gap verification: focused recipe-list, management, and toast suites passed with 32 tests; full suite passed with 25 files and 367 tests; production build passed with a 542.35 kB initial-bundle warning.
