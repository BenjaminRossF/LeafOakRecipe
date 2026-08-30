# Compact book selector and management drawer

## Contract

Recipe browsing now documents the compact `BookSelector` disclosure rather than
the obsolete chip UI. `BookCatalogService` alone loads and caches the
authenticated active catalog. Selector choices preserve `/recipes?bookId=...`,
combine with local title search, and retain relationship pages, cursor
transitions, direct-link resolution, pending/unavailable semantics, and the
local Express limitation.

Book management is feature-owned and opens in a modal right-side drawer. The
drawer traps focus, makes the page inert, locks body scrolling, handles Escape
and outside dismissal, and restores focus safely. The existing detail-page
`BookPicker` contract is unchanged.

## Iconography and boundary

The selector reuses the canonical decorative Lucide book icons and check mark;
icons are non-interactive and selected state is not conveyed by color alone.
Active, pending, loading, error, and unavailable states retain explicit
accessible status semantics.

Book API calls remain authenticated through the repository's configured Cognito
bearer-token path. No token type, interceptor, authorizer, validation contract,
or AWS/IaC boundary changes are included. Owner enforcement remains
server-side, foreign resources surface as 404/unavailable, and no `userId` or
ownership field is sent or edited.

## Cleanup

Repository search found no consumers of `BookFilterChip`; its TypeScript,
template, and spec artifacts were removed. No application behavior changed
beyond deleting those unused files.

## Scoped review follow-up

The All books check icon now uses `allBooksSelected()` rather than only the
nullable selected-book value, so unavailable direct-link states do not show a
false All books selection. Regression assertions cover both the selector and
the recipe-list direct-link path.

Status: fixed and verified.

Tests: selector and recipe-list test targets pass.

Concerns: none identified.
