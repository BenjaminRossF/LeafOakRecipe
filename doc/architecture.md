# Architecture

## Component tree

```
<App>
  <a#skip-link />                  Skip to main content
  <app-header />                   Sticky Oak Recipe brand + account controls
  │   ├── RouterLink "Oak Recipe"
  │   └── <app-auth-controls />    Login or account disclosure (email/logout)
  <app-toast-outlet />              Eager global status/action outlet
   <main#main-content>
     <router-outlet />              Lazy route content remains inside the shell
     ├── <app-recipe-list />        /recipes             (lazy)
       │     ├── search input + clear (placeholder: "Search recipes")
        │     ├── authenticated compact BookSelector (query param: bookId)
        │     ├── feature-owned modal book-management drawer (mounted while closed)
       │     ├── authenticated list-level "New recipe" action
     │     ├── @for <app-recipe-card />  (× N)           (presentational, input() recipe)
     │     └── "Load more" button (cursor-based)
     ├── <app-recipe-detail />      /recipes/:id         (lazy)
      │     ├── <app-user-badge />    Author name/loading  (presentational, input() user)
      │     ├── attached active <app-book-badge /> links between title and servings
      │     ├── title-adjacent recipe actions → delete + <app-book-picker />
      │     └── reusable <app-book-modal /> for create-then-attach
      │     └── per-part inline editors (owner-only, exactly one open at a time)
     │           ├── Title           (max 80 chars)
     │           ├── Portion         (min 1)
       │           ├── Ingredients     (per-row click-to-edit; name/quantity/unit, add/remove/reorder icon rail)
       │           └── Steps           (per-row click-to-edit; visible add actions, hover-revealed up/down/remove rail, touch disclosure)
       │         each part: <app-save-indicator /> + backend-error banner; title/servings/ingredient rows close via Enter/Esc,
       │         step rows close via Enter/Esc (Shift+Enter newline); ingredient Add opens an editor, remove/reorder save immediately
     └── <app-signup />             /signup              (lazy)
           ├── @if(!auth) → "Log in to continue" link triggers OIDC
           └── FormField name + email → HttpUserApi
  </main>
  <footer />                       "LeafOak · recipes for the home table"
</App>
```

The account disclosure owns the authenticated email display and logout action;
the Header delegates those controls and does not inject `AuthService` itself.
`AuthService.userEmail` is a display-only signal; it is not an identity or API
authorization source.

`ToastOutlet` is intentionally outside both the router outlet and
`main#main-content`; `App` mounts it eagerly in the shell. `ToastService` owns
only transient presentation state. `RecipeDeletionCoordinator` owns delete and
Undo request identity, per-ID duplicate suppression, authentication-generation
invalidation on logout, and restoration events. Feature callers guard their
own route/component continuations for route changes and destruction, then
reconcile returned server recipes; they do not implement a second undo timer or
reach into the outlet. The outlet owns `role="status"`/`role="alert"` semantics
and restores focus after an action or dismissal when its action button had
focus.

## Dependency graph

```
┌─────────────────────────────────────────────────────────────────┐
│  app.config.ts                                                  │
│  provideRouter(routes, withComponentInputBinding())             │
│  provideHttpClient(withInterceptors([authInterceptor]))          │
│                                                                 │
│  provideAuth({ config })  ← angular-auth-oidc-client           │
│  { RECIPE_API, useClass: HttpRecipeApi }                        │
│  { USER_API, useClass: HttpUserApi }                            │
│  { BOOK_API, useClass: HttpBookApi }                             │
└──────────────────┬──────────────────────────────────────────────┘
                   │
      ┌────────────┼────────────────────────────────────────┐
      │            │                                        │
┌─────▼──────┐ ┌───▼───────┐ ┌─────────────────────────────┐
│  App.ts    │ │  Header   │ │      Feature pages (lazy)   │
│  Router    │ │ (layout)  │ │                             │
│  Outlet    │ │           │ │  RecipeList                 │
│            │ │           │ │    inject(RECIPE_API)       │
│            │ │           │ │    signal(allRecipes,       │
│            │ │           │ │      cursor, search)        │
│            │ │ imports   │ │    computed(filteredRecipes)│
│            │ │  AuthCtrls│ │    cursor-based "Load more" │
│            │ └───────────┘ │                             │
│            │               │  RecipeDetail               │
│            │               │    inject(RECIPE_API)       │
│            │               │    inject(USER_API)         │
│            │               │    inject(AuthService)      │
│            │               │    resource(recipeResource) │
│            │               │    resource(authorResource) │
│            │               │    form(recipeForm)         │
│            │               │    scheduleSave → doSave   │
│            │               │    → saveQueue              │
│            │               │                             │
│            │               │  Signup                     │
│            │               │    inject(USER_API)         │
│            │               │    form(signupForm)         │
│            │               │    inject(AuthService)      │
│            │               └─────────┬───────────────────┘
│            │                         │
│    ┌───────┴────────────┐   ┌────────┴──────────────┐
│    │  Shared UI         │   │  Core layer            │
│    │                    │   │                        │
│    │  RecipeCard        │   │  AuthService           │
│    │  AuthControls      │   │    Wraps angular-auth- │
│    │  SaveIndicator     │   │    oidc-client         │
│    │  UserBadge         │   │    Cognito OIDC flow   │
│    │                    │   │    Token cache + refresh│
│    │                    │   │                        │
│    └────────────────────┘   │  HttpRecipeApi          │
│                             │    GET/POST/PATCH       │
│                             │    DELETE + POST undo   │
│                             │    401 → token refresh  │
│                             │    AbortSignal support  │
│                             │                        │
│                             │  HttpUserApi            │
│                             │    POST /users          │
│                             │    GET /users/:id       │
│                             │                        │
│                             │  authInterceptor        │
│                             │    Auth Bearer header   │
│                             │                        │
│                             │  Models                 │
│                             │    Recipe, Ingredient,  │
│                             │    Unit, User           │
│                             │    PaginatedRecipes     │
│                             │    PatchRecipe          │
│                             │    ApiErrorResponse     │
│                             └────────────────────────┘
```

## Books feature flow

```
Authenticated session ──► BookCatalogService ──► GET /books (active cursor pages)
                                       │
                                       ├─► BookSelector (API-free disclosure) ──► bookId intent
                                       │       └─► recipe-list owns transitions and local search
                                       │               └─► GET /books/{bookId}/recipes (sparse pages)
                                       ├─► recipe-list owns CRUD in modal drawer
                                       └─► recipe-detail reads embedded active books
                                               ├─► bodyless POST/DELETE attach or detach
                                               └─► GET /recipes/{recipeId} after mutation
```

`BookCatalogService` alone loads and caches active books for the current
authenticated session and invalidates its generation on logout or refresh. The
API-free `BookSelector` receives that catalog and emits intents only. The
recipe-list feature owns bookId transitions, local search, CRUD communication,
the modal right-side drawer, and selected-filter reconciliation. The drawer is
modal, inerting the page, trapping focus, locking body scrolling, and restoring
focus to its surviving origin or fallback. Recipe detail reads up to five
active books embedded in its `RecipeDetail`; it does not hydrate relationships
through `GET /recipes/{recipeId}/books`. It owns per-pair mutation
serialization and create-then-attach. `BookBadge` remains a link; selector
choices are separate toggle controls and neither nests another interactive
element.

## Data flows

### Recipe list (`/recipes`) — guarded imperative cursor pagination

```
Auth ready + authenticated ──► loadPage() ──► api.getRecipes(20, cursor)
                                                           │
                                    cursor.set(page.cursor)│
                                                   │       │
                                         hasMore = cursor() !== undefined
                                                   │
                                    "Load more" button (@if hasMore)
                                                   │
                                    ┌──────────────▼──────────────┐
                                    │  computed(filteredRecipes)    │
                                    │  signal(search) →             │
                                    │  r.title.includes(search)    │
                                    │  → filteredRecipes[]         │
                                    └──────────────┬──────────────┘
                                                   │
                                    ┌──────────────▼──────────────┐
                                    │  Template:                   │
                                    │  @if(createError) → banner   │
                                    │  @if(pageError) → retry msg  │
                                    │  @if(search) → clear button  │
                                    │  @for filteredRecipes        │
                                    │    → app-recipe-card × N     │
                                    │  @if(hasMore) → "Load more"  │
                                    └──────────────────────────────┘
```

The list intentionally remains the current guarded imperative `loadPage()` flow for this scope rather than using `resource()`. It waits for auth readiness, skips all API calls while anonymous, captures an auth generation and list generation for each request, and discards stale results after logout, refresh, a newer page request, or destruction. Incoming pages are reconciled by recipe ID rather than appended blindly; active records replace an existing ID and tombstoned IDs remain hidden after a delete race. Undo uses the coordinator's operation ID and reloads/reconciles the server-confirmed record. The states are **checking** — account-readiness placeholder; **anonymous portal** — private-shelf message and Log in action; **authenticated loading** — six card skeletons; **authenticated error** — retry message; **empty** — no recipes message; **no-match** — search-specific message and Clear search; and **success** — result count, recipe cards, cursor Load more, and the end-of-list message. The search input uses the placeholder `Search recipes`, and the authenticated list owns the list-level New recipe action. Recipe cards use a rounded clipped moss left rail without clipping the card link's visible keyboard focus.

### Recipe detail (`/recipes/:id`) — per-part click-to-edit with debounced per-part PATCH

```
Route :id ──► withComponentInputBinding() ──► input.required<string>(id)   (UUID v4)
                                                       │
                    resource(getRecipeById(id)) ──► recipeResource.value
                                                       │
             resource(authorResource) ──pipes───► UserBadge user display
                                                       │
               isOwner() = recipe.userId === auth.userId()
                                                       │
                Owner actions:
                  ├─ title / servings text ──► startEditing(part)
                  │    flush pending save → clone server-confirmed recipe
                  │    → editingPart.set(part) → focusFirstField(part)
                  ├─ ingredient row ──► startEditingIngredient(index)
                  │    flush pending save → clone server-confirmed recipe
                  │    → editingIngredientIndex.set(index) → focus name field
                  ├─ + Add ingredient ──► onIngredientAdd()
                  │    append empty row → editingIngredientIndex.set(index)
                  │    → focus name field → debounce valid typed content
                  ├─ ingredient move/remove ──► onIngredientMove*/onIngredientRemove(index)
                  │    mutate full array → immediate PATCH (serialized)
                  ├─ existing step text ──► startEditingStep(index)
                  │    part switch: flush + await + route-id guard
                  │    → editingStepIndex.set(index) → focus step textarea
                  └─ "+ Add step" / "Add your first step" ──► onStepAdd()
                       append empty row → editingStepIndex.set(index)
                       → focus new step textarea → onFieldChange('steps')
                       → debounce 800ms (or Enter)
                                                       │
                Field / ingredient row / step textarea ──► onFieldChange(part) ──► scheduleSave(part)
                     │                                     │
                     │                           debounce 800ms (AUTO_SAVE_MS)
                     ▼                                     │
              saveStatus = 'saving'              doSave(part, buildPatch(part))
              savingPart = part                          │
                                                         ▼
                                   ┌───── saveQueue (serialized) ─────┐
                                   │  PATCH /recipes/:id               │
                                    │ 200 → recipeResource.update(merge)│
                                    │        saveStatus = 'saved' (3s)  │
                                    │  400 → row draft/error semantics │
                                    │  404 → "This recipe no longer     │
                                    │        exists" + navigate /recipes│
                                    │  other incl. 401 → 'error'       │
                                    └───────────────────────────────────┘
```

States: **Loading** — skeleton; **Not found** — "That recipe isn't in the pantry." + back; **Load error** — "Couldn't load this recipe." + back; **View mode** — read-only per-part cards, the title and the servings count are click-to-edit for the owner (a pencil appears on hover/focus), each ingredient row and step text are per-row click-to-edit triggers, the ingredient and step icon rails are hover-revealed, and the quiet add actions are directly visible; the meta line is split (servings above, ingredient/step counts below the steps), and neither ingredients nor steps has a block **Edit**/**Done** button; **Per-part edit mode** — exactly one title/portion part, ingredient row, or step row is open at a time. Ingredient name/quantity/unit edits use Enter/Esc and debounce a full ingredients array; Add appends an empty row and opens its editor, with valid content committed by debounce or Enter; only ingredient remove/reorder actions PATCH immediately, and the last ingredient cannot be removed. Step rows use Enter/Esc (Shift+Enter newline), typed content is debounced, remove/reorder PATCH immediately, and Add appends an empty row whose non-empty content commits by debounce or Enter; live-draft guards keep rapid actions from re-cloning stale server state, while structural controls are disabled during the corresponding save and editor-open continuations re-check the route id; **Save status** — idle / saving / saved (3 s) / error.

The per-part edit state machine lives in `recipe-detail.ts`: `editingPart: signal<EditPart | null>` covers title and portion sessions, `editingIngredientIndex: signal<number | null>` marks the one open ingredient row, and `editingStepIndex: signal<number | null>` marks the one open step row; these editor signals are mutually exclusive. `editModel` is the live draft, `displayedIngredients` selects the live ingredient draft while a row/save/error is active, `saveStatus` reports idle / saving / saved / error, `savingPart` drives per-part "Saving…" text and disabled controls, and `backendErrorPart` scopes the error chrome. Ingredient row edits use Enter/Esc through `scheduleSave('ingredients') → doSave('ingredients', buildPatch('ingredients'))`, which PATCHes the full ingredients array after validation and an 800 ms debounce; Esc cancels only the pending debounce, and an in-flight PATCH still merges. Add only appends an empty row and opens its editor, with valid content committed by debounce or Enter. Ingredient remove/reorder actions mutate the current server-confirmed array and are the only ingredient structural actions that PATCH immediately; the last row cannot be removed. Sibling ingredient triggers and rails remain mounted but inert during row editing. A 400 from row text preserves its open draft and editor; a 400 or other error from editor-less remove/reorder preserves no open editor, and the next structural action re-clones server-confirmed state before applying a new mutation. Step text edits use the same debounced `scheduleSave('steps') → doSave('steps', buildPatch('steps'))` pipeline, which PATCHes the full steps array. Remove/reorder are view-mode buttons guarded by the live draft and PATCH immediately; the directly visible "+ Add step"/"Add your first step" actions append an empty row, set `editingStepIndex`, focus the new textarea, and schedule the non-empty content through the debounce or Enter. The ingredient and step rails are disabled while their part save is in flight because view indices are stale. Switching from a live draft to another part or row session flushes and awaits the merge, then re-checks the route id so a mid-await navigation cannot open an editor on or merge a PATCH into the new recipe; Add is the append-safe exception for the corresponding live draft. A serialized `saveQueue` prevents concurrent PATCHes from interleaving within one browser, but complete-array saves remain last-write-wins across clients. Each save sends only the edited part's fields as a `PatchRecipe` body; for ingredients and steps that field is the complete array. The 200 response is merged into the client resource value, with the submitted ingredient/steps patch as a fallback when a partial response omits the changed array, so a partial echo can never blank out fields the template reads.

### Recipe-detail row actions

Ingredient and step structural actions are owner-only. Fine-pointer devices use
the existing desktop rail on row hover or focus; the explicit touch affordance
is selected by `(hover: none) and (pointer: coarse)`, not by viewport width, so
hybrid trackpads keep the desktop behavior. Each owner row has a Lucide
ellipsis trigger with contextual labelling and `aria-expanded`/`aria-controls`;
its labelled `role="group"` panel contains the same 44 px Move up, Move down,
and Remove buttons in normal Tab order. `RecipeDetail` keeps the disclosure as
transient typed `{ part, index }` state, separate from edit and save state. Only
one panel opens at a time. The panel is fixed, clamped to the viewport, and
does not shift layout. Escape and outside pointer activation close it and return
focus to the originating trigger. Scrolling dismisses it intentionally without
stealing focus, so an offscreen trigger is never focused. Route changes, ownership loss,
editing, and structural saves clear the target so stale indices cannot act on a
new row or recipe. Reduced motion removes transition duration while preserving
the same geometry and focus behavior.

This is a component-layer interaction change only. `RecipeDetail` still uses
the existing `RECIPE_API` port, ownership checks, serialized `saveQueue`, and
the existing per-part PATCH payloads. No API, save protocol, authentication,
backend, CORS, or AWS/frontend-topology boundary changes are part of this
feature.

### OIDC Auth Flow (`AuthService` via `angular-auth-oidc-client`)

```
User clicks "Log in" ──► AuthService.login()
                            │ oidcSecurityService.authorize()
                            │ store current URL as authReturnPath
                            ▼
                    Redirect to Cognito Hosted UI
                            │
                    User authenticates in Cognito
                            │
                    Redirect back to app (any page)
                            │
                    angular-auth-oidc-client intercepts the callback
                            │ exchange code for tokens
                            ▼
                    AuthService.checkSession() via oidcSecurityService.checkAuth()
                      │ on every page load (constructor)
                      │   → isAuthenticated, userData, idToken, accessToken
                      │   → signals update: userId.set(userData.sub)
                      │   → token cached in memory (interceptor uses getCachedToken())
                      │   → authReturnPath restored from sessionStorage → deep-link
                      │   → isLoading.set(false)
                      │   // isAuthenticated/userId only when a token is present (checkSession token-presence gate)
                      │
                      │ On 401 from any API call:
                      │   AuthService.refreshToken()
                      │     → forceRefreshSession() refreshes; the refreshed
                      │       token is cached (interceptor Bearer header)
                      │     → no-op guard: while the library's own silent renew
                      │       runs, forceRefreshSession short-circuits; the
                      │       implementation polls up to ~1 s for a token that
                      │       differs from the rejected one
                      │     → event-gated defer: while EventTypes.SilentRenewStarted
                      │       is observed (PublicEventsService), the failure is
                      │       deferred (bounded ~2 s) until SilentRenewFailed /
                      │       NewAuthenticationResult or a changed token
                      │     → failure: cachedToken/isAuthenticated/userId all
                      │       cleared; user must re-login
                      │
                    logout ──► oidcSecurityService.logoff()
                                → clear tokens, redirect to Cognito /logout
```

> **Note:** There is no dedicated `/login` or `/callback` page. The login flow triggers a redirect from any page. The OIDC library handles the callback transparently — no custom route or component needed. Deep-link restoration is handled via `authReturnPath` in `sessionStorage`.

## Key types

```ts
type Unit = 'g' | 'kg' | 'mg' | 'cup' | 'tsp' | 'tbsp' | 'u' | 'l' | 'ml';

interface Ingredient {
  name: string;
  quantity: number;
  unit: Unit;
}

interface Recipe {
  id: string; // UUID v4
  userId: string; // Cognito sub
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
  status: 'ACTIVE' | 'PENDING_DELETE';
  undoUntil?: number; // Unix epoch seconds; present during the undo window
  ttl?: number; // Unix epoch seconds; cleanup eligibility, eventual cleanup
}

interface RecipeDetail extends Recipe {
  books: Book[]; // up to five active embedded books on a single-recipe read
}

interface User {
  id: string; // Cognito sub
  name: string;
  email: string;
  emailVerified?: boolean; // present after Cognito email confirmation
}

interface PaginatedRecipes {
  recipes: Recipe[];
  cursor?: string; // next-page opaque token from backend
}

interface PatchRecipe {
  title?: string;
  portion_number?: number;
  ingredients?: Ingredient[];
  steps?: string[];
}

interface Book {
  id: string;
  userId: string;
  bookName: string;
  normalizedBookName: string;
  icon: string;
  color: string; // canonical uppercase #RRGGBB
  status: 'ACTIVE' | 'PENDING_DELETE';
  undoUntil?: number;
  ttl?: number;
}

interface RecipeBook {
  userId: string;
  recipeId: string;
  bookId: string;
}

interface PaginatedBooks {
  books: Book[];
  cursor?: string;
}

interface CreateBook {
  bookName: string;
  icon: string;
  color: string;
}

interface PatchBook {
  bookName?: string;
  icon?: string;
  color?: string;
}

interface RecipeApi {
  getRecipes(limit?: number, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedRecipes>;
  getRecipeById(id: string, abortSignal?: AbortSignal): Promise<RecipeDetail | undefined>;
  createRecipe(abortSignal?: AbortSignal): Promise<Recipe>;
  updateRecipe(id: string, patch: PatchRecipe, abortSignal?: AbortSignal): Promise<Recipe>;
  deleteRecipe(id: string, abortSignal?: AbortSignal): Promise<Recipe>;
  undoDeleteRecipe(id: string, abortSignal?: AbortSignal): Promise<Recipe>;
}

interface UserApi {
  createUser(name: string, email: string, signal?: AbortSignal): Promise<User>;
  getUserById(id: string, signal?: AbortSignal): Promise<User | undefined>;
}

interface BookApi {
  getBooks(limit?: number, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedBooks>;
  getBookById(id: string, abortSignal?: AbortSignal): Promise<Book>;
  createBook(input: CreateBook, abortSignal?: AbortSignal): Promise<Book>;
  updateBook(id: string, patch: PatchBook, abortSignal?: AbortSignal): Promise<Book>;
  deleteBook(id: string, abortSignal?: AbortSignal): Promise<Book>;
  undoDeleteBook(id: string, abortSignal?: AbortSignal): Promise<Book>;
  attachBook(recipeId: string, bookId: string, abortSignal?: AbortSignal): Promise<RecipeBook>;
  detachBook(recipeId: string, bookId: string, abortSignal?: AbortSignal): Promise<void>;
  getRecipeBooks(
    recipeId: string,
    limit?: number,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedBooks>;
  getBookRecipes(
    bookId: string,
    limit?: number,
    cursor?: string,
    abortSignal?: AbortSignal,
  ): Promise<PaginatedRecipes>;
}
```

## Layers and responsibilities

| Layer         | Path                | Owns                                                                                                                                                                            | Depends on                                                                                      |
| ------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Core / Models | `core/models/`      | `Recipe`, `Ingredient`, `Unit`, `User`, `Book`, `RecipeBook`, book pagination and patches                                                                                       | Nothing                                                                                         |
| Core / API    | `core/api/`         | `RecipeApi`, `UserApi`, complete `BookApi`, `PaginatedRecipes`, `PaginatedBooks`, `HttpRecipeApi`, `HttpUserApi`, `HttpBookApi`, errors, tokens                                 | `@angular/common/http`, `@angular/core`, `AuthService` (for 401 retry), models                  |
| Core / Books  | `core/books/`       | `BookCatalogService`: active session catalog, cursor/loading/error state, selected-book cache, generation invalidation                                                          | `BOOK_API`, `AuthService`, models                                                               |
| Core / Auth   | `core/auth/`        | `AuthService` (wraps `angular-auth-oidc-client`), `authInterceptor`, `userResolver`                                                                                             | `angular-auth-oidc-client`, `environment`, `sessionStorage`                                     |
| Layout        | `layout/header/`    | Header: Oak Recipe brand and account controls                                                                                                                                   | `@angular/router`, `AuthControls`                                                               |
| Shared UI     | `shared/ui/`        | `RecipeCard`, `AuthControls`, `SaveIndicator`, `UserBadge`, `BookSelector`                                                                                                      | `@angular/router` (RecipeCard, AuthControls); `User`/`Book` models (UserBadge, BookSelector)    |
| Features      | `features/recipes/` | List page (guarded pagination, title search, book query filter, management and deletion arbitration); detail page (editing, embedded-book relationships and create-then-attach) | `RECIPE_API`, `BOOK_API`, `USER_API`, `BookCatalogService`, `AuthService`, shared UI components |
| Shared UI     | `shared/ui/`        | `BookModal`, `BookPicker`, `BookBadge`, `BookSelector`, `book-color`: presentational book controls and shared color presentation; no API injection                              | `Book` model, `@angular/router` (badge)                                                         |
| Features      | `features/auth/`    | Signup page                                                                                                                                                                     | `USER_API`, `AuthService`                                                                       |
| Shell         | `app.ts`            | Skip link, header, `<router-outlet>`, footer                                                                                                                                    | `layout/`, `@angular/router`                                                                    |

## Routing

```ts
{ path: '',          pathMatch: 'full', redirectTo: 'recipes' },
{ path: 'recipes',   loadComponent: () => import('...recipe-list') },
{ path: 'recipes/new',
  loadComponent: () => import('./features/recipes/recipe-new/recipe-new'),
  canActivate: [requireAuthenticated, createRecipeAndRedirect] },
{ path: 'recipes/:id', loadComponent: () => import('...recipe-detail') },
{ path: 'signup',    loadComponent: () => import('...signup') },
{ path: '**',        redirectTo: 'recipes' },
```

> **Auth routes:** There is no `/login` or `/callback` route. Authentication is triggered inline via `AuthService.login()` which redirects to Cognito Hosted UI. The OIDC library (`angular-auth-oidc-client`) handles the callback transparently on return to any page. The `signup` page gates its form behind auth state — unauthenticated users see a "Log in to continue" prompt that triggers the OIDC flow.

- `withComponentInputBinding()` binds `:id` to `input.required<string>()` (UUID v4)
- `canActivate` runs the named `requireAuthenticated` guard first. It waits for auth readiness and redirects anonymous or pending navigation to `/recipes` without calling the API. Only after it returns `true` does `createRecipeAndRedirect` issue the server-side `POST /recipes`, then redirect to the detail page with `state: { isNew: true }` to auto-open the title editor once
- **Known limitation (new-recipe flow):** the auto-open reads `router.currentNavigation()` once at construction, so navigating from one recipe detail to a freshly created recipe (same component instance) does not re-trigger it — the flow is first-instance only (pre-existing behavior, preserved)
- Lazy pages use **default export** — clean `loadComponent: () => import('...')`

## AWS frontend topology

### Lifecycle mutation boundary

Recipe deletion is intended to be a server-confirmed `ACTIVE → PENDING_DELETE`
transition; the backend evidence for that contract is still pending.
The detail page flushes and awaits any pending PATCH before calling DELETE;
PATCH-before-DELETE is deterministic because the backend writes complete
recipe fields. `RecipeDeletionCoordinator` serializes duplicate DELETE calls
per ID, captures an operation ID and authentication generation, and exposes
restoration events. Logout invalidates coordinator state. Feature callers,
not the coordinator, guard stale responses after route change, component
destruction, or ownership loss so those responses cannot update their UI.
The list uses tombstones and ID reconciliation to prevent a stale page from
reintroducing a deleted record. No mutation is retried automatically; 400,
404, and 409 remain backend-defined outcomes and are not verified here.

The UI keeps lifecycle fields separate from transient UI fields. `status` is
the server state (`ACTIVE` or `PENDING_DELETE`); `undoUntil` and `ttl` are
epoch-second values returned by the server during pending deletion. `ttl` is a
DynamoDB cleanup eligibility timestamp, not a deletion deadline; cleanup is
asynchronous and best effort. Client
epochs (`authGeneration`, `listGeneration`, `operationGeneration`, and
`saveGeneration`) only invalidate stale asynchronous work and are not sent to
the API. `saveStatus` transitions `idle → saving → saved` (three-second
display) or `error`; deletion uses its own pending/error state and the toast
uses visible, pending, success, and error states.

Deletion and undo are coordinated, not globally broadcast. The coordinator
owns the toast action and its operation identity; the list owns collection
reconciliation and focus; the detail page owns editor flushing and route
navigation. After successful removal, focus moves to the next recipe link or
the list heading/search fallback. After undo, the restored recipe is either
updated in place or reloaded, and focus returns to the restored link/heading.
All action buttons preserve reserved geometry, visible keyboard focus, and a
44 px target; transient disclosures are dismissed without focusing an
offscreen trigger.

Books use the same server-confirmed lifecycle boundary. Active management and
filter lists omit `PENDING_DELETE` books, but relationship records are retained.
The feature owner removes a book from active choices and clears a selected
`bookId` only after conditional delete succeeds. The shared five-second Undo
coordinator arbitrates `(resourceKind, id)`, so recipe and book operations do
not replace one another's toast action. A pending deep link is hydrated directly
until `undoUntil` expires. Relationship controls remain server-confirmed:
same-intent requests are suppressed, opposite intents queue per
`(recipeId, bookId)`, and each completed request rehydrates active relationships.
Late results are discarded after route reuse, logout, ownership loss, or
destruction.

The CDK-owned `infra/` application defines `LeafOakRecipeFrontendStack`. It
creates one generated-name, private, encrypted S3 bucket with `RETAIN` removal
policy and one CloudFront distribution. The bucket is not a website endpoint and
is readable only through the distribution's CloudFront Origin Access Control
(OAC). The bucket policy grants `s3:GetObject` to the CloudFront service and
scopes the grant with the distribution's `AWS:SourceArn`.

```
Operator ──manual build/upload──► retained S3 bucket
                                      ▲
Browser ──HTTPS──► CloudFront ─────────┘
    │                 │
    │                 └──403/404──► /index.html (200) ──► Angular Router
    │
    ├──OIDC redirect──► Cognito Hosted UI
    │
    └──direct HTTPS API calls──► API Gateway ──► Lambda ──► DynamoDB
                                  (not a CloudFront origin)
```

CloudFront is global; the S3 bucket is created in the CDK stack's selected AWS
region. The distribution uses its default `cloudfront.net` hostname because no
custom domain or certificate is defined. Stack outputs are:

- `BucketName` — generated retained S3 bucket name
- `DistributionId` — CloudFront distribution ID
- `CloudFrontUrl` — default public CloudFront URL
- `Region` — stack region containing the bucket

The CDK stack stops at infrastructure provisioning. Build artifacts cross the
manual upload boundary through the S3 commands in the [production deployment
runbook](../README.md#aws-frontend-deployment); CDK does not upload application
files.

### CloudFront SPA configuration

The app is served from the private S3 origin as a single-page application. Error
responses preserve Angular Router deep links:

```
403 → /index.html (200)
404 → /index.html (200)
```

This is required for client-side routes, but it also means a missing static asset
can receive the HTML shell instead of a distinct 404. Clients and operators must
check asset content types when diagnosing a missing or stale file.

### Security headers

One custom CloudFront response headers policy is attached to every cache behavior:

```yaml
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
```

### Cache tiers and invalidation

- Default behavior, including `index.html` and extensionless routes: CloudFront caching disabled; `index.html` is uploaded with `no-cache,max-age=0,must-revalidate`.
- `*.js` and `*.css`: CloudFront optimized caching; production uploads set `public,max-age=31536000,immutable` because Angular emits content-hashed filenames.
- `assets/*`: CloudFront optimized caching; the manual upload gives assets one-hour origin metadata with `public,max-age=3600`.
- Fonts, images, JSON, and the favicon outside `assets/*`: retain the one-hour upload metadata but use the default behavior unless matched by another explicit path.
- Direct API Gateway calls: outside this CloudFront origin and not cached by this distribution. There is no `/api/*` CloudFront behavior.

After a release, target the shell and known non-hashed entry paths rather than
purging hashed bundles:

```bash
aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" \
  --paths '/' '/index.html' '/assets/*' '/favicon.ico'
```

Use `--paths '/*'` only when a deliberate full purge is approved. See the README

## Books feature boundary

`BookApi` is the complete core port for book lifecycle and RecipeBook relationships:
`getBooks`, `getBookById`, `createBook`, `updateBook`, `deleteBook`,
`undoDeleteBook`, `attachBook`, `detachBook`, `getRecipeBooks`, and
`getBookRecipes`. `HttpBookApi` is registered as `BOOK_API`; it waits for auth,
passes abort signals, performs the existing one-time 401 refresh, and uses the
existing 20-second HTTP timeout. The attach request is deliberately bodyless:
`POST /recipes/{recipeId}/books/{bookId}` sends no JSON body, and detach normalizes
the backend `{}` response to `void`.

`BookCatalogService` owns only the authenticated session's active-book cache,
cursor/loading/error state, selected-book resolution, and generation invalidation.
The recipe-list feature owns book management and deletion requests; recipe detail
owns embedded-book relationship attach/detach and create-then-attach orchestration.
`BookModal`, `BookPicker`, `BookBadge`, `BookSelector`, and `book-color` are
presentational and never inject APIs. The modal has ten canonical preset radios
plus a separate custom color input; its preview and badges use the shared
`readableForeground` helper. Badges are links; selector choices are separate
toggle controls. The selector's book-specific Lucide icons and check marks are
decorative and reused consistently; selection is conveyed by `aria-pressed` and
the check state, never by color alone.

Single-recipe reads return `RecipeDetail`, including up to five active embedded books;
collection recipe responses remain plain `Recipe` objects. Recipe detail therefore makes
no `GET /recipes/{recipeId}/books` hydration request. `getRecipeBooks()` remains available
for other paginated relationship consumers. Attach and detach send no request body and use
the direct endpoint response; after either mutation, detail reloads `GET /recipes/{id}` and
updates its relationship state only from that server-confirmed response.

`HttpBookApi` treats a 401 as an authentication transport failure: it refreshes the token
and replays the request once. 429 and 504 are transient transport failures with bounded
backoff retries. They are not business retries and do not trigger login or silently alter
relationship intent. Detail has no relationship-specific retry action; the BookPicker's
catalog retains its separate `GET /books` recovery path.

Book deletion shares the existing global five-second Undo toast and coordinator
with recipe deletion. The coordinator arbitrates `(resourceKind, id)` operations;
feature owners reconcile server-confirmed resources, clear a selected `bookId`
after confirmed deletion, and guard late results after route destruction, logout,
or ownership changes. Active catalogs omit pending books, while retained
relationships remain queryable according to the backend lifecycle contract.
for the complete build, upload, metadata, verification, and teardown procedure.
