# Session Change Log — 2026-08-06 — Click-to-Edit Recipe Title

- **Date:** 2026-08-06
- **Session type:** Design change (pilot of the click-to-edit pattern on the title only)
- **Scope:** `src/app/features/recipes/recipe-detail/` (`recipe-detail.html`, `recipe-detail.ts` comment, `recipe-detail.spec.ts`), `doc/architecture.md`, `doc/features/recipe-browsing.md`
- **Status:** Implemented and verified (see Verification)

## Problem

The recipe detail page showed a chrome "Edit" button beside every editable
value. The user wants a cleaner, more editorial look: click the element itself
to edit it. This session pilots the pattern on the **title only**; portion,
ingredients, and steps keep their Edit buttons until the pattern is proven.

## Changes

### Before → After (title)

| Behavior   | Before                                                              | After                                                                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Affordance | "Edit" bordered button in a flex row beside the `h1` (html:104-119) | The owner's `h1` contains a native `<button>` styled as the plain heading; a leaf-green pencil fades in on hover/focus-visible and is subtly visible (90% — keeps WCAG 1.4.11 non-text contrast ≥ 3:1) on coarse-pointer touch devices       |
| Activation | Click the Edit button → `startEditing('title')`                     | Click the title itself → `startEditing('title')` (same pipeline: debounced single-field PATCH, Done, focus mgmt)                                                                                                                             |
| A11y       | `h1` = recipe title; separate button announces "Edit title"         | Same accessible behavior, preserved explicitly: the `h1`'s accessible name is pinned via `[attr.aria-label]="recipe.title"` (a name-from-content heading would otherwise inherit the button's name); the button still announces "Edit title" |
| Touch      | `min-h-11` (44px) button                                            | `py-1.5 -my-1.5` on the trigger keeps the hit area ≥ 44px (repo floor, recipe-browsing.md:89) without shifting the title's visual position                                                                                                   |
| Non-owner  | No Edit button; plain `h1`                                          | Same — plain `h1`, no button, no icon (tests pin this)                                                                                                                                                                                       |
| Hook       | `data-test="edit-title"` on the Edit button                         | Kept verbatim on the title button — `closeEditor` focus-return (recipe-detail.ts:237) and 17 spec references (13 `.click()` calls + 2 existence/null assertions + 2 selector queries from the new pinning tests) depend on it                |

The edit-mode UI (save indicator, debounced PATCH) is unchanged — only the
view-mode trigger changed. **Follow-up (same day):** the title editor's chrome
was restyled into a discreet, borderless heading-style editor with Enter/Esc —
see `doc/changes/2026-08-06-title-editor-discreet.md`.

### Design direction

The title is the hero of the page; the affordance is deliberately quiet. On
fine pointers the default state is visually identical to the non-owner's.
Hover or keyboard focus reveals a small leaf-green pencil (lucide path, inline
SVG — no icon dependency) with a 150 ms fade; the title text never changes
color, so the pencil is the only feedback. The pencil occupies its inline slot
even when invisible (`opacity-0`), so the text never shifts. Touch devices get
`pointer-coarse:opacity-90` (subtle always-visible pencil) because they have no
hover state — 90% keeps the effective contrast above WCAG 1.4.11's 3:1 (the
initial 60% idea failed review: it blended to ≈ 2.1:1).
`group-focus-visible` + the global `:focus-visible` outline cover keyboard
users.

## Verification

- `pnpm run test --watch=false` — full suite green, including three new tests.
- `pnpm run test --watch=false --include='src/app/features/recipes/recipe-detail/recipe-detail.spec.ts'` — focused spec green.
- `pnpm run build` — production build green (first AOT compile of an inline SVG; lazy chunk gains ~300–500 B uncompressed); budgets unchanged.
- Browser (dev): sign in as the owner, open a recipe detail, hover the title → pencil appears; click the title → editor opens with the input focused; type + Done → PATCH fires and the view shows the new title. Tab to the title button and press Enter → editor opens; after Done, focus returns to the title button. Screen reader: heading navigation announces the recipe title, and the "Edit title" button is reachable via both Tab and the virtual cursor. View as a non-owner → title is a plain heading. Touch-emulated device → subtle pencil (90%) visible before tap.
- Deployment: standard S3/CloudFront publish per `doc/architecture.md:348` (new content-hashed chunk + revalidated `index.html`); no new invalidation paths required — the existing `/*` purge on deploy is unchanged.

## Files changed

| File                                                           | Change                                                                                         |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Title view-mode trigger is a button inside the `h1`; heading name pinned; pencil affordance    |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`      | Comment-only: `closeEditor` focus-return description                                           |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | Three tests pinning the trigger structure, heading name, non-owner plain heading, focus return |
| `doc/architecture.md`                                          | Diagram + states wording: title is click-to-edit, other parts keep Edit buttons                |
| `doc/features/recipe-browsing.md`                              | Editing-model wording: title is click-to-edit, other parts keep Edit buttons                   |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.

## Related findings / follow-ups (not changed this session)

- **Pattern rollout guardrails:** the portion (servings) part was converted on
  the same day — see `doc/changes/2026-08-06-servings-click-to-edit.md` (it
  applied the 44 px floor on a `text-sm` line via `py-3 -my-3`). The remaining
  parts (ingredients/steps) still use the button-inside-element pattern; each
  part keeps its own `data-test="edit-<part>"` hook and `startEditing`
  pipeline, so the change is per-template-block. Before rolling out further,
  record: (a) a hit-area strategy for `text-sm` parts — the title's line box is
  ~32px; the portion row was ~20px and needed explicit padding to stay ≥ 24 px
  (WCAG 2.5.8) or the repo's 44px floor; (b) one icon language — same pencil,
  same 150 ms fade, same `group` pattern — so the affordance reads as a system;
  (c) the heading-name pin recurs only if a future click-to-edit target is
  itself a heading (e.g., the "Steps" `h2` — pin its accessible name the same way).
- **Hybrid-device caveat:** `pointer-coarse` matches the _primary_ pointer type.
  On typical touch-and-mouse hybrids the primary pointer is fine, so the pencil
  stays at 100% on hover; the 90% cap applies only on coarse-primary,
  hover-capable devices (e.g., some Windows touch laptops in tablet mode) —
  accepted, negligible, and still above the 3:1 contrast floor.
- **Real-device pass:** before the first extension, verify with a real-device
  pass (mouse hover, touch tap, keyboard tab, screen-reader heading navigation
  - virtual-cursor reachability of the "Edit title" button). When the pattern
    is rolled out beyond the title, consider adding an axe-core / Playwright
    accessible-name assertion to the e2e layer.
