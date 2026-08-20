# Session Change Log — 2026-08-19 — Steps Click-to-Edit

- **Date:** 2026-08-19
- **Session type:** Design change — third rollout of the discreet click-to-edit pattern, per-step
- **Scope:** `src/app/features/recipes/recipe-detail/` (steps block, per-step state machine, focused specs), `doc/features/recipe-browsing.md`, `doc/features/discreet-editor-design.md`, `doc/features/reactive-state.md`, `doc/architecture.md`
- **Status:** Implemented and verified (see Verification)

## Problem

The recipe detail page treated Steps as a single multi-field editor with a
chrome **Edit** button and a bordered form ending in **Done**. That broke the
discreet editorial pattern already established by the title and servings: the
content itself was not the edit affordance, and opening the block changed the
interaction and layout model for a commonly edited list. Steps also needed
structural actions that could not safely race a live text draft or an in-flight
full-array PATCH.

## Changes

### Before → After

| Aspect             | Before                                                                                           | After                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| View mode          | One Steps block with an **Edit** button; rows were read-only text                                | Each step's text is a click-to-edit trigger with the shared pencil on hover/focus; owners get quiet ✕/↑/↓ and "+ Add step" view-mode actions; there is no block **Edit** button |
| Editor             | A bordered multi-field steps form with a **Done** button                                         | One clicked row swaps to an auto-grow, borderless textarea in the exact step type with the softened focus ring; sibling triggers and the structural rail stay mounted but inert |
| Keyboard           | The block editor committed through **Done** (or debounce); no per-row keyboard contract          | **Enter** saves and closes; **Shift+Enter** inserts a newline; **Esc** cancels; the sr-only hint states the contract                                                            |
| Structural actions | Add/remove/reorder lived in the block editor and shared its save timing                          | Add/remove/reorder run in view mode and PATCH the full steps array **immediately**; typed content remains debounced                                                             |
| Chrome             | Block-level editor chrome, with its own bordered form and **Done** action                        | The Steps heading owns the save indicator (nothing renders at idle, so no vertical bounce); the backend-error banner sits below the heading                                     |
| Other parts        | Title and servings were discreet; ingredients remained a bordered multi-field form with **Done** | Title and servings remain unchanged; ingredients remains the last bordered form and the next candidate for a future rollout                                                     |

### Design direction

Steps edit **per row**, not per block: one in-place editor is open at a time.
Structural actions PATCH immediately as discrete actions, while typed content
edits stay debounced through the existing serialized save queue. Editors open on
server-confirmed state: opening any editor flushes a pending debounce and awaits
the merge before building the next session's draft, and the continuation checks
the captured route id so a mid-await navigation cannot open an editor on or
merge a PATCH into the new recipe. The live-draft guard keeps rapid structural
actions from re-cloning stale server state, so successive full-array PATCHes are
supersets rather than stale resurrected rows.

The ✕/↑/↓ controls are disabled while a steps save is in flight, and step
triggers are inert while that save is in flight because their view indices are
stale against the live draft. While an editor is open, sibling step text is
`aria-hidden` and the structural rail remains mounted but inert; this reserves
geometry and prevents sibling re-flow. The rail is an overlay with a reserved
gutter spacer on fine pointers and becomes a coarse-pointer horizontal strip,
where hover is unreliable. The "+ Add step" control hides while an editor is
open. The save indicator lives in the Steps heading row, and the error banner
sits below it.

#### Explicit trade-offs and follow-ups

- While an editor is open, sibling step text is `aria-hidden`. Hiding visible
  content from assistive technology is normally discouraged, but these inert
  siblings are non-interactive by design to contain focus and preserve layout
  stability; screen-reader users navigate the list in view mode or via the open
  editor's label.
- Failed **structural** saves revert to server state. The failed draft lives
  only in `editModel`, and the next edit session re-clones server-confirmed
  state. The shared indicator's "Save failed — edits preserved" copy is accurate
  for title/servings, whose editor stays mounted, but not for view-mode
  structural actions; the banner and indicator still communicate the failure,
  and the user re-applies the action.
- Follow-ups: run a real-device pass for pencil/rail alignment on multi-line
  steps; the ingredients editor remains the last bordered form.

## Verification

- `pnpm run test --watch=false --include='src/app/features/recipes/recipe-detail/recipe-detail.spec.ts'` — focused recipe-detail spec green, including per-step keyboard, layout-stability, structural-save, live-draft, route-staleness, and error-scoping coverage.
- Docs were reviewed against the shipped `recipe-detail.ts` and `recipe-detail.html` behavior; no application code or configuration changed in this documentation session.

## Files changed

| File                                                           | Change                                                                                                                                                                                                          |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Replaced the block Steps editor with per-row triggers and auto-grow borderless textareas; added inert sibling/rail behavior, view-mode structural controls, heading-row save chrome, and scoped error placement |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`      | Added `editingStepIndex`, live-draft protection, immediate structural PATCHes, flush-and-await editor transitions, route-id continuation guards, and per-step keyboard/focus handling                           |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | Covered per-step editing, Enter/Shift+Enter/Esc, auto-grow, inert chrome, structural persistence, in-flight disabling, live-draft supersets, route staleness, and error scoping                                 |
| `doc/features/discreet-editor-design.md`                       | Recorded the Steps rollout, per-row guardrail, layout/inertness contract, and pattern status                                                                                                                    |
| `doc/features/reactive-state.md`                               | Documented per-row state, live-draft and flush-and-await behavior, route guards, and error scoping                                                                                                              |
| `doc/features/recipe-browsing.md`                              | Updated the editing model and detail-page states for per-step click-to-edit                                                                                                                                     |
| `doc/architecture.md`                                          | Updated the component tree, detail states, and state-machine flow for per-row Steps editing                                                                                                                     |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.
