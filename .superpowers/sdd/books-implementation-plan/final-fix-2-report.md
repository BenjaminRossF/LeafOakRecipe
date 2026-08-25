# Final Fix 2 Report

## Changes

- `BookModal` preserves the complete entered name, validates trimmed length, displays the existing inline error, and disables Save while invalid. Tests cover 256 accepted and 257 rejected.
- `RecipeListBookManagement.save()` clears `pendingId` on required-name and maximum-length validation failures. A regression test verifies a valid save can follow an invalid save.
- `HttpRecipeApi` URL item IDs are encoded with the existing `encodeURIComponent` segment pattern for get, patch, delete, and undo-delete. Tests cover IDs containing `/`, `?`, and `#`; normal UUID-style paths remain unchanged.

## Verification

| Command | Result |
| --- | --- |
| `pnpm test -- --include='src/app/shared/ui/book-modal/book-modal.spec.ts' --include='src/app/features/recipes/recipe-list/recipe-list-book-management.spec.ts' --include='src/app/core/api/http-recipe-api.spec.ts'` | PASS: 3 test files, 30 tests |
| `pnpm test` | PASS: 25 test files, 405 tests |
| `pnpm build` | PASS: production bundle generated |
| `git diff --check` | PASS: no whitespace errors |

## Concerns

- `pnpm build` reports the configured initial-chunk warning: 545.91 kB versus the 500 kB warning budget. The build does not fail; this is unrelated to these fixes.
