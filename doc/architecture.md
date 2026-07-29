# Architecture

## Component tree

```
<App>
  <a#skip-link />                  Skip to main content
  <app-header />                   Sticky brand + nav + auth
  │   ├── RouterLink "LeafOak"
  │   ├── RouterLink "Recipes"
  │   ├── @if(auth) RouterLink "New recipe"
  │   └── <app-auth-controls />    Login / logout (Cognito Hosted UI)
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
│    │  AuthControls      │   │    OAuth PKCE flow     │
│    │  SaveIndicator     │   │    Cognito Hosted UI   │
│    │  UserBadge         │   │    Token cache + refresh│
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

### OAuth PKCE (`AuthService`)

```
User clicks login ──► AuthService.login()
                        │ generate code_verifier + code_challenge (S256)
                        │ store verifier in localStorage, state in sessionStorage
                        │ redirect to Cognito /oauth2/authorize
                        ▼
Cognito Hosted UI ──► redirect back with ?code= & ?state=
                        │
                        ▼
AuthService.checkSession()  (constructor, runs on every page load)
  │ validate state (CSRF)
  │ POST /oauth2/token (authorization_code grant)
  │   → id_token, refresh_token
  │   → decode JWT: userId = sub, isAuthenticated = true
  │   → cache id_token with expiresAt
  │   → store refresh_token in localStorage
  │
  │ On 401 from any API call:
  │   POST /oauth2/token (refresh_token grant)
  │     → new id_token, retry failed request once
  │     → failure: clear auth state, user must re-login
  │
logout ──► clear tokens + redirect to Cognito /logout
```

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
| Core / Auth | `core/auth/` | `AuthService` (OAuth PKCE), `authInterceptor`, `devUserInterceptor`, `userResolver` | `environment`, browser Web Crypto, localStorage, sessionStorage |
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
