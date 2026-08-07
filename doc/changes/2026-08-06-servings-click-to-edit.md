# Session Change Log — 2026-08-06 — Click-to-Edit Servings (meta split)

- **Date:** 2026-08-06
- **Session type:** Design change (second rollout of the discreet click-to-edit pattern — after the title)
- **Scope:** `src/app/features/recipes/recipe-detail/` (`recipe-detail.html` servings block + counts line, `recipe-detail.spec.ts`), `src/styles.css` (`no-spinner` utility), `doc/features/recipe-browsing.md`, `doc/features/discreet-editor-design.md`, `doc/architecture.md`
- **Status:** Implemented and verified (see Verification)

## Problem

The recipe detail page showed the combined meta line "2 servings · 2 ingredients ·
2 steps" with a chrome **Edit** button beside it. Following the title's
click-to-edit pattern (`2026-08-06-title-click-to-edit.md`,
`2026-08-06-title-editor-discreet.md`), the user asked to: split the meta line
into two parts — servings on top, ingredient/step counts below near the steps and
ingredients content; delete the Edit button; make the servings click-to-edit like
the title; and use the title's discreet editor design (a discreet box with the
animated focus ring).

## Changes

### Before → After (servings + meta)

| Aspect        | Before                                                                                                                        | After                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Meta line     | One combined line under the title: "2 servings · 2 ingredients · 2 steps"                                                     | **Split:** "2 servings" stays up top (below the title); "2 ingredients · 2 steps" moves below the Steps section (before the footer divider), near the steps/ingredients content (`data-test="part-counts"`). The counts line renders in view and edit modes (server-confirmed counts — a deliberate change from the old meta, which hid while the portion editor was open)                                                                                                                                                                               |
| Edit button   | Bordered **Edit** button beside the meta line (`data-test="edit-portion"`, aria-label "Edit servings")                        | **Removed.** The servings text itself is the trigger: a native `<button data-test="edit-portion">` styled as the muted meta text with the title's quiet leaf pencil (150 ms fade, 90% on coarse pointers); non-owners get a plain muted span. The `data-test="edit-portion"` hook is kept verbatim (focus-return + existing spec refs depend on it); the accessible name carries the resting value (`aria-label="Edit servings, 2"`)                                                                                                                     |
| Editor        | Bordered form: `rounded-lg border border-sage bg-surface px-3 py-2` number input + visible "Servings" label + **Done** button | Discreet disguise (title pattern): borderless, backgroundless `text-sm tabular-nums text-ink-muted` input (`w-20 rounded-sm`) with a static `aria-hidden` "servings" suffix, sr-only label + "Enter to save · Esc to cancel" hint (`aria-describedby`), native number spinners hidden (`no-spinner` utility), softened animated focus ring (`outline-leaf/50`, 200 ms fade), hit area ≥ 44 px (`py-3 -my-3`), `mt-3` wrapper matching the trigger so the swap never shifts the servings line; `items-center` row (padded-input baselines are unreliable) |
| Keyboard      | Save only via **Done** (or the 800 ms debounce)                                                                               | **Enter** → save & close (`finishEditing('portion')`); **Esc** → cancel without saving (`cancelEditing('portion')`). Same contract as the title, incl. "Esc cannot retract an in-flight PATCH"                                                                                                                                                                                                                                                                                                                                                           |
| Save pipeline | Debounced single-field `{ portion_number }` PATCH, serialized queue, save indicator, error banner                             | Unchanged (`recipe-detail.ts` untouched)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Other parts   | Ingredients / steps editors keep their bordered forms and Edit buttons                                                        | Unchanged (ingredients / steps are the next rollout candidates)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Design direction

The servings editor is the second application of the discreet editorial editing
style (`doc/features/discreet-editor-design.md`). The editor is the content: a
borderless number input in the exact meta-text type with the word "servings"
beside it, so the caret, the selection, and the softened focus ring are the only
signals. The focus-ring geometry is identical to the title's (44 px box, constant
outline width/offset, `rounded-sm` corners, color-only 200 ms fade) so the
"discreet box" reads as the same component. The pencil affordance reuses the
title's icon language verbatim, and the trigger's accessible name embeds the
resting count ("Edit servings, 2") so screen readers announce the value without
opening the editor. The `no-spinner` utility keeps the native number-input arrows
from breaking the text disguise; the 44 px hit area on a `text-sm` line uses
`py-3 -my-3` (the title uses `py-1.5 -my-1.5` on its `text-2xl` line — same 44 px
floor, per `recipe-browsing.md`). The `mt-3` wrapper matches the trigger's
margin, so the trigger→editor swap never shifts the servings line (design
principle 3; the save-indicator row above the editor still adds height, as with
the title). The editor row uses `items-center` rather than `items-baseline` — a
padded input's computed baseline is its bottom margin edge, so baseline
alignment would ride the number high against the static "servings" suffix.

## Verification

- `pnpm run test --watch=false` — full suite green (96 tests), including seven new servings specs.
- `pnpm run test --watch=false --include='src/app/features/recipes/recipe-detail/recipe-detail.spec.ts'` — focused spec green (45 tests).
- `pnpm run build` — production build green; no new imports or dependencies; budgets unchanged. Initial chunk is 433.05 kB raw / 103.42 kB transfer — the ~265 kB figure in AGENTS.md was likely a gzip/transfer measurement; the budget is 500 kB warn / 1 MB error and the build is green.
- Browser (dev): sign in as the owner, open a recipe detail → "2 servings · 2 ingredients · 2 steps" is gone; the upper area shows "2 servings" with a pencil on hover, and "2 ingredients · 2 steps" sits below the steps. Click "2 servings" → the text becomes a borderless number input with "servings" beside it and the caret in place; the "servings" suffix aligns with the number vertically (`items-center`); type + **Enter** → PATCH fires and the view shows the new count; type + **Esc** → editor closes, focus returns to the servings trigger, no PATCH fires; **Tab** focus shows the softened leaf ring; screen reader announces "Edit servings, 2" on the trigger and "Servings, spinbutton" + the keyboard hint via `aria-describedby` on the input; non-owner sees plain muted "2 servings" text.
- Deployment: standard S3/CloudFront publish per `doc/architecture.md:348`; no new invalidation paths (existing `/*` purge unchanged).

## Files changed

| File                                                           | Change                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Servings block replaced with the discreet trigger/editor (`data-test="edit-portion"`, `#recipe-portion`, `#portion-edit-hint`, Enter/Esc); counts line `data-test="part-counts"` inserted below the Steps section; Edit button removed |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`      | **Untouched** — the existing per-part `'portion'` state machine is reused verbatim                                                                                                                                                     |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | Seven new tests: meta split, trigger + pencil, non-owner, editor disguise, Enter save-and-close, Esc cancel-and-close, Enter-unchanged close                                                                                           |
| `src/styles.css`                                               | New `no-spinner` `@utility` (hides native number-input arrows for the text disguise)                                                                                                                                                   |
| `doc/features/recipe-browsing.md`                              | Editing-model + states wording: servings is click-to-edit; meta line split                                                                                                                                                             |
| `doc/features/discreet-editor-design.md`                       | Pattern status: servings rolled out; hit-area guardrail now cites the applied `py-3 -my-3` solution                                                                                                                                    |
| `doc/architecture.md`                                          | Diagram + states wording: title and servings click-to-edit; ingredients/steps keep Edit buttons                                                                                                                                        |
| `doc/changes/2026-08-06-title-editor-discreet.md`              | Follow-up note: servings converted to the discreet pattern (points to this log)                                                                                                                                                        |
| `doc/changes/2026-08-06-title-click-to-edit.md`                | Pattern rollout guardrails bullet: portion converted (points to this log)                                                                                                                                                              |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.

## Related findings / follow-ups (not changed this session)

- **Rollout guardrails now proven twice:** the 44 px floor on a `text-sm` line is
  `py-3 -my-3`; the `aria-hidden` decorative suffix keeps the editor's accessible
  name clean ("Servings"). Ingredients (multi-field) and steps (multi-field,
  reorder) are the remaining bordered editors — before rolling the pattern to
  them, settle the Enter/Esc question for multi-field forms (see
  `discreet-editor-design.md` follow-ups).
- **`min` validity is not enforced client-side on PATCH:** typing `0` builds
  `{ portion_number: 0 }` (finite) — the `min(portion_number, 1)` schema rule
  marks the control invalid but `buildPatch` has no guard. Pre-existing behavior,
  unchanged; the backend's 400 surfaces via the error banner.
- **Pluralization:** "1 servings" still renders as-is (not in scope).
- **Real-device pass:** the caret/focus-ring affordance on a small `text-sm`
  line should be verified on a real device before extending the pattern further.
- **Cursor coherence:** the servings trigger adds `cursor-pointer` (correct for
  a text-disguised button), matching the title trigger, which already had it —
  the affordance system is coherent.
- **Focus-ring contrast (accepted deviation):** the 50%-alpha `leaf` ring is
  ~1.8:1 against the cream surface, below WCAG 2.4.13's 3:1 (AAA) floor but
  consistent with the title's accepted tradeoff; if an axe-core audit is wired
  in, bump both editors together (e.g. `leaf/70`) to keep the pattern uniform.
- **Spinbutton semantics (accepted as-is):** with spinners hidden, the native
  `type="number"` input still announces as "spinbutton" to screen readers;
  keeping the type preserves arrow-key stepping and the `step="1"` behavior.
  No `role` override — revisit only if a real-device SR pass finds it
  confusing (fallback: `type="text"` + `inputmode="numeric"` + `pattern`).
