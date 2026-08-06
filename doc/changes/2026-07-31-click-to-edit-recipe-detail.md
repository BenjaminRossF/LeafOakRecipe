# Session Change Log — 2026-07-31 — Click-to-Edit Recipe Detail

- **Date:** 2026-07-31
- **Session type:** Feature (per-part inline editing with debounced per-part auto-save)
- **Scope:** `src/app/features/recipes/recipe-detail/` (`recipe-detail.ts`, `recipe-detail.html`, `recipe-detail.spec.ts`), `src/app/layout/header/` (Task 1, this plan)
- **Status:** Code complete and reviewed (Approved). Automated suite green (`pnpm test --watch=false` → 70/70), production build within budgets (initial total 429.5 kB < 500 kB warn). Live Cognito sign-in verification pending user credentials (same blocker as `2026-07-31-cognito-logout-fix.md`).

## Problem

The recipe detail page previously used a **whole-page edit mode**: one form covering every field, auto-saving on any change. It gave no per-part affordance, made partial edits awkward, and its save path sent ambiguous diffs. The plan (`doc/plan.md`) replaced it with **per-part click-to-edit**: each part (title, portion, ingredients, steps) is editable independently, auto-saves its own single-field `PATCH` after an 800 ms debounce, and is serialized so concurrent per-part PATCHes cannot interleave into a lost update.

## Changes

### Before → After

| Behavior        | Before                                         | After                                                                                                                                                                                                                                  |
| --------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edit model      | Whole-page edit mode (one form for all fields) | Per-part inline editors; exactly one part open at a time (`editingPart: signal<EditPart                                                                                                                                                | null>`) |
| Save trigger    | Auto-save on any field change                  | 800 ms debounce per part (`AUTO_SAVE_MS`), single pending-save slot, `saveQueue` serialization                                                                                                                                         |
| PATCH body      | Full/ambiguous                                 | **Only the edited part's fields** as a `PatchRecipe`; `buildPatch` runs at fire time to avoid the `[formField]` host-listener stale-value trap                                                                                         |
| Server sync     | Full reload / opaque                           | `recipeResource.set(saved)` replaces the client value from the 200 response — SUPERSEDED 2026-08-05: the saved body is now merged via `recipeResource.update`, see `doc/changes/2026-08-05-recipe-detail-length-fix-offline-scope.md`. |
| Ownership       | —                                              | `isOwner()` gates the per-part **Edit** buttons and every mutation; non-owners are fully read-only                                                                                                                                     |
| Failure UX      | —                                              | 400 → banner + draft preserved; 403 → force read-only; 404 → "This recipe no longer exists" + navigate away, no retry; other (incl. 401) → "Save failed", draft preserved                                                              |
| Route safety    | —                                              | Same-instance `/recipes/:id` → `/recipes/:id` reset effect clears the timer/editor; `doSave` captures the target id and guards every `.then/.catch/.finally`                                                                           |
| New-recipe flow | —                                              | `recipes/new` guard POSTs a blank recipe, redirects with `state: { isNew: true }`; detail auto-opens the title editor once                                                                                                             |

### Task 1 (same plan): header "New recipe" button

`src/app/layout/header/header.html` — "New recipe" became a button-styled link (`bg-moss` filled, rounded) instead of a nav-link-styled anchor; `routerLinkActive`/`routerLinkActiveOptions` removed. `header.spec.ts` rewritten to signal-based assertions (3/3 green).

### Documented deviations from the plan's reference implementation

1. **`recipe-detail.html`:** removed `min="1"` (`#recipe-portion`) and `min="0.0001"` (`#ing-qty-*`). Mandatory — the Angular compiler rejects `min`/`max` attributes on `[formField]` controls with **NG8022**; the `min()` schema rules remain in `recipeForm`, so validation is unchanged.
2. **`recipe-detail.ts`:** the doc-title effect early-returns when `recipeResource.error()` is set (before reading `.value()`) — prevents `ResourceValueError` and keeps the load-error title.
3. **`recipe-detail.ts`:** the auto-open-title effect returns early on `error()` — prevents opening the title editor on a failed/absent recipe.
4. **`recipe-detail.spec.ts`:** the 17 save-path tests were converted from Vitest fake timers to **real timers** (`await wait(ms)`). Under Angular 22's zoneless scheduler + Vitest, `vi.useFakeTimers()` makes `fixture.whenStable()` hang (`PendingTasks` + `scheduleCallbackWithRafRace` arm a tail timer fake-advancing never fires) and can trip the upstream **NG01904** orphan-field blur race on row removal (angular/angular#66711). All assertions, `data-test` hooks, and error-message expectations are unchanged; `afterEach` restores real timers; small `wait(50)` settles follow pending-save resolution and precede focused-row removal.

## PATCH contract used

- Endpoint: `PATCH /recipes/{id}`
- Body: **single-field** `PatchRecipe` — `{ title }`, `{ portion_number }`, `{ ingredients }`, or `{ steps }` (only the edited part; `buildPatch` trims and filters empty rows).
- 200 returns the **full recipe**, which the client uses to replace its `recipeResource` value. — SUPERSEDED 2026-08-05: the client now merges the 200 body over the loaded value; see the 2026-08-05 change log.
- 400/403/404 responses are `ApiErrorResponse(status, body)`; `err.body.error` renders the backend banner for 400. (Contract per `doc/api-reference.md`.)

## Files changed

| File                                                           | Change                                                                                                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/recipes/recipe-detail/recipe-detail.ts`      | Per-part edit state machine: `editingPart`, `pendingSave`, `savingPart`, `saveStatus`, `backendError`, `editModel`; `scheduleSave → doSave → resource.set`; serialized `saveQueue`; id-guard + reset effect; `isOwner()` gating |
| `src/app/features/recipes/recipe-detail/recipe-detail.html`    | Per-part view/edit blocks, save indicator per part, Done buttons, add/remove/reorder affordances (deviation #1: no `min` attrs)                                                                                                 |
| `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` | 26 tests: render/not-found/owner/load-error/route-reset + debounced per-part PATCH paths, error states, focus management (deviation #4: real timers)                                                                            |
| `src/app/layout/header/header.html`                            | Task 1: "New recipe" button-style link                                                                                                                                                                                          |
| `src/app/layout/header/header.spec.ts`                         | Task 1: signal-based visibility spec (3/3)                                                                                                                                                                                      |

## Doc updates in this session

- `doc/architecture.md` — replaced the whole-page edit description with the per-part model, PATCH contract, `isOwner()`, and the `isNew` auto-open (incl. the known first-instance-only limitation).
- `doc/features/reactive-state.md` — documented the per-part edit state machine, `scheduleSave → doSave → resource.set`, failure semantics (incl. the intentional 401 deviation), route-param reset, and the `error()` guards.
- `doc/features/recipe-browsing.md` — updated the detail-page editing model and create flow.
- `AGENTS.md` — updated the `recipe-detail` folder comment; corrected the stale `numberAttribute` bullet (id is a UUID string); added the real-timer debounce-test guidance (fake timers hang under zoneless + Vitest and can trigger NG01904).

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.

## Related findings / follow-ups (not changed this session)

- **Upstream NG01904** (angular/angular#66711): removing a focused row can throw "Orphan field, can't find element in array" on blur. The spec settles focus before removal; real-browser click latency avoids it in normal use. Angular 22.0.7 ships the `isOrphaned` infrastructure but the raw blur→`markAsTouched` path is still unguarded. Revisit when the upstream fix lands.
- **Minor (deferred):** `doSave`'s `.finally` clears `savingPart` when the _first_ queued save for a part completes even if a second is still queued → transient "Saving…" flicker; inherited from the plan's reference implementation, no data loss/ordering hazard.
- **Live verification (Task 3):** automated steps green; the manual Cognito sign-in flow needs real user credentials (pending).
