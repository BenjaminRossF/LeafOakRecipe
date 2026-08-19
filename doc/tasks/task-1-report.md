# Task 1 Report — Per-step click-to-edit for recipe steps

## Round 1 fix — focus orphaned to `<body>` under real network latency

**Finding (reviewer):** `onStepRemove` calls `focusStepTrigger(index)`
immediately after firing the PATCH. View mode renders `recipe.steps` (the
SERVER value), not the mutated `editModel`, so while the save is in flight the
removed row is still in the DOM. The double-rAF focus therefore lands on the
trigger of the row being removed, and when the PATCH merge re-renders (rows
shrink, `track $index` destroys the tail `<li>`), the focused element is
destroyed — focus falls to `<body>` under any real network latency. The spec's
instant mock never exposes this because the merge lands before the first rAF.

**Fix** (`recipe-detail.ts:onStepRemove`):

- Keep the immediate `focusStepTrigger(index)` as a prompt interim target
  (WCAG 2.4.3 — never sit on the doomed ✕).
- Capture the `doSave` promise and `await` it, then re-run
  `focusStepTrigger(index)` AFTER the merge re-renders. At that point the
  trigger at the same index is the row that shifted into the removed slot (a
  survivor), or the helper's fallback (last trigger / "+ Add step") applies.
- Gate the re-focus with `if (this.id() !== id) return;` (route changed
  mid-flight — the new recipe owns focus), matching the guard convention used
  by every other async continuation in the component.

**Covering test** (`recipe-detail.spec.ts` — "re-focuses a surviving step
trigger after the removal merge completes"):

- Holds the steps PATCH with `mockImplementationOnce` + a manual-resolve
  promise so the merge lands AFTER the interim double-rAF focus.
- Asserts the interim focus really landed on the doomed
  trigger `[data-test="edit-step"][1]` (proves the race window is exercised).
- Resolves the save, waits out the merge + post-merge double-rAF, then asserts
  `document.activeElement` is a surviving `[data-test="edit-step"]` trigger or
  `[data-test="add-step"]` — i.e. NOT `<body>`.
- Also asserts the single PATCH: `updateRecipe('7', { steps: ['Toast the
  bread.'] })`.

**Verification:** focused spec 61/61 pass; full suite 13 files, 112/112 pass;
Prettier clean.

**Commit:** `12a4daf` — `fix: re-focus a surviving step trigger after the
removal merge`