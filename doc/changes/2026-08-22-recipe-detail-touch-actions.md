# Session Change Log — 2026-08-22 — Recipe-detail Touch Actions

- **Date:** 2026-08-22
- **Session type:** Interaction change — explicit touch disclosure for recipe-row actions
- **Scope:** `src/app/features/recipes/recipe-detail/` and the shared motion/capability CSS; current feature and architecture documentation
- **Status:** Implemented; the verification figures below are historical for the
  iPad refinement snapshot documented by this note.

## Problem

Ingredient and step structural controls were discoverable through the desktop
hover rail, but hover is not available on touch devices. The touch solution
needed to preserve the discreet desktop treatment, row geometry, keyboard
accessibility, and the existing owner-only mutation boundary.

## Changes

- Owner ingredient and step rows expose a Lucide ellipsis trigger only when the
  exact `(hover: none) and (pointer: coarse)` capability query matches. Fine
  pointers retain the hover/focus desktop rail; this is not selected by screen
  width, so hybrid trackpads retain desktop behavior.
- `touchActionsTarget` stores transient typed `{ part, index }` disclosure state
  separately from edit and save state. Only one row panel is open at a time.
  Opening another switches the target; activating the same trigger closes it.
- The fixed action panel is clamped to the viewport with an 8 px margin. Its
  CSS width is `w-40` (160 px), capped by `max-w-[calc(100vw-1rem)]`; 140 px is
  the panel-height bound used for viewport top-coordinate clamping, while the
  current content remains below that bound. It overlays rather than shifting
  row layout or adding document height.
- Escape and outside pointer activation dismiss the panel without saving and
  return focus to the originating trigger. Scrolling dismisses it intentionally
  without stealing focus, so an offscreen trigger is never focused. Editing,
  structural saves,
  route changes, and ownership loss invalidate the target without restoring
  focus, preventing stale-index actions.
- Triggers use contextual labels, `aria-expanded`, and `aria-controls`; each
  panel is a labelled `role="group"` with hidden/inert closed state. Actions
  keep 44 px targets and normal Tab navigation. Reduced motion removes the
  transitions without changing geometry or focus behavior.

## Follow-up iPad Interaction Refinement

The first touch pass still exposed two desktop-oriented visual affordances on
iPad Safari: pencil icons could remain visible after Safari synthesized hover,
and hover colors could remain visually dominant while a control was being
pressed. The follow-up refinement makes touch intent explicit without changing
the desktop interaction model.

- Added the `recipe-edit-pencil` capability class. Pencil icons remain visible
  for fine-pointer hover/focus-visible interactions and stay hidden for
  `(hover: none) and (pointer: coarse)` devices.
- Added coarse-touch `:active` feedback for links and enabled buttons. Pressed
  controls receive a darker filtered appearance and a subtle one-pixel press
  offset, including recipe cards, text actions, filled buttons, and icon-only
  controls.
- Kept the feedback CSS capability-scoped, so desktop hover states and the
  editorial visual language remain unchanged.

## Boundary

`RecipeDetail` still uses the existing `RECIPE_API` port, ownership checks,
serialized save behavior, and existing per-part PATCH payloads. No API, auth,
interceptor, CORS, backend, or AWS/frontend-topology behavior changed.

## Verification

- Focused recipe-detail tests cover typed disclosure state, one-open-row
  switching, focus restoration, accessibility attributes, invalidation, owner
  scoping, capability classes, 44 px targets, Escape, outside activation, and
  stale structural-save behavior.
- Historical verification for the iPad refinement snapshot: 177 focused recipe-detail tests
  passed, 255 tests passed across the full suite, production build passed with
  a 490.79 kB initial bundle, and changed-file Prettier checks passed. These figures
  describe that prior snapshot only and are not current branch evidence. For current
  verification, see the [soft-delete change note](./2026-08-22-recipe-soft-delete.md)
  and the [final fix report](../../.superpowers/sdd/plan/final-fix-report.md).
- Live authenticated iPad Safari verification remains unavailable because no
  Cognito test session was available in the execution environment.
- Markdown formatting/checks were run for the changed documentation files.

## Files Changed

| File                                                           | Change                                                                                                       |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `doc/features/reactive-state.md`                               | Documented transient disclosure state, reset/invalidation, positioning, focus, and stale-index protection.   |
| `doc/features/discreet-editor-design.md`                       | Added the touch disclosure, desktop capability, layout, keyboard, target-size, and reduced-motion contracts. |
| `doc/features/iconography.md`                                  | Added the Lucide ellipsis, contextual label, ARIA, labelled-group, and Tab-navigation contract.              |
| `doc/architecture.md`                                          | Added row-action architecture and recorded the unchanged API/auth/backend/AWS boundary.                      |
| `doc/changes/2026-08-22-recipe-detail-touch-actions.md`        | Added this dated change note.                                                                                |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Hid pencil affordances on coarse touch and retained explicit touch action controls.                          |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | Updated pencil capability assertions and retained interaction regression coverage.                           |
| `src/styles.css`                                               | Added touch-only pencil visibility and pressed-state feedback for links/buttons.                             |

No API implementation, auth configuration, backend, AWS infrastructure, or plan
file was changed by this documentation update.
