# Architecture

## Component tree

```
<App>
  <a#skip-link />                  Skip to main content
  <app-header />                   Sticky brand + nav + auth
  │   ├── RouterLink "LeafOak"
  │   ├── RouterLink "Recipes"
   │   ├── @if(auth) RouterLink "New recipe"
   │   └── <app-auth-controls />    Log in / out (OIDC redirect)
   <main#main-content>
     <router-outlet />
     ├── <app-recipe-list />        /recipes             (lazy)
     │     ├── search input + clear
     │     ├── @for <app-recipe-card />  (× N)           (presentational, input() recipe)
     │     └── "Load more" button (cursor-based)
     ├── <app-recipe-detail />      /recipes/:id         (lazy)
     │     ├── <app-user-badge />    Author name/loading  (presentational, input() user)
     │     ├── <app-save-indicator /> idle/saving/saved/error
     │     └── @if(isEditing)       Signal forms
     │           ├── Title input    (max 80 chars)
     │           ├── Portion number (min 1)
     │           ├── Ingredients    (dynamic add/remove, Unit select)
     │           └── Steps          (dynamic add/remove, reorder up/down)
     └── <app-signup />             /signup              (lazy)
           ├── @if(!auth) → "Log in to continue" link triggers OIDC
           └── FormField name + email → HttpUserApi
  </main>
  <footer />                       "LeafOak · recipes for the home table"
</App>
```

## Dependency graph

```
┌─────────────────────────────────────────────────────────────────┐
│  app.config.ts                                                  │
│  provideRouter(routes, withComponentInputBinding())             │
│  provideHttpClient(withInterceptors([authInterceptor,           │
│    devUserInterceptor]))                                        │
│  provideAuth({ config })  ← angular-auth-oidc-client           │
│  { RECIPE_API, useClass: HttpRecipeApi }                        │
│  { USER_API, useClass: HttpUserApi }                            │
└──────────────────┬──────────────────────────────────────────────┘
                   │
      ┌────────────┼────────────────────────────────────────┐
      │            │                                        │
┌─────▼──────┐ ┌───▼───────┐ ┌─────────────────────────────┐
│  App.ts    │ │  Header   │ │      Feature pages (lazy)   │
│  Router    │ │ (layout)  │ │                             │
│  Outlet    │ │           │ │  RecipeList                 │
│            │ │ inject(   │ │    inject(RECIPE_API)       │
│            │ │  AuthSvc) │ │    signal(allRecipes,       │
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
│            │               │    effect(auto-save)        │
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
│                             │  devUserInterceptor     │
│                             │    X-Dev-UserId (dev)   │
│                             │                        │
│                             │  Models                 │
│                             │    Recipe, Ingredient,  │
│                             │    Unit, User           │
│                             │    PaginatedRecipes     │
│                             │    PatchRecipe          │
│                             │    ApiErrorResponse     │
│                             └────────────────────────┘
```

## Data flows

### Recipe list (`/recipes`) — cursor-based pagination

```
Component init ──► api.getRecipes(20, cursor) ──► allRecipes.append(page.recipes)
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

States: **Loading more** — disabled "Loading…" button; **Page error** — "Couldn't load more recipes."; **Create error** — banner from sessionStorage; **Search empty** — result count + clear.

### Recipe detail (`/recipes/:id`) — reactive auto-save

```
Route :id ──► withComponentInputBinding() ──► input.required(id)
                                                       │
                    resource(getRecipeById(id)) ──► recipeResource.value
                                                       │
             resource(authorResource) ──pipes───► UserBadge user display
                                                       │
              @if(isOwner && isNew) ──► enterEditMode() ──► auto-focus
                                                       │
              Form signals (recipeForm)                │
                onFieldChange() ──► scheduleSave()     │
                     │                    │           │
                     ▼              debounce 800ms    │
                saveStatus =           │              │
                'saving'     ──► doSave(patch)        │
                                    │                 │
                              ┌─────▼─────────────────▼─────┐
                              │  PATCH /recipes/:id          │
                              │  200 → saveStatus = 'saved'  │
                              │  400 → backendError banner   │
                              │  403 → exit edit mode        │
                              │  Err → saveStatus = 'error'  │
                              │  401 → auto refresh token    │
                              └──────────────────────────────┘
```

States: **Loading** — skeleton; **Not found** — "Recipe not found." + back; **Error** — error + back; **View mode** — metadata + ingredients + steps (read-only); **Edit mode** — form fields with auto-save; **Save status** — idle / saving / saved (3s) / error.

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
                      │
                      │ On 401 from any API call:
                      │   oidcSecurityService.forceRefreshSession()
                      │     → new tokens, retry failed request once
                      │     → failure: clear auth state, user must re-login
                      │
                    logout ──► oidcSecurityService.logoff()
                                → clear tokens, redirect to Cognito /logout
```

> **Note:** There is no dedicated `/login` or `/callback` page. The login flow triggers a redirect from any page. The OIDC library handles the callback transparently — no custom route or component needed. Deep-link restoration is handled via `authReturnPath` in `sessionStorage`.

## Key types

```ts
type Unit = 'g' | 'kg' | 'mg' | 'cup' | 'spoon' | 'l' | 'ml';

interface Ingredient {
  name: string;
  quantity: number;
  unit: Unit;
}

interface Recipe {
  id: string;          // UUID v4
  userId: string;      // Cognito sub
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
}

interface User {
  id: string;
  name: string;
  email: string;
}

interface PaginatedRecipes {
  recipes: Recipe[];
  cursor?: string;     // next-page opaque token from backend
}

interface PatchRecipe {
  title?: string;
  portion_number?: number;
  ingredients?: { name: string; quantity: number; unit: string }[];
  steps?: string[];
}

interface RecipeApi {
  getRecipes(limit?: number, cursor?: string, signal?: AbortSignal): Promise<PaginatedRecipes>;
  getRecipeById(id: string, signal?: AbortSignal): Promise<Recipe | undefined>;
  createRecipe(signal?: AbortSignal): Promise<Recipe>;
  updateRecipe(id: string, patch: PatchRecipe, signal?: AbortSignal): Promise<Recipe>;
}

interface UserApi {
  createUser(name: string, email: string, signal?: AbortSignal): Promise<User>;
  getUserById(id: string, signal?: AbortSignal): Promise<User | undefined>;
}
```

## Layers and responsibilities

| Layer | Path | Owns | Depends on |
|-------|------|------|------------|
| Core / Models | `core/models/` | `Recipe`, `Ingredient`, `Unit`, `User` | Nothing |
| Core / API | `core/api/` | `RecipeApi`, `UserApi`, `PaginatedRecipes`, `PatchRecipe`, `HttpRecipeApi`, `HttpUserApi`, `ApiErrorResponse`, tokens (`RECIPE_API`, `USER_API`) | `@angular/common/http`, `@angular/core`, `AuthService` (for 401 retry), models |
| Core / Auth | `core/auth/` | `AuthService` (wraps `angular-auth-oidc-client`), `authInterceptor`, `devUserInterceptor`, `userResolver` | `angular-auth-oidc-client`, `environment`, `localStorage`, `sessionStorage` |
| Layout | `layout/header/` | Header: brand, nav, conditionally "New recipe" | `@angular/router`, `AuthService`, `AuthControls` |
| Shared UI | `shared/ui/` | `RecipeCard`, `AuthControls`, `SaveIndicator`, `UserBadge` | `@angular/router` (RecipeCard, AuthControls); `User` model (UserBadge) |
| Features | `features/recipes/` | List page (pagination + search), detail page (auto-save edit mode) | `RECIPE_API`, `USER_API`, `AuthService`, shared UI components |
| Features | `features/auth/` | Signup page | `USER_API`, `AuthService` |
| Shell | `app.ts` | Skip link, header, `<router-outlet>`, footer | `layout/`, `@angular/router` |

## Routing

```ts
{ path: '',          pathMatch: 'full', redirectTo: 'recipes' },
{ path: 'recipes',   loadComponent: () => import('...recipe-list') },
{ path: 'recipes/new', canActivate: [ () => {                   // guard: POST /recipes, redirect to new recipe
    const api = inject(RECIPE_API);
    const router = inject(Router);
    return api.createRecipe().then(r => { router.navigate(['/recipes', r.id], { state: { isNew: true } }); return false; })
      .catch(() => router.parseUrl('/recipes'));
  }]},
{ path: 'recipes/:id', loadComponent: () => import('...recipe-detail') },
{ path: 'signup',    loadComponent: () => import('...signup') },
{ path: '**',        redirectTo: 'recipes' },
```

> **Auth routes:** There is no `/login` or `/callback` route. Authentication is triggered inline via `AuthService.login()` which redirects to Cognito Hosted UI. The OIDC library (`angular-auth-oidc-client`) handles the callback transparently on return to any page. The `signup` page gates its form behind auth state — unauthenticated users see a "Log in to continue" prompt that triggers the OIDC flow.

- `withComponentInputBinding()` binds `:id` to `input.required<string>()`
- `canActivate` fires server-side `POST /recipes` to create a blank recipe, then redirects to the detail page with `state: { isNew: true }` to auto-trigger edit mode
- Lazy pages use **default export** — clean `loadComponent: () => import('...')`

## CloudFront SPA configuration

The app is served from S3 via CloudFront as a single-page application.

### S3 Origin Access Control (OAC)

- S3 bucket is **not public** — access is via CloudFront OAC only
- CloudFront distribution has an origin access control identity with `s3:GetObject` permissions on the bucket

### Error pages (SPA routing)

```
403 → /index.html (200)
404 → /index.html (200)
```

All non-file requests return `index.html` so Angular's router can handle them client-side.

### Security headers

```yaml
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
```

Set via a CloudFront response headers policy attached to the default cache behavior.

### Cache invalidation

- `index.html`: **no-cache** (max-age=0, must-revalidate) — always fetch latest on deploy
- JS/CSS bundles (content-hashed): **1 year** (max-age=31536000, immutable) — fingerprinted filenames guarantee cache-busting
- API calls (`/api/*`): **not cached** by CloudFront (forward all headers, disable caching)

On deploy, run `aws cloudfront create-invalidation --distribution-id $DISTRIBUTION_ID --paths "/*"` to purge `index.html` and any stale asset references.
