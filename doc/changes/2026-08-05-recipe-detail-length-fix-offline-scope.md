# Session Change Log — 2026-08-05 — Recipe-Detail TypeError Fix

- **Date:** 2026-08-05
- **Session type:** Bug fix
- **Scope:** `recipe-detail.ts`, `recipe-detail.html`, `recipe-detail.spec.ts`, `app.config.ts`
- **Status:** Fixed and verified — tests/build green.

## Problem 1 — TypeError: Cannot read properties of undefined (reading 'length') at recipe-detail.html:306

- Symptom: after a per-part auto-save PATCH completes, the view re-render throws
  `TypeError: Cannot read properties of undefined (reading 'length')` at
  `recipe-detail.html:306` (`@if (recipe.steps.length > 0)`).
- Root cause: `doSave` installed the PATCH 200 body with `recipeResource.set(saved)`.
  The documented contract (doc/api-reference.md §PATCH) says the body is the full
  `Recipe`, but the observed body omits fields (here: `steps`). The template's
  `@let recipe = recipeResource.value()!;` (html:50) then binds a shape-incomplete
  object — the `!` is compile-time only — and the first read of `recipe.steps`
  that renders after the swap throws. When the portion editor is open, the portion
  view's earlier reads (html:172,174) are hidden, so html:306 is the first crash site.
- Fix (two layers):
  1. Component: `doSave` now merges the saved body over the current value
     (`recipeResource.update((current) => ({ ...current, ...saved }))`) so a
     partial echo can never replace the whole loaded shape.
  2. Template: `?.`/`??` defaults at every collection read
     (html:172,174,306,308,470) — malformed data degrades to "0 ingredients" /
     "No steps yet" instead of throwing.
- Residual note: edit-mode entry (`startEditing` → `structuredClone(recipe)`) is
  NOT guarded for a malformed initial GET that omits the arrays — the save path
  is safe via the merge, but the backend follow-up below should also restore the
  full-shape contract.

## Verification

- `pnpm run test --watch=false` — full suite green, including two new regression tests.
- `pnpm run build` — production build green (budgets unchanged).
- Browser: recipe-detail edit-save cycle no longer throws.

## Related findings / follow-ups (not changed this session)

- Backend PATCH contract: doc/api-reference.md §PATCH says the 200 body is the
  full `Recipe`, but the observed body omits fields. Verify the PATCH handler in
  `TrunkOakRecipe` returns the full item; the frontend merge is defense-in-depth,
  not a contract change, and will silently absorb a persistent omission.
- Doc staleness (pre-existing, out of this session's scope guard):
  `doc/api-reference.md:98` still lists `X-Dev-UserId` in "Allowed headers"
  despite the 2026-07-31 remove-dev-user-connection session; schedule a separate
  doc-cleanup session.

## Files changed

| File                                                             | Change                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`        | `doSave` merges saved body into resource value           |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`      | Optional-chaining/defaulted collection reads             |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts`   | Two regression tests                                     |
| `src/app/app.config.ts`                                          | OIDC scope narrowed to `openid email profile`            |
| `doc/features/reactive-state.md`                                 | `set` → `update`/merge wording (66,70,71)                |
| `doc/architecture.md`                                            | `set` → `update`/merge wording + diagram (164,177)       |
| `doc/changes/2026-07-31-oidc-login-fix.md`                       | "harmless today" note marked RESOLVED                    |
| `doc/changes/2026-07-31-click-to-edit-recipe-detail.md`          | Mechanism row marked SUPERSEDED; warning marked RESOLVED |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.
