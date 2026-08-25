# Task 2 Report

## Status

Implemented the authenticated book catalog and reusable presentational book UI. Recipe-list management orchestration, recipe-list integration, and global modal mounting were intentionally not implemented.

## Files

- `src/app/core/books/book-catalog.service.ts`
- `src/app/core/books/book-catalog.service.spec.ts`
- `src/app/shared/ui/book-badge/book-badge.ts`
- `src/app/shared/ui/book-badge/book-badge.html`
- `src/app/shared/ui/book-badge/book-badge.spec.ts`
- `src/app/shared/ui/book-filter-chip/book-filter-chip.ts`
- `src/app/shared/ui/book-filter-chip/book-filter-chip.html`
- `src/app/shared/ui/book-filter-chip/book-filter-chip.spec.ts`
- `src/app/shared/ui/book-modal/book-modal.ts`
- `src/app/shared/ui/book-modal/book-modal.html`
- `src/app/shared/ui/book-modal/book-modal.spec.ts`
- `src/app/shared/ui/book-picker/book-picker.ts`
- `src/app/shared/ui/book-picker/book-picker.html`
- `src/app/shared/ui/book-picker/book-picker.spec.ts`

## Tests and Commands

- Focused Angular test target with the five Task 2 spec files: **PASS**, 5 files and 7 tests passed.
- `pnpm exec prettier --write` on all Task 2 files: **PASS**.
- Angular production build: **PASS**. Initial bundle is 506.55 kB and emits the existing 500 kB warning budget warning; no build errors.
- `git diff --check` on Task 2 paths: **PASS**.

## Commit

- Implementation: `c0dd081` (`feat(books): add catalog and reusable book UI`)
- Report: pending report commit

## Concerns

- Recipe-list feature-local management and all recipe-list/detail integration remain for later tasks.
- The production build remains 6.55 kB over the configured initial warning budget.
- Focus and inertness behavior is covered by component structure and basic specs, but full browser-level interaction verification remains a later integration concern.

## Task 2 Fix Report

### Status

Addressed the Task 2 review findings. Added feature-local book management without recipe filtering, corrected modal and picker accessibility behavior, upgraded badge contrast selection, and expanded regression coverage.

### Files

- `src/app/features/recipes/recipe-list/recipe-list-book-management.ts`
- `src/app/features/recipes/recipe-list/recipe-list-book-management.html`
- `src/app/features/recipes/recipe-list/recipe-list-book-management.spec.ts`
- `src/app/features/recipes/recipe-list/recipe-list.ts`
- `src/app/features/recipes/recipe-list/recipe-list.html`
- `src/app/features/recipes/recipe-list/recipe-list.spec.ts`
- `src/app/shared/ui/book-modal/book-modal.ts`
- `src/app/shared/ui/book-modal/book-modal.html`
- `src/app/shared/ui/book-modal/book-modal.spec.ts`
- `src/app/shared/ui/book-picker/book-picker.ts`
- `src/app/shared/ui/book-picker/book-picker.html`
- `src/app/shared/ui/book-picker/book-picker.spec.ts`
- `src/app/shared/ui/book-badge/book-badge.ts`
- `src/app/core/books/book-catalog.service.spec.ts`

### Tests and Commands

- Focused Angular test target covering catalog, badge, filter chip, modal, picker, management, and recipe-list specs: **PASS**, 7 files and 36 tests passed.
- `pnpm exec prettier --write` on all changed fix files: **PASS**.
- Angular production build: **PASS**. Initial bundle is 541.42 kB and emits the configured 500 kB warning budget warning; no build errors.

### Commit

- Fix commit: `de5b96a` (`fix(books): address task 2 review findings`)

### Concerns

- Recipe filtering remains intentionally deferred to the later task.
- The feature-local management container increases the initial bundle warning to 41.42 kB over budget; the recipe-list lazy chunk contains the management UI.
- Browser-level AXE and deployed authenticated API verification remain outside repository-focused tests.

## Task 2 Scoped Fix Report

### Status

Resolved the routed test provider gap and strengthened arbitrary-color badge accessibility. Added canonical black/white contrast-ratio selection, dual focus indication, and real DOM interaction coverage for modal focus/close/Escape/outside dismissal/inertness and picker focus paths.

### Files

- `src/app/app.routes.spec.ts`
- `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts`
- `src/app/shared/ui/book-badge/book-badge.ts`
- `src/app/shared/ui/book-badge/book-badge.html`
- `src/app/shared/ui/book-badge/book-badge.spec.ts`
- `src/app/shared/ui/book-modal/book-modal.spec.ts`

### Tests and Commands

- Focused routed/accessibility command: **PASS**, 5 files and 211 tests passed.
- `pnpm test`: **PASS**, 25 files and 352 tests passed.
- `pnpm build`: **PASS**. Initial bundle is 542.20 kB and emits the configured 500 kB warning budget warning; no build errors.
- `pnpm exec prettier --write` on changed files: **PASS**.

### Commit

- Commit: `69705df` (`fix(books): close routed and contrast review gaps`)

### Concerns

- The initial bundle remains 42.20 kB over the configured warning budget.
- Recipe filtering remains intentionally deferred; browser AXE and deployed authenticated API verification remain outside repository tests.

## Task 2 Interaction Test Gap Report

### Status

Added behavior-level DOM tests for picker Escape/outside/scroll dismissal, launcher focus restoration, launcher-destruction fallback, and mobile-safe internal scrolling/clamping contracts. Strengthened modal coverage to verify an interactive document-level background element becomes inert while open and returns to its original state after close. The modal host lookup now also handles Angular TestBed host wrappers when applying document-level inertness.

### Files

- `src/app/shared/ui/book-picker/book-picker.spec.ts`
- `src/app/shared/ui/book-modal/book-modal.spec.ts`
- `src/app/shared/ui/book-modal/book-modal.ts`

### Tests and Commands

- Focused picker/modal target: **PASS**, 2 files and 12 tests passed.
- `pnpm test`: **PASS**, 25 files and 355 tests passed.
- `pnpm exec prettier --write` on changed files: **PASS**.

### Commit

- Commit: `6fe4f70` (`test(books): cover picker and modal interactions`)

### Concerns

- Viewport geometry is covered through stable clamping and internal-scroll contracts rather than exact pixel measurements.
- Production build was not required for this test-only scoped review; prior build warning remains documented above.

## Task 2 Focused Fix Report

### Status

Resolved the remaining picker review findings. Destruction now preserves unrelated focus and only restores or falls back when an open picker owns focus. The non-modal panel now measures trigger/panel geometry, clamps to an 8px viewport margin, and flips above the trigger when the lower edge has insufficient room. Mobile internal scrolling and coarse-pointer trigger sizing remain unchanged.

### Files

- `src/app/shared/ui/book-picker/book-picker.ts`
- `src/app/shared/ui/book-picker/book-picker.html`
- `src/app/shared/ui/book-picker/book-picker.spec.ts`

### Tests and Commands

- Focused picker target: **PASS**, 1 file and 9 tests passed.
- `pnpm test`: **PASS**, 25 files and 358 tests passed.
- `pnpm build`: **PASS**. Initial bundle is 542.13 kB and emits the configured 500 kB warning budget warning; no build errors.
- `git diff --check`: **PASS**.

### Commit

- Fix commit: pending

### Concerns

- The initial bundle remains 42.13 kB over the configured warning budget.
- Viewport geometry is deterministic DOM-rectangle behavior coverage; browser-level authenticated API and AXE verification remain outside repository tests.

## Task 2 Final Fix Report

### Status

Fixed picker destruction focus ownership. `BookPicker.ngOnDestroy()` now restores or falls back only when the active element is inside the picker trigger or panel; focus moved to an unrelated document control is preserved. Added regression coverage and removed a legacy test whose manual trigger removal made focus external before destruction.

### Files

- `src/app/shared/ui/book-picker/book-picker.ts`
- `src/app/shared/ui/book-picker/book-picker.spec.ts`

### Tests and Commands

- Focused picker target: **PASS**, 1 file and 9 tests passed.
- `pnpm test`: **PASS**, 25 files and 358 tests passed.
- `pnpm exec prettier --write` on changed picker files: **PASS**.
- `git diff --check`: **PASS**.

### Commit

- Fix commit: pending

### Concerns

- The initial bundle remains 42.13 kB over the configured warning budget.
- Browser-level authenticated API and AXE verification remain outside repository tests.
