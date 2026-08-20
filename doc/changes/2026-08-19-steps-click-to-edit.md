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

| Aspect             | Before                                                                                           | After                                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| View mode          | One Steps block with an **Edit** button; rows were read-only text                                | Each step's text is a click-to-edit trigger with the shared pencil on hover/focus; owners get a quiet hover-revealed ✕/↑/↓ rail and directly visible quiet "+ Add step"/"Add your first step" actions; there is no block **Edit** button |
| Editor             | A bordered multi-field steps form with a **Done** button                                         | One clicked row swaps to an auto-grow, borderless textarea in the exact step type with the softened focus ring; sibling triggers and the structural rail stay mounted but inert                                                          |
| Keyboard           | The block editor committed through **Done** (or debounce); no per-row keyboard contract          | **Enter** saves and closes; **Shift+Enter** inserts a newline; **Esc** cancels; the sr-only hint states the contract                                                                                                                     |
| Structural actions | Add/remove/reorder lived in the block editor and shared its save timing                          | Remove/reorder run in view mode and PATCH the full steps array **immediately**; Add appends an empty row and opens its editor, with non-empty content committed by the 800 ms debounce or Enter                                          |
| Chrome             | Block-level editor chrome, with its own bordered form and **Done** action                        | The Steps heading owns the save indicator (nothing renders at idle, so no vertical bounce); the backend-error banner sits below the heading                                                                                              |
| Other parts        | Title and servings were discreet; ingredients remained a bordered multi-field form with **Done** | Title and servings remain unchanged; ingredients remains the last bordered form and the next candidate for a future rollout                                                                                                              |

### Design direction

Steps edit **per row**, not per block: one in-place editor is open at a time.
Remove/reorder PATCH immediately as discrete actions, while the directly visible
quiet "+ Add step"/"Add your first step" actions append an empty row and open its
editor; non-empty content in the added row commits through the 800 ms debounce or
Enter. Other typed content edits stay debounced through the existing serialized
save queue. When switching from a live steps draft to another part or an
existing-step `startEditingStep()` session, the pending debounce is flushed and the merge is awaited
before building the next session's draft; the continuation checks the captured
route id so a mid-await navigation cannot open an editor on or merge a PATCH into
the new recipe. The live-draft guard keeps rapid structural actions from
re-cloning stale server state, so successive full-array PATCHes are supersets
rather than stale resurrected rows. `onStepAdd()` is the intentional exception
during an in-flight structural save: it preserves the live `editModel`, appends
the empty row, opens its editor, and schedules the new content without awaiting
the existing queue.

The ✕/↑/↓ controls are disabled while a steps save is in flight, and step
triggers are inert while that save is in flight because their view indices are
stale against the live draft. While an editor is open, sibling step text is
`aria-hidden` and the structural rail remains mounted but inert; this reserves
geometry and prevents sibling re-flow. The rail is an overlay with a reserved
gutter spacer on fine pointers and becomes a coarse-pointer horizontal strip,
where hover is unreliable. The directly visible "+ Add step" control hides while
an editor is open. The save indicator lives in the Steps heading row, and the
error banner sits below it.

#### Explicit trade-offs and follow-ups

- While an editor is open, sibling step text is `aria-hidden`. Hiding visible
  content from assistive technology is normally discouraged, but these inert
  siblings are non-interactive by design to contain focus and preserve layout
  stability; screen-reader users navigate the list in view mode or via the open
  editor's label.
- Failed **remove/reorder** saves revert to server state. The failed draft lives
  only in `editModel`, and the next edit session re-clones server-confirmed
  state. The shared indicator's "Save failed — edits preserved" copy is accurate
  for title/servings, whose editor stays mounted, but not for view-mode
  remove/reorder actions; the banner and indicator still communicate the
  failure, and the user re-applies the action. An Add action is different: its
  empty row is an open editor and its non-empty content follows the editor save
  contract.
- Follow-ups: run a real-device pass for pencil/rail alignment on multi-line
  steps; the ingredients editor remains the last bordered form.

## Verification

- `pnpm run test --watch=false --include='src/app/features/recipes/recipe-detail/recipe-detail.spec.ts'` — focused recipe-detail spec green, including per-step keyboard, layout-stability, structural-save, live-draft, route-staleness, and error-scoping coverage.
- Docs were reviewed against the shipped `recipe-detail.ts` and `recipe-detail.html` behavior; no application code or configuration changed in this documentation session.

## Files changed

| File                                                           | Change                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Replaced the block Steps editor with per-row triggers and auto-grow borderless textareas; added inert sibling/rail behavior, view-mode structural controls, heading-row save chrome, and scoped error placement         |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`      | Added `editingStepIndex`, live-draft protection, immediate remove/reorder PATCHes with append-safe Add behavior, flush-and-await editor transitions, route-id continuation guards, and per-step keyboard/focus handling |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | Covered per-step editing, Enter/Shift+Enter/Esc, auto-grow, inert chrome, structural persistence, in-flight disabling, live-draft supersets, route staleness, and error scoping                                         |
| `doc/features/discreet-editor-design.md`                       | Recorded the Steps rollout, per-row guardrail, layout/inertness contract, and pattern status                                                                                                                            |
| `doc/features/reactive-state.md`                               | Documented per-row state, live-draft and flush-and-await behavior, route guards, and error scoping                                                                                                                      |
| `doc/features/recipe-browsing.md`                              | Updated the editing model and detail-page states for per-step click-to-edit                                                                                                                                             |
| `doc/architecture.md`                                          | Updated the component tree, detail states, and state-machine flow for per-row Steps editing                                                                                                                             |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.
