# Task 2 Report

## Scope

Task 2 fixes modal tile interaction and live preview contrast. Only these application files were changed:

- `src/app/shared/ui/book-modal/book-modal.ts`
- `src/app/shared/ui/book-modal/book-modal.html`
- `src/app/shared/ui/book-modal/book-modal.spec.ts`

Unrelated worktree changes were preserved.

## Implementation

- Added the shared `readableForeground` helper and a computed `foreground` signal derived from `model().color`.
- Kept `colors` backed by the shared ten-entry `BOOK_COLORS` palette.
- Preserved nested Signal Forms radio inputs without explicit names, direct model mutation, or click handlers.
- Added `pointer-events-none` to every decorative icon SVG, including the cookie fallback, and every color swatch.
- Added checked tile treatment and literal `has-[:focus-visible]` outline styling to icon and color labels.
- Bound the preview background to `model().color` and foreground to `foreground()`, with `data-test="book-preview"`.
- Preserved custom-color uppercase normalization and immediate model/preview updates.

## Tests Added or Updated

- Clicks the user-facing icon and color labels rather than their decorative children, then verifies checked state and model values.
- Verifies exactly ten preset color radios, their order, labels, uppercase values, Blue and Orange selection, and the separate custom color control.
- Verifies preview background and readable foreground for Cream, Surface, Ink, Blue, Orange, and lowercase custom colors.
- Verifies hidden native radios remain keyboard-focusable and both tile groups contain the focus styling class.
- Retains existing validation, normalization, focus management, keyboard trap, Escape, outside dismissal, and busy/error coverage.

## Verification

Command:

`pnpm exec ng test --include='src/app/shared/ui/book-modal/book-modal.spec.ts'`

Result: 1 test file passed; 16 tests passed.

`git diff --check` also passed before commit preparation.

## Commit

The implementation commit is `f3bda2d` (`fix(books): improve book modal tile interaction`).

---

# Task 2 Implementation Report

## Scope

Wired `BookSelector` into the authenticated recipe list and moved direct selected-book
resolution behind `BookCatalogService`. Existing query-param, pagination, abort-signal,
local-search, authentication, and transition-generation behavior was retained.

## Implementation

- Replaced the recipe-list book chip block with the responsive `BookSelector` plus search row.
- Added typed selector handlers that delegate to `selectBook()` and `clearBookFilter()` without
  mutating `bookId` or issuing a second catalog request.
- Removed `BookFilterChip` imports, chip selection helpers, and chip-specific focus queries.
- Route-transition focus now targets the stable selector trigger or `#recipe-search`.
- Kept `RecipeListBookManagement` mounted with the minimum closed presentation (`hidden`) so its
  `OnInit` catalog loading and book restoration listener remain alive.
- Added `SelectedBookResolution` with active, pending, and unavailable states.
- Added catalog-side auth and generation guards, user ownership validation, and epoch-second
  `undoUntil` comparison via `Math.floor(Date.now() / 1000)`.
- Pending books inside the undo window resolve successfully but are not added to `books()`;
  missing, foreign, expired, and failed lookups resolve as unavailable.

## Tests Added or Updated

- Added recipe-list selector integration coverage for rendered selection, preserved unrelated
  query parameters, unchanged recipe API cursor and `AbortSignal` arguments, and local search.
- Migrated chip-focused assertions to selector trigger and selector panel behavior.
- Added catalog coverage for active, pending, expired, missing, foreign, and anonymous lookup
  behavior.
- Retained and verified late-resolution, stale-transition, logout, pagination, and catalog
  error/empty behavior.

## Verification

- `pnpm exec ng test --include='src/app/features/recipes/recipe-list/recipe-list.spec.ts'`
  passed: 1 file, 37 tests.
- Catalog focused suite passed: 1 file, 8 tests.
- `git diff --check` passed.

## Concerns

- Management remains mounted and hidden as requested; its drawer redesign and open-state/focus
  contract are intentionally deferred to the next task.

---

# Task 2 Review Fix Report

## Fixes

- Routed `BookSelector` `newBook` and `manageBooks` outputs through typed parent handlers.
- Added explicit `openCreate()` and `openManagement()` child methods; management starts closed and
  becomes accessible when either selector action is used.
- Added `sm:max-w-md` to the search container while retaining mobile full-width behavior.
- Required a non-empty authenticated user identity before cached or network selected-book
  resolution, and always validated returned ownership against that identity.

## Tests

- Added parent integration coverage for New book and Manage books selector actions.
- Asserted management is opened through the parent and catalog `getBooks` runs exactly once without
  selector-induced duplicate loads.
- Added catalog coverage for authenticated sessions with missing identity and no lookup request.

## Verification

- Recipe list: 1 file, 38 tests passed.
- Book catalog: 1 file, 9 tests passed.
- `git diff --check` passed before commit.

## Concerns

- The management presentation remains the existing surface; full drawer behavior and focus-return
  design remain deferred to Task 3.

---

# Task 2 Logout Review Fix Report

## Fix

- Reset `managementOpen` in the RecipeList authentication-loss effect, ensuring a mounted list
  cannot reveal management automatically after re-authentication.

## Test

- Added a regression test that opens management, logs out, verifies it closes, then re-authenticates
  and verifies it remains closed.

## Verification

- Recipe list: 1 file, 39 tests passed.
- `git diff --check` passed before commit.

## Concerns

- Full management drawer redesign remains deferred to Task 3.
