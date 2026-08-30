# Task 1 Implementation Report

## Files Changed

- Added `src/app/shared/ui/book-selector/book-selector.ts`.
- Added `src/app/shared/ui/book-selector/book-selector.html`.
- Added `src/app/shared/ui/book-selector/book-selector.spec.ts`.
- Added this report at `.superpowers/sdd/plan/task-1-report.md`.

`recipe-list`, drawer integration, and existing shared Book components were not modified.

## Implementation

- Added an API-free Angular 22 signal/input/output standalone `BookSelector`.
- Implemented labelled non-modal disclosure semantics with stable trigger test id, unique panel id, `aria-expanded`, `aria-controls`, `aria-label`, and `aria-pressed`.
- Preserved all existing BookBadge icon branches and cookie fallback, including arbitrary persisted colors and `readableForeground` contrast handling.
- Added All books, catalog options, New book, Manage books, loading, empty, error/retry, Load more, and pending/unavailable clear states.
- Added keyboard/native-button interaction, Escape and outside-pointer dismissal, selection/action output, focus restoration, viewport clamping, scroll/resize repositioning, and listener cleanup on destroy.
- Added tests covering rendering, icons, colors, accessibility state, long names, status states, outputs, focus behavior, keyboard/pointer dismissal, sizing, clamping, and teardown.

## Verification

Command:

```text
pnpm exec ng test --include='src/app/shared/ui/book-selector/book-selector.spec.ts'
```

Output:

```text
Test Files  1 passed (1)
Tests       8 passed (8)
```

Additional commands:

- `pnpm exec prettier --write ...` passed and formatted the three selector files.
- `pnpm exec ng build --configuration production` succeeded.
- Production build retained the existing initial bundle warning: `547.01 kB` versus the `500.00 kB` budget.
- `git diff --check` passed.

## Self-Review

- The component has no API or service injection and does not integrate with recipe-list or the drawer.
- All repeated catalog rendering uses native `@for` with `track book.id`.
- All interactive controls are native buttons with no nested links or buttons.
- Selection uses both `aria-pressed` and a check icon, so color is not the sole state signal.
- Panel position is clamped to 8px viewport insets and its scroll region is limited to `70vh`.
- Document and window listeners are registered once and removed in `ngOnDestroy`.

## Concerns

- The production initial bundle budget warning remains unrelated to this component.
- Positioning depends on browser globals because this is an existing client-side SPA; SSR was not part of Task 1.

## Fix Report

### Changes

- Updated the closed selected-book trigger to render the selected Book's canonical or fallback icon and apply its persisted runtime background, border, and readable foreground colors.
- Updated destruction handling to detect focus inside an expanded selector and restore focus to the surviving prior launcher or the reverse-most safe `h1`/`main` page fallback, matching `BookPicker` behavior.
- Added deterministic Enter/Space activation handling to native selector controls.
- Expanded tests to cover all canonical icon branches, unknown fallback, selected-trigger presentation, retry and Load more outputs, New book and Manage books focus restoration, keyboard activation, destruction fallback, and exact document/window listener cleanup assertions.

### Verification

Command:

```text
pnpm exec ng test --include='src/app/shared/ui/book-selector/book-selector.spec.ts'
```

Output:

```text
Test Files  1 passed (1)
Tests       1 passed (12 tests)
```

Prettier was run on the three selector files before the test command.

### Self-Review

- Selected trigger presentation now uses the same icon branch set and contrast helper as catalog options, with inline styles taking precedence over the default All books surface styling.
- Destruction focus restoration only runs when the selector owned focus, avoids restoring to an element inside the destroyed host, and has a page fallback.
- Tests assert listener removal calls and post-destroy Escape inertness rather than only checking the signal value.
- No recipe-list, drawer, API, or unrelated shared Book integration was changed.

### Concerns

- The existing production initial bundle budget warning remains: `547.01 kB` versus `500.00 kB`.
- Browser-global positioning/listener behavior remains appropriate for this client-side SPA but is not SSR-safe without an additional platform guard.
