# Session Change Log — 2026-08-06 — Discreet Title Editor

- **Date:** 2026-08-06
- **Session type:** Design change (follow-up to `2026-08-06-title-click-to-edit.md`)
- **Scope:** `src/app/features/recipes/recipe-detail/` (`recipe-detail.html` title edit-mode block, `recipe-detail.ts` new `cancelEditing`, `recipe-detail.spec.ts`), `doc/features/recipe-browsing.md`
- **Status:** Implemented and verified (see Verification)

## Problem

The click-to-edit title opened a heavy, form-like editor: a visible "Title"
label, a bordered input box, a live char counter, and a bordered **Done**
button. Next to the quiet view-mode heading (text + a pencil that fades in on
hover), the editor read as a completely different component. The user asked
for the edit component to be **more discrete and more similar to the original
component**: the editor should look like the heading itself.

## Changes

### Before → After (title editor)

| Aspect        | Before                                                                                                    | After                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Input         | Bordered box: `rounded-lg border border-sage bg-surface px-3 py-2 text-xl` with a visible **Title** label | Borderless, backgroundless input typed exactly like the `h1` (`font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl`); the caret + the global `:focus-visible` ring are the only affordances; the 80-char cap is a hard stop via the `maxLength` validator — the `[formField]` directive emits `maxlength="80"` on the input (an explicit template attribute is rejected by NG8022) |
| Label         | Visible `Title` label (block, `text-sm`)                                                                  | `sr-only` (still `for="recipe-title"` — the input's accessible name stays "Title", `aria-required` still reads)                                                                                                                                                                                                                                                                                        |
| Char count    | Visible `0 / 80` (live)                                                                                   | `sr-only` (screen-reader feedback for the 80-char cap preserved; hooks `data-test="title-char-count"` + `#title-edit-hint`, both wired via `aria-describedby`)                                                                                                                                                                                                                                         |
| Done          | Bordered button (`border border-moss hover:bg-cream-deep`)                                                | Quiet text link (`text-moss hover:text-moss-deep`), same `data-test="done-title"`, same click handler, 44 px hit area via `min-h-11 px-2 -mx-2`, `title` tooltip + sr-only hint for Enter/Esc                                                                                                                                                                                                          |
| Keyboard      | Save only via Done (or the 800 ms debounce)                                                               | **Enter** → save & close (`finishEditing('title')` — flushes the debounce, PATCHes if dirty, closes); **Esc** → cancel without saving (`cancelEditing('title')`)                                                                                                                                                                                                                                       |
| Save pipeline | Debounced single-field PATCH, serialized queue, save indicator, error banner                              | Unchanged                                                                                                                                                                                                                                                                                                                                                                                              |
| Other parts   | —                                                                                                         | Portion / ingredients / steps editors keep their bordered forms and Edit buttons (title-only change)                                                                                                                                                                                                                                                                                                   |

### Cancel semantics

`cancelEditing(part)` (new, recipe-detail.ts) cancels the pending debounce for
the part, restores `editModel` from the last server-confirmed value, clears
save status and any backend error, then closes the editor and returns focus to
the view-mode trigger. **Esc cannot retract an already in-flight PATCH** — once
the request has left the client the server's result still lands (the serialized
queue + "last write wins" model, `doc/features/reactive-state.md`); Esc
discards the _pending draft_ only. A fifth spec test pins this contract with a
deferred-mock (spec:178-197 pattern): Esc during an in-flight save closes the
editor and the server merge still updates the view — the editor briefly shows
the old title and then flips when the server resolves; the "Saving…" indicator
is the user's only signal the flip is coming (stated tradeoff). **Enter during
an in-flight PATCH** behaves like Done: `finishEditing` queues a serialized
PATCH behind the in-flight one (last write wins) — no guard added, keeping
Enter/Done semantics identical.

### Design direction

The title is the hero of the page; the view-mode affordance is a quiet pencil
(`2026-08-06-title-click-to-edit.md`). The editor now matches that language:
borderless input in the exact heading type, invisible chrome (sr-only label +
counter + an sr-only "Enter to save · Esc to cancel" hint), a quiet text
**Done**, and keyboard-first commit (Enter) / abort (Esc). The caret, the
selection, and the focus ring are the only signals that the heading is being
edited — the same editorial minimalism as the trigger. The hit area stays ≥ 44
px (`py-1.5 -my-1.5` on the input, `min-h-11 px-2 -mx-2` on Done), matching
the repo's touch floor (recipe-browsing.md:89). Making the counter invisible
did not remove the 80-char protection: the hard stop comes from the
`maxLength` validator at recipe-detail.ts:91 — the `[formField]` directive
emits `maxlength="80"` on the input (matching `titleMax`), and an explicit
template attribute is rejected by NG8022; `buildPatch` has no length guard, so
the validator's emitted `maxlength` is what keeps the cap hard.

## Verification

- `pnpm run test --watch=false` — full suite green, including five new tests.
- `pnpm run test --watch=false --include='src/app/features/recipes/recipe-detail/recipe-detail.spec.ts'` — focused spec green (40 tests).
- `pnpm run build` — production build green; no new imports or dependencies; four new utility rules emitted (`bg-transparent`, `-mx-2`, `px-0`, `justify-end`); the Done link's colors (`text-moss`, `hover:text-moss-deep`) are already emitted by the Recipes back link, ~120–250 B global CSS — no budget impact.
- Browser (dev): sign in as the owner, open a recipe detail, click the title → the heading becomes a borderless input in the same type with the caret in place; type + **Enter** → PATCH fires and the view shows the new title; type + **Esc** → editor closes, focus returns to the title trigger, no PATCH fires, the original title stays; typing past 80 characters is blocked (the `maxLength` validator emits `maxlength="80"` on the input); **Tab** focus shows the global leaf focus ring on the input and the Done link; hover Done → the "Enter to save · Esc to cancel" tooltip appears; screen reader: the input is announced as "Title, text" and the char count plus the keyboard hint are announced via `aria-describedby`. Other parts' editors unchanged.
- Deployment: standard S3/CloudFront publish per `doc/architecture.md:348` (new content-hashed chunk + revalidated `index.html`); no new invalidation paths required — the existing `/*` purge on deploy is unchanged.

## Files changed

| File                                                           | Change                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Title edit-mode block: borderless heading-styled input (the `maxLength` validator emits `maxlength="80"` on the DOM input), sr-only label + char count + Enter/Esc hint (`aria-describedby`), quiet Done link (`hover:text-moss-deep`) with tooltip, Enter/Esc keydown handlers |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`      | New public `cancelEditing(part)` — cancels debounce, restores model, closes editor                                                                                                                                                                                              |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | Five tests: disguise classes, Enter save-and-close, Esc cancel-and-close, Enter-unchanged closes without PATCH, in-flight Esc contract                                                                                                                                          |
| `doc/features/recipe-browsing.md`                              | Editing-model wording: title editor is a discreet heading-style editor with Enter/Esc                                                                                                                                                                                           |
| `doc/changes/2026-08-06-title-click-to-edit.md`                | Corrected the stale "edit-mode UI is unchanged" claim; points to this log                                                                                                                                                                                                       |

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.

## Related findings / follow-ups (not changed this session)

- **Pattern rollout:** portion/ingredients/steps editors still use bordered
  forms with Done buttons. The discreet style can be extended per-part later;
  each part's editor block is independent. Before rolling out, decide whether
  Enter/Esc should be added to the multi-field editors (steps/ingredients) and
  whether a visible Cancel affordance is needed for mouse-only users on those
  parts (the title relies on the quiet Done + Esc).
- **Live cap feedback:** the sr-only char count is announced when the field
  gains focus but is **not** live-announced as it updates (no `aria-live`).
  The `maxLength` validator keeps the cap a hard stop (the `[formField]`
  directive emits `maxlength="80"` on the input), so this is parity — but if
  live feedback is wanted, add `aria-live="polite"` to the counter or announce
  only at the limit to avoid per-keystroke chatter.
- **Idle layout gap:** the save-indicator row renders even when idle, leaving
  a small gap above the editor (pre-existing, not a regression). Optional
  follow-up: render the row only when `saveStatus() !== 'idle' ||
backendError()` to shave the shift when the editor opens.
- **IME composition:** Enter while composing an IME suggestion (e.g., picking a
  kanji) saves-and-closes mid-composition. Standard for inline editors; guard
  later with a `compositionend` check if it bites.
- **Real-device pass:** verify the caret/focus-ring affordance reads as
  "editable" on a real device before extending the pattern; the previous
  session's real-device checklist still applies to the title trigger.
