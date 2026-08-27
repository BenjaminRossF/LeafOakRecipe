# Final Fix Report

Date: 2026-08-22

- Ingredient draft PATCHes now use the identity-only owner check while `flushBeforeDelete()` is intentionally draining saves during deletion. A regression test verifies ingredient PATCH precedes DELETE.
- Toast action callbacks are generation-bound and become inert after expiry, replacement, dismissal, or state transition. Pending Undo remains single-use and retains its pending state. Tests cover expiry, replacement, dismissal, and repeated action behavior.
- Coordinator delete and undo validation now includes the authenticated `AuthService.userId()` identity in addition to authentication and session generation. A user-switch race regression test covers late delete results.
- `doc/plan.md` now records completed implementation and verification accurately. The missing `pnpm prettier` package-script wiring is explicitly recorded; available format checks are distinguished from that blocked command.
- Legacy/generic Angular snippets in `doc/api-reference.md` are labeled as historical or generic, while the substantive API contract and current Angular 22 wiring remain unchanged.

Verification:

- Focused affected suites: 4 files passed, including 207 tests across toast, coordinator, detail, and toast-outlet coverage.
- Full `pnpm test -- --watch=false`: 18 files passed, 312 tests passed.
- `pnpm build`: passed. Angular reports the existing initial-chunk warning at 500.51 kB, 515 bytes over the 500 kB warning threshold.
- Targeted Prettier check for all changed TypeScript and Markdown files: passed.
- Repository `pnpm format:check`: not clean because pre-existing `opencode.jsonc` and `pnpm-lock.yaml` are not formatted.
- `pnpm prettier`: blocked because no `prettier` package script is wired in `package.json`; the command is interpreted as a Prettier invocation without a file path.

## Final Review Follow-up

- Toast actions now expose lifecycle invalidation to the coordinator. Expiry, replacement, and dismissal revoke the owning Undo descriptor, so `coordinator.undo(id)` rejects rather than merely invoking an inert callback.
- Authenticated subject changes are included in session validation; late DELETE/Undo completions invalidate the coordinator and toast state before returning cancellation, preventing a pending toast from surviving a user switch.
- Added focused coverage for descriptor expiry/replacement/dismissal, identity-switch cancellation, and pending Undo behavior.
- Amplify authentication snippets in `doc/api-reference.md` are explicitly labeled generic historical examples; current `angular-auth-oidc-client` wiring is called out.

Follow-up verification:

- Focused coordinator/toast suites: 2 files passed, 19 tests passed.
- Full `pnpm test -- --watch=false`: 18 files passed, 317 tests passed.
- `pnpm build`: passed with the initial-chunk warning at 500.98 kB, 977 bytes over the 500 kB warning threshold.
- Targeted TypeScript/Markdown Prettier check: passed after formatting the coordinator.

## Final Review Follow-up 2

- The coordinator now tracks the previous authenticated subject and invalidates its generation, descriptors, and toast when a non-null identity changes from one user to another.
- Direct `coordinator.undo(id)` enters the toast pending state before the API call. Descriptor validation occurs first, duplicate calls are rejected without a second API request, and revoked descriptors do not strand the toast in pending state.
- Added focused coverage for `u1 -> u2`, direct Undo pending/double invocation, and invalid descriptor behavior.

Verification:

- Focused coordinator/toast suites: 2 files passed, 20 tests passed.
- Full `pnpm test -- --watch=false`: 18 files passed, 318 tests passed.
- Targeted TypeScript/Markdown Prettier check: passed.
- Final affected-suite rerun after initializing the tracked subject: 2 files passed, 20 tests passed; targeted formatting check passed.

## Final Review Follow-up 3

- RecipeDetail save queue entries now capture the authenticated session generation and subject, then validate them immediately before each queued PATCH. A queued PATCH released after logout is skipped, while normal PATCH-before-DELETE flushing remains unchanged.
- Added regression coverage for a queued save released after logout.

Verification:

- Affected RecipeDetail suite: 1 file passed, 190 tests passed.
- Full `pnpm test -- --watch=false`: 18 files passed, 319 tests passed.
- `pnpm build`: passed; initial chunk was 501.18 kB, 1.18 kB over the 500 kB warning budget.
- Targeted Prettier check for the changed auth, RecipeDetail, spec, and report files: passed.

## Documentation Follow-up

- Clarified that the touch-actions note's 177/255/490.79 kB figures are historical snapshot results; current verification is pointed to the soft-delete note and this report.
- Markdown formatting check for the touch-actions note, soft-delete note, and final report: passed.

## Final Review Follow-up 4

- Added modal interaction assertions for Blue and Orange that verify the native radio checked state, model color, and rendered preview background/foreground after each tile click.
- Extended BookBadge coverage for rendered `--book-color` and the `min-h-11` target class.
- Reconciled modal tile focus styling with the plan by using literal `has-[:focus-visible]` Tailwind variants on both icon and color labels.

Verification:

- Focused modal and badge suites: 2 files passed, 23 tests passed.
- Full `pnpm test`: 26 files passed, 471 tests passed.
- Production `ng build`: passed with the existing initial-chunk warning at 546.73 kB, 46.73 kB over the 500 kB warning budget.
- Development `ng build --configuration development`: passed.
- Targeted Prettier check for changed files: passed.
- `git diff --check`: passed.
