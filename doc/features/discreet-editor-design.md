# Discreet Editorial Editing — the title editor as the base of the design style

> **Status:** the recipe-detail **title editor** is the base pattern of the
> app's editorial design language. This doc records the decisions behind it so
> the style can be extended coherently. Code is the source of truth — if this
> doc disagrees with code, fix the doc.

## Purpose

The title editor started as a one-off restyle (see
`doc/changes/2026-08-06-title-editor-discreet.md`), but the decisions behind it
constitute a new design direction for the app: **discreet editorial editing** —
chrome disappears, the content is the interface, and motion only ever softens
state, never shifts layout. This doc captures those decisions as the base of
the new design style. Future UI work should either follow them or consciously
deviate.

## Principles

1. **Content is the interface.** The editor looks like the content it edits: a
   borderless input typed exactly like the heading, sr-only label/counter/hint,
   a quiet pencil as the only affordance. No boxes, no visible chrome.
2. **Keyboard-first commit.** Enter saves and closes; Esc cancels without
   saving; the 800 ms debounced autosave is the safety net that keeps mouse
   users covered.
3. **Motion softens state, never shifts layout.** 150 ms pencil fade
   (`recipe-detail.html:121`), 200 ms focus-ring color fade
   (`recipe-detail.html:90`). Geometry stays constant — outline width/offset,
   the pencil's inline slot, editor row height, and action rail slot — so
   pending, saved, delete, and undo states never move neighboring content.
4. **Invisibility must not cost accessibility.** Everything hidden is preserved
   for assistive tech: sr-only label + char count + keyboard hint wired via
   `aria-describedby`; the 80-char cap stays hard through the `maxLength`
   validator's emitted `maxlength`; the pencil's 90% touch-state keeps WCAG
   1.4.11 contrast ≥ 3:1; touch targets stay ≥ 44 px.
5. **Editorial type is the component.** The hero title is Bitter display; the
   editor is the same type, so the "box" disappears and only the caret, the
   selection, and the ring signal editing.

## The base pattern (title editor)

### Anatomy

**View mode** (`recipe-detail.html:98-130`): the owner's `h1` contains a native
`<button>` styled as the plain heading. A leaf-green pencil fades in on
hover/focus (`opacity-0 → 100`, 150 ms) and sits at 90% opacity on
coarse-pointer devices. The `h1`'s accessible name is pinned via
`[attr.aria-label]="recipe.title"` so heading navigation still announces the
title. Non-owners get a plain `h1` with no button or icon.

**Edit mode** (`recipe-detail.html:55-97`): the same block is swapped for a
borderless, backgroundless `<input>` in the exact heading type
(`font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl`)
with:

- an `sr-only` label (`for="recipe-title"` — the accessible name stays "Title")
- an `sr-only` live char count (`titleLength() / 80`, `data-test="title-char-count"`)
- an `sr-only` keyboard hint ("Enter to save · Esc to cancel")
- a hard 80-char cap via the `maxLength` validator (the `[formField]`
  directive emits `maxlength="80"` on the DOM input; an explicit template
  attribute is rejected by NG8022)
- a softened, animated focus ring (below)
- a hit area ≥ 44 px (`py-1.5 -my-1.5`) matching the repo's touch floor

### Interaction contract

| Input         | Behavior                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Click title   | Opens the editor, focuses the input                                                                                                                  |
| Typing        | Draft updates `editModel`; the 800 ms debounce PATCHes the single field (serialized queue, "last write wins" — see `doc/features/reactive-state.md`) |
| **Enter**     | `finishEditing('title')` — flushes the debounce, PATCHes if dirty, closes; **the only "done"**                                                       |
| **Esc**       | `cancelEditing('title')` — cancels the pending debounce, restores the last server-confirmed value, closes, returns focus to the trigger              |
| Tab           | Global `:focus-visible` leaf ring (softened for the title, below)                                                                                    |
| Screen reader | "Title, text"; char count + hint announced via `aria-describedby`                                                                                    |

**Esc cannot retract an in-flight PATCH** — once the request has left the
client the server's result still lands; Esc discards the _pending draft_ only.

### The focus ring (softened + animated)

The global ring (`styles.css:27`, solid `leaf`, 2 px + offset) read as a loud
box against a borderless input. The title input overrides it:

```
outline-2 outline-offset-2 outline-transparent transition duration-200 focus-visible:outline-leaf/50
```

- The outline's **geometry never changes**: 2 px solid, offset 2 px, always
  present but transparent by default — focus causes zero layout shift.
- Only the outline **color** animates: transparent → 50%-alpha `leaf` over
  200 ms on `:focus-visible`, fading back on blur (`transition` includes
  `outline-color`).
- `prefers-reduced-motion` collapses the fade to 0.01 ms globally
  (`styles.css:32`).
- The softened ring is scoped to the title input only; other fields keep the
  global solid ring until the pattern is rolled out.

## Decision record

| Decision                                 | Rationale                                                                                           | Consequence / guardrail                                                                               |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Borderless heading-styled input          | The editor should look like the heading it replaces ("more discrete, more similar to the original") | No visible affordance — the caret + ring must carry the "editable" signal                             |
| Sr-only label, char count, keyboard hint | Remove visual chrome without removing the a11y tree                                                 | All wired via `aria-describedby`; count is not `aria-live` (announced on focus only) — see follow-ups |
| **Enter** save & close; **Esc** cancel   | Keyboard-first commit; remove the chrome **Done** button entirely                                   | Mouse-only users rely on the debounce autosave + Enter; see follow-ups                                |
| 800 ms debounced single-field PATCH      | Kept from the prior pipeline; "last write wins" serialized queue                                    | Esc discards drafts only; in-flight PATCHes still land                                                |
| 80-char cap via `maxLength` validator    | `[formField]` emits `maxlength` on the DOM input; explicit template attribute rejected by NG8022    | Cap stays hard without a JS length guard in `buildPatch`                                              |
| Softened animated focus ring (`leaf/50`) | Solid ring is too loud on a borderless input; fade communicates focus without a box                 | Constant geometry, color-only transition, reduced-motion honored                                      |
| Pencil at 90% on coarse pointers         | Touch has no hover; 60% failed WCAG 1.4.11 (≈2.1:1), 90% holds ≥ 3:1                                | `pointer-coarse:opacity-90`, always-on for touch users                                                |
| Hit area ≥ 44 px via `py-1.5 -my-1.5`    | Repo touch floor (recipe-browsing.md:89) without shifting the title's visual position               | Negative margin keeps layout identical to view mode                                                   |

## Extending the style (rollout guardrails)

The servings (portion) editor was converted to the discreet pattern on the same
day as the title (see `doc/changes/2026-08-06-servings-click-to-edit.md`): same
borderless disguise, Enter/Esc, softened ring, and pencil. Ingredients and steps
now edit per row. The ingredients ledger remains a bordered box, but its rows
use the discreet field treatment inside that box. The steps editor was converted
to per-step discreet editing on 2026-08-19 (see
`doc/changes/2026-08-19-steps-click-to-edit.md`), and ingredients followed on
2026-08-20 (see `doc/changes/2026-08-20-ingredient-click-to-edit.md`). When
rolling out the discreet style:

- **Per-part, per-block:** title and portion each have their own
  `data-test="edit-<part>"` hook and `startEditing` pipeline; extend one block
  at a time. Ingredients and Steps are the per-row exceptions: each ingredient
  row uses `data-test="edit-ingredient"` via `startEditingIngredient`, and each
  step's text uses `data-test="edit-step"` via `startEditingStep`; neither is a
  block editor.
- **Hit areas for small text:** the title's line box is ~32 px; the portion row
  was ~20 px and needed explicit padding to stay ≥ 24 px (WCAG 2.5.8) or the
  repo's 44 px floor — the servings roll-out applied the 44 px floor on a
  `text-sm` line via `py-3 -my-3` (44 px hit area + ring box, visual line
  unchanged; see `doc/changes/2026-08-06-servings-click-to-edit.md`).
- **One icon language:** same pencil, same 150 ms fade, same `group` pattern —
  the affordance must read as a system.
- **Ingredient box guardrail:** the ingredient list keeps one bordered box as
  the visual definition of the ledger. Do not add borders around each field or
  row; the box, not each field, defines the ingredient-list design.
- **Heading-name pin:** recurs only if a future click-to-edit target is itself
  a heading (e.g., the "Steps" `h2` — pin its accessible name the same way).
- **Multi-field parts — resolved for steps (2026-08-19):** steps edit **per row**, not per block: one in-place editor at a time (the other rows' triggers and the structural toolbar stay **mounted but inert** — `invisible`/`aria-hidden`/`pointer-events-none` — so no sibling row re-flows), Enter saves & closes, Shift+Enter inserts a newline, Esc cancels; remove/reorder are grouped view-mode toolbar buttons in a stable responsive grid (hover-revealed on fine pointers and always available on coarse pointers) that PATCH the full steps array **immediately** (discrete actions), while the quiet visible "+ Add step"/"Add your first step" buttons append an empty row and open its editor, with non-empty content committed through the 800 ms debounce or Enter; the move/remove buttons are disabled while a steps save is in flight (their view indices are stale vs the live draft); a live-draft guard prevents lost updates during in-flight saves.
- **Multi-field parts - resolved for ingredients (2026-08-20):** ingredients
  edit **per row**, not per block: one row editor is open at a time, and the
  name, quantity, and unit fields are editable together. Enter saves and closes;
  Esc cancels only the pending debounce and restores the server-confirmed row;
  it cannot retract an in-flight PATCH. Typed changes use the 800 ms debounce
  and save the complete ingredients array. Add, remove, and reorder
  use the shared Steps structural interaction model: Lucide Plus, ArrowUp,
  ArrowDown, and X icon-only buttons with accessible labels, 44 px hit areas,
  fine-pointer hover reveal, and coarse-pointer visibility. Remove and reorder
  PATCH immediately; Add only appends and opens an empty row. Keep the
  minimum-one-row guard, and keep sibling rows and controls mounted but inert
  while one row is open. Validation blocks saves for blank or overlong names,
  non-finite quantities, quantities below `MIN_QUANTITY = 0.0001`, and invalid
  units. The bordered ingredient box remains the visual container; individual
  fields do not become separately bordered controls.
- **The focus ring rolls out with the pattern:** apply the same
  `outline-transparent transition duration-200 focus-visible:outline-leaf/50`
  recipe (or tune the alpha) to each discreet editor for a consistent ring.
- **Row actions — resolved for touch (2026-08-22):** ingredient and step
  structural actions keep the fine-pointer desktop rail discreetly hidden until
  row hover/focus, while `(hover: none) and (pointer: coarse)` exposes one
  ellipsis trigger per owner row. The trigger opens one fixed, viewport-clamped
  action panel at a time; it does not change row layout. Escape, outside
  activation dismisses it and returns focus to its trigger. Scrolling dismisses
  it intentionally without stealing focus, so an offscreen trigger is never
  focused. The
  panel is transient UI state, not edit/save state, and is cleared on editing,
  route, ownership, or structural-save changes so an index cannot become stale.
  Every action remains a 44 px keyboard target, and reduced motion collapses the
  transitions without changing the layout contract.
- **Recipe actions and books:** the title-adjacent owner action slot remains a
  stable 44 px disclosure trigger. Its fixed, touch-safe panel combines the
  existing soft-delete action with the multi-select BookPicker. Attached active
  books occupy a reserved slot between the title and servings; loading, sparse
  cursor pages, and relationship errors never move the title editor's focus
  geometry. Book relationship changes are server-confirmed and serialized per
  recipe/book pair, while the create modal closes only after create and attach
  complete successfully.
- **Lifecycle feedback:** saving is announced by the scoped save indicator;
  deletion and Undo use the eager global toast boundary. The toast owns
  status/pending/success/error presentation, while the coordinator owns the
  mutation and operation identity. Dismiss and Undo keep 44 px targets, clear
  accessible labels, and focus restoration; a stale operation never restores
  focus to a removed or offscreen row.

### Pattern status

| Part        | Status     | Notes                                                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Title       | Rolled out | 2026-08-06 — base pattern                                                                                                                                                                                                                                                                                                                                                          |
| Servings    | Rolled out | 2026-08-06 — `text-sm` line: 44 px hit area via `py-3 -my-3`; `no-spinner` utility hides number arrows                                                                                                                                                                                                                                                                             |
| Ingredients | Rolled out | 2026-08-20 - per-row name/quantity/unit editor; Enter/Esc, debounced full-array typed saves, immediate remove/reorder saves, Add-through-editor behavior, Lucide icon rail, and bordered-box guardrail (see doc/changes/2026-08-20-ingredient-click-to-edit.md)                                                                                                                    |
| Steps       | Rolled out | 2026-08-19 — per-step click-to-edit; Enter save-close, Shift+Enter newline, Esc cancel; grouped responsive toolbar with icon controls and immediate remove/reorder PATCHes; quiet visible "+ Add step" opens an empty row whose non-empty content commits by debounce or Enter; auto-grow textarea keeps the row height stable (see doc/changes/2026-08-19-steps-click-to-edit.md) |

## Books interaction extension

The title-adjacent owner disclosure reserves a stable 44px slot and contains
Delete plus Add/remove books. The picker is a labelled, non-modal popover rather
than a menu or dialog: it is viewport-clamped, anchored to the trigger, uses
ordinary Tab order, and on narrow screens has an internal `max-h-[70vh]`
scroller. Coarse-pointer devices expose controls without relying on hover; the
choice is capability-based (`hover: none` and `pointer: coarse`), not a
viewport-width guess.

The create/edit modal is `role="dialog"` with `aria-modal="true"`, labelled
description, 44px close control, initial name focus, focus trap, body scroll
lock, inert background, internal narrow-screen scrolling, and stable inline
error/status regions. Escape and outside-pointer dismissal restore focus to the
launcher; if it was destroyed, focus falls back to a visible heading, main
landmark, or body. The picker follows the same restoration/fallback rule and
dismisses on Escape, outside activation, or scroll without focusing an offscreen
trigger. Modal icon choices are radio semantics; picker attachment choices are
checkbox semantics. Attach/detach is immediate but the checkbox and badges change
only from server-confirmed state, with an inline relationship failure per book.

The modal validates required name/icon/color fields and the 256-character name
limit before emitting. Duplicate, validation, and create/edit API failures stay
inline. All book controls preserve geometry and visible focus, and no badge,
selector choice, checkbox, or button is nested inside another interactive element.

### Steps (per-step rollout)

The trigger is each step's text, with the same pencil language as the title and
servings (`aria-label="Edit step N, <text>"`). The editor is an auto-grow,
borderless textarea in the exact step type with the same softened ring. The swap
stays layout-stable through identical `py-2.5 -my-2.5` boxes. Its sr-only hint
reads "Enter to save · Shift+Enter for a new line · Esc to cancel".

While an editor is open, the sibling triggers and structural toolbar stay mounted
but inert (geometry reserved — no sibling re-flow), and the visible "+ Add step"
button hides. The move/remove buttons are disabled while a steps save is in flight.
The list renders the live draft while an editor is open or a structural save is in flight (`@let`). The quiet
visible "+ Add step"/"Add your first step" buttons append an empty row and open
its editor; non-empty content is committed through the 800 ms debounce or Enter.
Remove/reorder PATCH the full steps array immediately. Switching from a live
steps draft to another part editor or an existing-step `startEditingStep()`
session flushes and awaits
the merge so the new session starts from server-confirmed state, with the
route-id continuation guard. `onStepAdd()` is the intentional exception during
an in-flight structural save: it preserves `editModel` through
`hasLiveStepsDraft()`, appends the empty row, opens its editor, and schedules the
new content without awaiting the existing queue. The save indicator lives in the
Steps heading row and renders nothing at idle (no vertical bounce); the error
banner sits below the heading.

## Open follow-ups (not changed)

- **Mouse-only close affordance:** the title editor has no visible way to
  close — a mouse user types, the debounce auto-saves, but the editor stays
  open until Enter (or Esc). If this bites: blur-to-close or a quiet dismiss.
- **Live char-count feedback:** the sr-only counter is not `aria-live`; add
  `aria-live="polite"` if per-keystroke feedback is wanted (or announce only at
  the limit to avoid chatter).
- **IME composition:** Enter while composing an IME suggestion saves-and-closes
  mid-composition; guard later with a `compositionend` check if it bites.
- **Real-device pass:** verify the caret/focus-ring affordance reads as
  "editable" on a real device before extending the pattern.

## Cross-references

- Session logs: `doc/changes/2026-08-06-title-click-to-edit.md` (view-mode
  trigger), `doc/changes/2026-08-06-title-editor-discreet.md` (editor restyle,
  Done removal, focus ring), `doc/changes/2026-08-19-steps-click-to-edit.md`
  (per-step rollout), `doc/changes/2026-08-20-ingredient-click-to-edit.md`
  (per-ingredient-row rollout)
- Feature docs: `doc/features/recipe-browsing.md` (editing model, design
  tokens), `doc/features/reactive-state.md` (per-part edit state machine,
  debounced PATCH queue), `doc/features/iconography.md` (Lucide action standard)
- Code: `src/app/features/recipes/recipe-detail/recipe-detail.html`,
  `recipe-detail.ts` (`finishEditing`, `cancelEditing`),
  `src/styles.css` (design tokens, global focus ring, reduced-motion)
