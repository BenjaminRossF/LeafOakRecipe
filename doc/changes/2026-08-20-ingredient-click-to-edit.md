# Session Change Log - 2026-08-20 - Ingredients Click-to-Edit

- **Date:** 2026-08-20
- **Session type:** Design change - fourth rollout of the discreet click-to-edit pattern, per ingredient row
- **Scope:** `src/app/features/recipes/recipe-detail/` (shipped ingredient row editor, structural actions, validation, save/error behavior and focused specs), current feature and architecture documentation
- **Status:** Implemented and verified (see Verification)

> **Convention:** Code is the source of truth. If this log or any current feature or architecture doc disagrees with `recipe-detail.ts`, `recipe-detail.html`, or the focused specs, fix the documentation.

## Problem

The recipe detail page treated Ingredients as one block editor with a bordered
form and a block-level Edit/Done interaction. That did not match the per-row
editing model already established for Steps, and it made a small ingredient
change open unrelated rows and controls. The ingredient ledger also needed
structural actions, field validation, and full-array save behavior without
changing the API, authentication, or CORS boundary.

## Changes

### Before -> After

| Aspect            | Before                                                              | After                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| View mode         | One Ingredients block with an Edit action; rows were read-only text | Each ingredient row is a click-to-edit trigger with the shared pencil affordance. Owners also get icon-only Add, Move up, Move down, and Remove actions.                                                              |
| Editor            | One bordered multi-field form ending in Done                        | The ledger box remains bordered, but one row at a time swaps to a borderless three-field editor for name, quantity, and unit. The box, not each field, defines the ingredient-list visual design.                     |
| Open state        | The block editor controlled the whole ingredient list               | `editingIngredientIndex` identifies the only open row. Sibling triggers and structural rails stay mounted but inert, preserving layout and preventing index races.                                                    |
| Keyboard          | Save and close through Done or debounce                             | Enter saves and closes the row. Esc cancels the pending draft, restores the server-confirmed values, and returns focus to the row trigger.                                                                            |
| Typed save        | Block-level edit timing                                             | Name, quantity, and unit changes use the 800 ms debounce and send one complete ingredients array PATCH. Intermediate keystrokes collapse into one queued save.                                                        |
| Structural save   | Add/remove/reorder shared the block editor flow                     | Add only appends and opens a default empty row; valid content in that row saves by debounce or Enter. Remove and reorder are view-mode icon actions that PATCH immediately; the last remaining row cannot be removed. |
| Responsive layout | Ingredients participated in the old detail ordering                 | Mobile order is title/servings, ingredients, then steps. Desktop keeps the ingredients ledger in the right sticky panel beside the content column.                                                                    |
| Icons             | Text or block-level editing chrome                                  | New ingredient actions follow `doc/features/iconography.md`: Lucide Pencil, Plus, ArrowUp, ArrowDown, and X, with accessible labels, pointer titles, visible focus, and 44 px hit areas.                              |

### Interaction Contract

- Owners click an ingredient row to open that row's name, quantity, and unit
  fields. Only one ingredient row or other recipe part can be active at once.
- Empty or whitespace-only names, names over 60 characters, non-finite
  quantities, quantities below `MIN_QUANTITY = 0.0001`, and unsupported units
  are invalid. Invalid drafts remain open and do not PATCH; Enter also refuses
  to close them.
- Valid typed changes schedule a debounced full-array ingredients PATCH after
  800 ms. The save indicator and error banner stay scoped to the Ingredients
  ledger.
- Add only appends `{ name: '', quantity: 1, unit: 'g' }` and opens the new row;
  Add itself does not PATCH. Its valid content follows the same debounce or
  Enter contract.
- Remove and reorder operate on the server-confirmed collection, save the full
  array immediately, and are disabled while a save is in flight. Remove is
  disabled when only one ingredient remains.
- The shared serialized `saveQueue` preserves request order within one browser.
  A successful response is merged into the resource. If a response omits the
  ingredients array, the submitted patch is used as the ingredient fallback;
  an explicit empty array remains authoritative.
- A 400 from row text keeps that row editor open with its draft and the server
  message. A 400 from editor-less remove/reorder has no row editor or draft to
  preserve; the next structural action starts from server-confirmed state.
  A 404 shows "This recipe no longer exists" and navigates to `/recipes`.
  Other failures, including a 401 that remains after the API layer's
  refresh-and-retry, preserve an active row draft when one exists; an
  editor-less structural failure is likewise based on server-confirmed state
  for the next structural action.
- Esc cancels only a pending debounce and cannot retract an in-flight PATCH; a
  request that already left the client still merges when it resolves.

### Responsive Layout Decision

The DOM order is title/servings, Ingredients, then Steps. On mobile this is the
reading and interaction order. At the desktop breakpoint, CSS places the
bordered Ingredients ledger in the right column with `sticky` positioning;
title/servings and Steps remain in the left content column. The ingredient box
does not move or gain per-field borders when a row opens.

### Icon Standard

Ingredient actions use the repository standard in
`doc/features/iconography.md`. Lucide components are imported by the owning
standalone component and rendered with attribute syntax. Pencil is the quiet
row-edit affordance; Plus adds a row; ArrowUp and ArrowDown reorder; X removes
a row. Buttons remain icon-only, while `aria-label` and `title` carry the
meaning. Fine-pointer rails may fade in; coarse-pointer controls remain visible.

### Explicit Trade-offs

- **One-row editor:** editing one row at a time keeps the ledger readable and
  prevents stale row indices, but editing several ingredients requires reopening
  each row.
- **Minimum-one-row remove guard:** an ingredient list cannot be emptied by
  Remove. An empty recipe can still be populated through Add when no rows exist.
- **Mouse debounce and keyboard close:** mouse users get an 800 ms safety-net
  save, but the row remains open until Enter or Esc; there is no visible Done
  control.
- **Complete-array last-write-wins:** the backend fetches and writes the full
  recipe. The browser queue serializes this client's requests, but independent
  clients can still overwrite one another's complete ingredient arrays.
- **Unchanged authentication/CORS/backend boundary:** no auth, interceptor,
  API contract, CORS, or backend behavior changed. The feature still uses
  `RECIPE_API`; bearer-token handling and the API layer's 401 retry remain
  outside the component.

## Verification

- `pnpm exec prettier --check doc/features doc/architecture.md doc/plan.md src/app/features/recipes/recipe-detail` - passed; all checked files were formatted.
- `pnpm run test --watch=false --include='src/app/features/recipes/recipe-detail/recipe-detail.spec.ts'` - focused recipe-detail spec passed, including ingredient row editing, validation, keyboard close, icon actions, immediate remove/reorder saves, queue serialization, partial responses, and scoped errors.
- A documentation search over current `doc/features/*.md` and `doc/architecture.md` found no current ingredient block Edit/Done claim. Historical `doc/changes/*` Before sections were not rewritten.

## Files Changed

| File                                                 | Change                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `doc/features/discreet-editor-design.md`             | Marked Ingredients rolled out; recorded the one-row contract, icon rail, keyboard/save behavior, validation, and bordered-box guardrail.                                                                                                |
| `doc/features/reactive-state.md`                     | Documented `editingIngredientIndex`, `displayedIngredients`, `hasLiveIngredientsDraft`, full-array saves, immediate remove/reorder saves, serialized queue behavior, partial-response fallback, error semantics, and effect exclusions. |
| `doc/features/recipe-browsing.md`                    | Corrected mobile order, preserved the desktop sticky right panel, replaced ingredient block-editor claims with per-row actions, and referenced the icon standard.                                                                       |
| `doc/architecture.md`                                | Updated the component tree, owner-action flow, save diagram, states, and state-machine description for per-row Ingredients alongside per-row Steps.                                                                                     |
| `doc/changes/2026-08-20-ingredient-click-to-edit.md` | Added this dated session log.                                                                                                                                                                                                           |

No application code, tests, API implementation, auth configuration, CORS
configuration, or historical change log was changed in this documentation task.
