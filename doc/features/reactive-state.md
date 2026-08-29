# Reactive State

## Approach

Most async state uses Angular 22's `resource()` primitive. The recipe list is an intentional exception: its existing guarded imperative cursor pagination is retained for this scope. It awaits `AuthService.waitForReady()` once, captures auth and list generations per request, reconciles pages by ID, and discards results after logout, refresh, a newer request, or destruction. Initial errors render before empty state and can be retried; no request is started while anonymous. Client-side filtering uses `signal()` + `computed()`. `effect()` is reserved for side effects, including clearing list state on logout, and never starts data fetching or autosave.

## State model (every feature component)

Resource-backed components follow this shape:

```
component
├── input()                    // route params (detail only)
├── resource()                 // async API call → { isLoading, value, error }
├── signal()                   // client-side mutation (e.g., search query)
├── computed()                 // filtered/derived view
└── effect()                   // side effects only (title, route-param reset, 401→login)
```

The recipe list is the deliberate exception. Its state is `allRecipes`, `cursor`,
`search`, `isLoadingMore`, and error signals, with `initialize()` awaiting
`auth.waitForReady()` before the first guarded `loadPage()`. `loadPage()` is the
single imperative path for the initial page, retry, and cursor pagination.

## Recipe list state

```ts
readonly search = signal('');

readonly allRecipes = signal<Recipe[]>([]);
readonly cursor = signal<string | undefined>(undefined);
readonly isLoadingMore = signal(false);

readonly filteredRecipes = computed(() => {
  const list = this.allRecipes();
  const q = this.search().trim().toLowerCase();
  return q ? list.filter((r) => r.title.toLowerCase().includes(q)) : list;
});
```

The real loading path is intentionally imperative:

```ts
private async initialize(): Promise<void> {
  await this.auth.waitForReady();
  if (this.destroyed || this.loadStarted || !this.auth.isAuthenticated()) return;
  this.loadStarted = true;
  await this.loadPage();
}
```

Auth readiness gating belongs in initialization and the `loadPage()` guards,
not in a data-fetching `effect()`. The logout effect only clears list state and
increments the request generation; it does not start a request. This preserves
the anonymous portal and guarantees no anonymous recipe API call.

**Why not `effect()` for filtering?** Because search is triggered by user input, not by side effects. `computed()` is purely declarative: when `search` or `allRecipes()` changes, `filteredRecipes` recomputes automatically.

## Recipe detail state

```ts
readonly id = input.required<string>(); // UUID v4 route param

readonly recipeResource = resource({
  params: () => this.id(),
  loader: ({ params, abortSignal }) => this.api.getRecipeById(params, abortSignal),
});
```

`getRecipeById()` returns `RecipeDetail | undefined`. A detail response embeds up to five
active books in `books`; collection reads still return plain `Recipe` objects. The detail
resource is the only recipe read needed to render attached book badges.

- `params` is a reactive function. When `id` changes (new route), the resource re-fires.
- `abortSignal` is passed through to the API. If the user navigates before the previous load completes, the request is aborted and the resource settles without overwriting the new view.

### Epochs and lifecycle transitions

The list's `authGeneration` invalidates work across authentication changes and
`listGeneration` invalidates a refresh or superseded page request. Detail uses
`operationGeneration` for delete/route/logout continuations and
`saveGeneration` so an older PATCH finalizer cannot clear a newer saving
indicator. These are client-only epochs, never optimistic versions sent to the
backend. The server lifecycle is authoritative: the intended contract is that
`ACTIVE` permits GET/PATCH and owner DELETE; DELETE returns `PENDING_DELETE`
with `undoUntil` and a numeric epoch-second `ttl`; valid Undo returns `ACTIVE`
and clears both fields; list queries exclude pending records. `ttl` is only a
DynamoDB cleanup eligibility timestamp; cleanup is asynchronous and best
effort, not an exact deletion deadline. A duplicate DELETE is intended to be a
conflict, but the backend's 409 behavior remains unverified.

## Recipe detail — per-part edit state machine

Editing is **per part, one at a time** — never a whole-page edit mode:

```ts
type EditPart = 'title' | 'portion' | 'ingredients' | 'steps';

readonly editingPart = signal<EditPart | null>(null); // view mode when null
readonly editingStepIndex = signal<number | null>(null); // per-row steps editor (mutually exclusive with editingPart)
readonly editingIngredientIndex = signal<number | null>(null); // per-row ingredient editor (mutually exclusive with editingPart/editingStepIndex)
readonly editModel = signal<Recipe>(this.emptyRecipe()); // live draft — steps render from it while a step editor is open
readonly saveStatus = signal<SaveStatus>('idle');       // idle | saving | saved | error
readonly savingPart = signal<EditPart | null>(null);    // part with an in-flight PATCH
readonly backendError = signal<string | null>(null);    // 400 banner text
readonly backendErrorPart = signal<EditPart | null>(null); // part that produced backendError - keeps row-action chrome visible after a failed editor-less save
readonly touchActionsTarget = signal<TouchActionsTarget>(null); // transient row disclosure, independent of editing/saving
readonly touchActionsPosition = signal<TouchActionsPosition | null>(null); // fixed, clamped panel coordinates
```

The pipeline is **`scheduleSave -> doSave -> saveQueue -> resource.update`** (the saved body is merged over the current value):

- `onFieldChange(part)` → `scheduleSave(part)` arms a **single debounced pending-save slot** (`AUTO_SAVE_MS = 800`). Newer keystrokes replace the pending timer, so intermediate keystrokes collapse into one PATCH.
- At fire time `doSave(part, buildPatch(part))` builds the patch **from the current model** (the `[formField]` host listener runs after the template's `(input)` listener, so a patch built in the handler could capture a stale value). Only the edited part's fields are sent.
- Saves are **serialized** through `saveQueue`; the backend fetches-then-writes the full item, so concurrent per-part PATCHes could interleave into a lost update, and serialization keeps `recipeResource.update(...)` merge calls in request order.
- On 200, the saved body is **merged** into the client resource value (`recipeResource.update((current) => ({ ...current, ...saved }))`) - the recommended way to reconcile local edits with server state while guaranteeing the full `Recipe` shape survives even if the response body omits fields (observed 2026-08-05; see `doc/changes/2026-08-05-recipe-detail-length-fix-offline-scope.md`). `saveStatus` shows `saved` for 3 s before returning to `idle`.

**Failure semantics** (per `doc/api-reference.md` §7; the 401 retry-once behavior is spelled out in the row below):

| Error             | Behavior                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400               | `backendError` banner with the server's message; editor stays open, draft preserved                                                                                                                     |
| 404               | "This recipe no longer exists" banner, then navigate to `/recipes` — **no retry**                                                                                                                       |
| other (incl. 401) | `saveStatus = 'error'` ("Save failed — edits preserved"); 401 is retried once by the API layer after `AuthService.refreshToken()`; only a 401 that survives refresh lands here with the draft preserved |

**Steps edit per row, save per part.** The steps block has no block edit mode: each step's text is a click-to-edit trigger; `editingStepIndex` marks the one open row. Enter saves & closes the step editor, Shift+Enter inserts a newline, Esc cancels — all through the same `scheduleSave('steps') → doSave('steps', buildPatch('steps'))` pipeline (full steps array PATCH). Remove/reorder run from view mode and PATCH **immediately** (discrete actions, no debounce); the quiet visible `+ Add step`/`Add your first step` actions append an empty row, open its editor, and commit non-empty content through the normal 800 ms debounce or Enter. Typed content stays debounced. All steps mutations use a **live draft** (`editModel`) guarded by `hasLiveStepsDraft()` — during an in-flight structural save, `onStepAdd()` keeps that draft (not re-cloned from the resource), appends the empty row, and schedules the new content without awaiting the existing queue; rapid successive actions therefore PATCH supersets and can never resurrect stale server rows. The ✕/↑/↓ buttons are disabled while a steps save is in flight because their view indices are stale vs the draft. Switching from a live steps draft to another part editor or an existing-step `startEditingStep()` session flushes the pending debounce and **awaits the merge** (`await this.saveQueue`) before building the new session's draft, so that session opens on server-confirmed state; the continuation re-checks the route id (`if (this.id() !== id) return;`) so a mid-await navigation can never open an editor on — or merge a PATCH into — the new recipe. `backendErrorPart` scopes error banners: the banner renders only while `backendErrorPart === 'steps'`; the save indicator lives in the Steps heading row and renders nothing at idle, so structural saves never bounce the list.

**Ingredients edit per row, save per part.** The ingredients block has no block edit mode: `editingIngredientIndex` marks the one open row, while `editingPart` and `editingStepIndex` remain null. `displayedIngredients` is computed from the server resource normally and from `editModel.ingredients` while an ingredient row, save, or error draft is live. The row editor exposes name, quantity, and unit together. Enter saves and closes; Esc cancels only the pending debounce, restores the server-confirmed model, and returns focus to that row's icon trigger. Esc cannot retract an in-flight PATCH; that response still merges when it resolves. Sibling row triggers and structural rails stay mounted but inert while the row is open, so the ledger does not re-flow. Typed changes call `scheduleSave('ingredients')` and use the 800 ms debounce; the timer refuses to PATCH while the active row is invalid. Name validation requires a non-empty trimmed name with a 60-character maximum, quantity must be finite and at least `MIN_QUANTITY = 0.0001`, and unit must be one of the supported `Unit` values. Enter also refuses to close an invalid row. Add only appends a default empty-name row and opens its editor; valid content in that row follows the debounce or Enter contract and Add itself does not PATCH. Remove and reorder are the only ingredient structural actions that PATCH the complete ingredients array **immediately**, with remove disabled when only one row remains and all structural controls disabled during any save. `hasLiveIngredientsDraft()` keeps the draft visible while a row is open, a save is in flight, or an ingredient error is shown. A partial response uses `saved.ingredients` when present, otherwise the submitted ingredient patch, then the current resource as fallback; an explicit empty array remains authoritative. A 400 from row text keeps that row editor open with its draft and server message. A 400 or other error from editor-less remove/reorder has no row editor to preserve; the failed optimistic draft is discarded as the next structural action re-clones server-confirmed state. `backendErrorPart` scopes both outcomes to the Ingredients ledger rather than adding page-wide chrome.

For editor-less structural errors, "other" means a non-404 failure: a 404 still navigates away according to the shared failure table. The ingredient array is a complete-array last-write-wins payload. `saveQueue` serializes requests within this browser because the backend fetches and writes the full recipe, but it cannot merge independent edits from another client; concurrent clients can still overwrite each other's ingredient array. This is an API behavior, not an Angular effect: ingredient fetching uses `resource()`, and neither ingredient fetching nor ingredient autosave uses `effect()`.

**Transient row-action disclosure:** `touchActionsTarget` is a typed `{ part: 'ingredient' | 'step'; index: number } | null` UI signal, separate from editing, save status, and the pending save queue. At most one ingredient or step disclosure is open; opening another switches the target, and activating the same trigger closes it. Its fixed panel is positioned from the trigger and clamped to an 8 px viewport margin. The CSS width is `w-40` (160 px) with `max-w-[calc(100vw-1rem)]`; 140 px is the panel-height bound used for viewport top-coordinate clamping, while current content remains below that bound. It does not add layout height or shift recipe rows. Escape and outside pointer activation dismiss it without saving and return focus to the originating trigger. Window/list scrolling dismisses it intentionally without stealing focus, so an offscreen trigger is never focused. Editing, structural saves, ownership loss, and route changes clear it without restoring focus. Typed part/index targeting plus these invalidation points prevent stale row indices from applying actions to a changed draft or recipe.

**Route-param reset effect:** the lazy `loadComponent` route reuses the same component instance for `/recipes/:id` → `/recipes/:id` (only the `id` input changes). A `this.id()`-tracking effect clears the pending timer, closes the editor and transient disclosure, clears `editingIngredientIndex`/`editingStepIndex`, and resets `saveStatus`/`backendError`/`backendErrorPart`/`editingPart` so a debounce timer or queued save from the previous recipe can never target the new id with the old draft. `doSave` additionally captures the target id at call time and guards stale success/failure continuations against it; a `saveGeneration` check prevents a stale `.finally` callback from clearing a newer `savingPart` state.

**Delete ordering and races:** `flushBeforeDelete()` cancels the pending debounce,
validates the live draft, queues its PATCH, and awaits `saveQueue` before the
coordinator sends DELETE. This is PATCH-before-DELETE, not a best-effort race.
The detail operation captures the route ID and operation epoch; the coordinator
also captures an auth generation. The detail and list callers guard late PATCH,
DELETE, or Undo continuations against route changes, component destruction,
logout, and ownership changes. The coordinator itself does not observe lazy
component destruction. Mutation failures are surfaced without automatic
retries, including backend-defined 409 lifecycle conflicts and timeout/network
failures; a frontend 409 refresh policy is not implemented or verified here.

**One-shot `isNew` effect:** `router.currentNavigation()` is read once at construction; when the new-recipe flow lands (`state: { isNew: true }`), the title editor auto-opens for the owner. Because it is read only at construction, navigating from one detail to a freshly created recipe on the same instance does not re-trigger it.

**401 → login effect:** On a load error with status 401 the detail component redirects to login exactly once (`loginRedirected` guard), so the deep link restores through `authReturnPath` after re-authentication.

## Effect usage (side effects only)

```ts
effect(() => {
  const err = this.recipeResource.error();
  if (err) {
    this.title.setTitle(
      this.isNotFoundError(err) ? 'Recipe not found · LeafOak' : 'Recipe unavailable · LeafOak',
    );
    return;
  }
  const recipe = this.recipeResource.value();
  if (this.recipeResource.isLoading()) {
    this.title.setTitle('Loading · LeafOak');
    return;
  }
  if (recipe) {
    this.title.setTitle(`${recipe.title} · LeafOak`);
  } else {
    this.title.setTitle('Recipe not found · LeafOak');
  }
});
```

`effect()` is **forbidden** for data fetching or autosave. It runs after every reactive dependency change and has no built-in cancellation, error handling, or loading status. `resource()` handles all three for fetches; the explicit save queue handles debounced and structural writes. The early `error()` guard matters here: `resource.value()` throws `ResourceValueError` when called before a successful load, so the error path must return before reading it.

## Auth state

`AuthService` owns the session signals (`isAuthenticated`, `userId`, `isLoading`) and the private `cachedToken` that `authInterceptor` reads for the `Authorization` header.

- **`checkSession()` token-presence gate:** `checkAuth` may report `isAuthenticated: true` while returning no tokens (a degenerate state). Both the `isAuthenticated` signal and the `userId`/`authReturnPath` block are gated on `isAuthenticated && cachedToken !== null` — a token-less "authenticated" result must not leave `userId` set, because `isOwner()` reads `auth.userId()` and would render edit affordances that 401-fail without a Bearer header.
- **401 retry contract:** on a 401 the API layer (`HttpRecipeApi`/`HttpUserApi` `request`) calls `AuthService.refreshToken()` and retries once; the retry re-enters `authInterceptor` with the freshly cached token.
- **`refreshToken()` no-op guard:** with `silentRenew: true` + `useRefreshToken: true` the library runs its own background renew; while it is in flight `forceRefreshSession()` short-circuits to a re-read of unchanged storage. `refreshToken()` only trusts a token that **differs from the rejected one**, polling up to ~1 s for it to land.
- **Event-gated defer:** `PublicEventsService` events (`EventTypes.SilentRenewStarted`/`SilentRenewFailed`/`NewAuthenticationResult`, subscribed from the `AuthService` constructor — the events observable is a hot `ReplaySubject(1)`, so only the most recent event is replayed to late subscribers) distinguish "renew in flight" from "session dead". While a renew is in flight the failure is deferred (bounded ~2 s); `SilentRenewFailed` or the defer window ending clears `cachedToken`/`isAuthenticated`/`userId` and forces re-login.

## Template state rendering

Every `resource()` maps to 4 template branches:

```html
@if (resource.isLoading()) {
<!-- skeleton + sr-only text -->
} @else if (resource.error()) {
<!-- error card + recovery action -->
} @else if (!resource.value()) {
<!-- empty/404 state + browse link -->
} @else {
<!-- success: render data -->
}
```

## Search (client-side only)

- **Debounce:** none. `computed()` is synchronous and cheap for 8 recipes. When the catalog grows beyond client-side filtering, move filtering to the API.
- **Clear button:** visible only when `search` is non-empty. Resets the signal to `''`.
- **Live count:** "8 recipes" / "3 matching “pasta”" — computed from `filteredRecipes().length`.

## Cancellation

The `AbortSignal` is wired end-to-end:

```
template @if branch unmounts
  → resource() destroys
    → abortSignal triggers
      → mock Promise rejects with AbortError
        → resource sets error state
          → template shows error (if still mounted) or nothing (if navigated away)
```

This prevents stale detail data when the user clicks back quickly.

## Books state and transitions

The catalog caches active books only. Pending books are resolved directly by
the list feature for a selected deep link during the valid undo window and are
never inserted into the active catalog.

`BookCatalogService` is session-scoped state, not a global mutation owner. It
waits for auth readiness, keys requests with a session generation, aborts or
discards stale pages after logout/login-as-another-user, caches active books by
ID, and resolves an uncached selected ID with `getBookById()`. Pending books are
not inserted into the active catalog.

The list observes `ActivatedRoute.queryParamMap` with an explicit
`takeUntilDestroyed` subscription. The initial query transition resolves the
`bookId` before the first list load, preventing an anonymous/unfiltered race.
Every subsequent ID change increments the query and list generations, aborts
the previous page and resolution requests, clears recipes/cursor/errors/loading,
hydrates the selected book, and starts exactly one relationship-page load when
the book is available. Clearing the ID preserves unrelated query parameters and
returns to `GET /recipes`; an unavailable deep link stays visible until the user
explicitly clears it.

With a selected book, pages come from `getBookRecipes()` and are reconciled by
recipe ID. A cursor represents the sparse relationship query, not the number of
hydrated recipes: missing, pending, or deactivated recipes may produce an empty
page with another cursor, so loading continues based on cursor presence. Title
search remains a local `computed()` over the server-filtered recipe results.

Recipe detail derives `attachedBooks` and `attachedBookIds` from the embedded `RecipeDetail.books`
array and filters out pending books supplied by the backend. It does not start
`GET /recipes/{recipeId}/books`; that relationship collection endpoint remains available
to other consumers. Attach and detach are bodyless requests with direct responses. Operations
serialize per `(recipeId, bookId)`, suppress a duplicate same intent, and queue an opposite
intent behind the first rather than issuing conflicting requests. After a successful mutation,
detail reloads `GET /recipes/{recipeId}` and replaces the resource only with the server-confirmed
`RecipeDetail`; stale route, session, ownership, or destruction results are discarded.

Transport handling is separate from business behavior. A 401 is replayed once by the API layer
after `AuthService.refreshToken()`; a surviving 401 follows the normal auth failure path. 429
and 504 receive bounded transport backoff retries. Detail has no relationship retry control or
relationship-specific retry resource. The BookPicker/catalog keeps its separate `GET /books`
recovery path.

No book fetch, catalog load, relationship mutation, or autosave is started by a
data-fetching `effect()`. Effects remain limited to side effects such as title
updates and logout cleanup; explicit transition handlers, resources, and typed
mutation queues own the work.

The query transition is ordered: set the URL-derived ID, clear recipes, cursor,
errors, and loading, resolve the selected book, then start exactly one first
relationship page. Clearing `bookId` preserves unrelated query parameters and
only then starts the unfiltered recipe request. Missing, foreign, or expired
books remain an explicit unavailable state until the user clears the filter.
Every late route, logout, ownership, and destroy continuation must match its
captured session, route, and generation before mutating signals. Relationship
controls change only after the server response and subsequent hydration.
