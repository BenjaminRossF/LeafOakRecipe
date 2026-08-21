# LeafOakRecipe — Developer & Agent Guide

Angular 22 standalone SPA with Tailwind CSS v4, Vitest, OIDC auth via `angular-auth-oidc-client`, and HTTP API layer backed by AWS serverless.

## Commands

| Command                         | Action                                 |
| ------------------------------- | -------------------------------------- |
| `pnpm start` / `ng serve`       | Dev server at `http://localhost:4200/` |
| `pnpm build` / `ng build`       | Production build to `dist/`            |
| `pnpm test` / `ng test`         | Vitest via `@angular/build:unit-test`  |
| `pnpm generate` / `ng generate` | Angular CLI schematics (see below)     |
| `pnpm prettier`                 | Format with Prettier                   |

## Stack conventions

### Angular 22 defaults (never set explicitly)

- Do **not** set `standalone: true` (default).
- Do **not** set `changeDetection: OnPush` (default in v22+).
- Do **not** set `@Injectable({ providedIn: 'root' })` for new singletons — prefer `@Service()`.
- Use `inject()` instead of constructor DI.
- Prefer native control flow: `@if`, `@for` (always `track`), `@switch`.
- Prefer `class` bindings over `ngClass` / `ngStyle`.

### Generation rules (`pnpm generate`)

Create components and services with `pnpm generate`. Hand-write only non-schematic artifacts (interfaces, injection tokens, seed data).

```bash
# Service (then set autoProvided: false when token-provided)
pnpm generate service core/api/name

# Eager component
pnpm generate component layout/name --style=none

# Shared presentational component
pnpm generate component shared/ui/name --style=none

# Lazy route page (default export for loadComponent)
pnpm generate component features/module/name --style=none --export-default
```

**Rules:**

- Paths are **relative to `src/app`** — never `src/app/...` in the generate name.
- Always `--style=none` (Tailwind utilities in templates).
- Lazy pages: `--export-default` for clean `loadComponent: () => import('...')`.
- Services: no `--type` suffix → `name.ts` / class `Name`.
- Service that's provided via token: post-edit to `@Service({ autoProvided: false })` (no CLI flag).
- Never pass `--skip-tests`.

### Tailwind v4

CSS-first config via `@theme { ... }` in `src/styles.css`. **No** `tailwind.config.js`, no `@tailwind` directives, no `@apply` walls. All design tokens are CSS custom properties under `@theme`.

Use only **complete class strings** in templates — dynamic `'text-' + x` is not detected at build time.

Component CSS is an escape hatch only. The component style budget is 4kB/8kB in production — prefer utility classes.

### TypeScript 6.0

- `module: "preserve"`, `target: ES2022`
- Path aliases: `@app/*` → `src/app/*`, `@shared/*` → `src/app/shared/*`
- Prefer `@shared/ui/...` for shared UI imports; `@app/core/...` for domain/models

### Testing

- **Vitest globals** — `describe`, `it`, `expect` are global (configured in `tsconfig.spec.json`)
- **`whenStable()`** — use `await fixture.whenStable()` over `detectChanges()` as the primary assertion trigger
- **`setInput()`** — use `fixture.componentRef.setInput('prop', value)` for signal inputs
- **`RouterTestingHarness`** — for routed page components
- **`{ provide: RECIPE_API, useValue: fakeApi }`** — never import seed data in tests
- **Mock API tests** — use `new MockRecipeApi()` directly, not `TestBed.inject()` (since `autoProvided: false`)
- **Debounce tests: use real timers, not `vi.useFakeTimers()`** — under Angular 22's zoneless scheduler + Vitest, `vi.useFakeTimers()` makes `fixture.whenStable()` hang (`PendingTasks` + `scheduleCallbackWithRafRace` arm a tail timer that fake-advancing never fires) and can trip the upstream NG01904 orphan-field blur race on row removal (angular/angular#66711). Wait out the debounce with a real `await wait(ms)` helper (`new Promise(r => setTimeout(r, ms))`, 800 ms debounce → wait ≥ 900 ms), add small `wait(50)` settles after pending-save resolution and **before removing a focused row** (real-browser click latency makes this ordering natural; jsdom's `click()` does not move focus), and keep `afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); })`. See `doc/features/reactive-state.md` and the recipe-detail spec.

### Prettier & EditorConfig

- `printWidth: 100`, `singleQuote: true`, Angular HTML parser
- 2-space indent, UTF-8, LF line endings

## Architecture

### Folder layout (Angular-approved)

```
src/app/
├── core/                     Domain models + API ports (no UI)
│   ├── models/               Recipe, Ingredient, User
│   ├── api/                  RecipeApi, UserApi, tokens, HTTP implementations, error types
│   └── auth/                 AuthService (angular-auth-oidc-client wrapper), interceptors, resolver
├── layout/                   Eager shell chrome
│   └── header/                 Oak Recipe brand + account controls only
├── shared/ui/                Presentational multi-feature components
│   ├── recipe-card/
│   ├── auth-controls/
│   ├── save-indicator/
│   └── user-badge/
├── features/                 Lazy route pages
│   ├── recipes/
│   │   ├── recipe-list/      Guarded imperative browse + search + New recipe (default export)
│   │   ├── recipe-new/       Create stub + redirect (default export)
│   │   └── recipe-detail/    Per-part click-to-edit + debounced per-part PATCH (default export)
│   └── auth/
│       └── signup/           Registration (default export)
├── app.ts                    Root: skip link, header, router-outlet, footer
├── app.config.ts             Router, HTTP client, OIDC config, RECIPE_API + USER_API providers
└── app.routes.ts             Redirects + lazy loadComponent only
```

**Ownership rules:**

- Features never import `mock-recipes.ts` or `MockRecipeApi` — only `RECIPE_API`
- No feature-level barrel `index.ts` re-exporting pages + mocks
- `app.config.ts` references `MockRecipeApi` **class** only via `useClass`; seed data stays in the mock service
- The header owns the `Oak Recipe` brand and account controls; it has no Recipes or New recipe links. The authenticated recipe list owns the list-level New recipe action.

### Backend swap (when API exists)

1. `pnpm generate service core/api/http-recipe-api`
2. Implement `RecipeApi`, `@Service({ autoProvided: false })`
3. In `app.config.ts`: `provideHttpClient()` + `{ provide: RECIPE_API, useClass: HttpRecipeApi }`
4. Remove `MockRecipeApi` provider
5. Component layer unchanged

### Authentication

Auth uses **`angular-auth-oidc-client`** with Cognito Hosted UI. There is no dedicated `/login` or `/callback` page — the OIDC library triggers a redirect to Cognito from any page and handles the callback transparently.

- `AuthService` wraps `OidcSecurityService` (signals: `isAuthenticated`, `isLoading`, `userId`, and display-only `userEmail`)
- `authInterceptor` attaches `Authorization: Bearer <token>` to API requests
- `app.config.ts` configures via `provideAuth()` with Cognito authority, client ID, scopes
- Deep-link restoration uses `authReturnPath` in `sessionStorage`
- Token refresh is handled by the library (`silentRenew: true`, `useRefreshToken: true`)

**Interceptor injection rule (do not break):** `authInterceptor` calls `inject(AuthService)` **after** the `environment.apiUrl` guard, never before. `AuthService`'s constructor calls `checkAuth()`, whose token-exchange POST is a non-API request — the guard short-circuits it and avoids an `NG0200` circular dependency (fixed 2026-07-31; see `doc/changes/2026-07-31-oidc-login-fix.md`).

**Dev environment wiring:** dev builds compile `environment.development.ts` via `fileReplacements` in `angular.json` (`build.configurations.development`). Keep `cognito.region` set in both env files — the OIDC authority URL is `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`. Restart the dev server after touching `angular.json`.

### Reactive state

- `resource()` for async detail data from `RecipeApi`; the recipe list is the documented guarded imperative `loadPage()` exception
- `computed()` for client-side search filtering
- `input.required()` for route param binding (recipe `id` is a UUID string — no `numberAttribute` transform)
- `@for (...; track item.id)` everywhere
- **Forbid** data-fetching `effect()` — only side effects (document title updates, route-param reset, 401→login redirect)
- `AuthService` exposes signals: `isAuthenticated`, `isLoading`, `userId`, and display-only `userEmail`
- Recipe-list initialization awaits `AuthService.waitForReady()` and calls `loadPage()` only after authentication is confirmed; no anonymous recipe API call is allowed. Auth readiness gating and list loading do not use a data-fetching `effect()`.

### Auth-gated create route

- `/recipes/new` is lazy-loaded and uses `canActivate: [requireAuthenticated, createRecipeAndRedirect]`.
- `requireAuthenticated` awaits OIDC readiness and redirects anonymous or pending navigation to `/recipes` without calling the recipe API.
- `createRecipeAndRedirect` runs only after authentication succeeds, creates the blank recipe, and redirects to its detail route.

### Design language

The recipe-detail **title editor** is the base of the app's editorial design
style — "discreet editorial editing": borderless inputs typed like the content
they edit, sr-only chrome, keyboard-first commit (Enter saves/closes, Esc
cancels), motion that never shifts layout (softened `outline-leaf/50` focus
ring, 200 ms fade). Read `doc/features/discreet-editor-design.md` before
extending the style or changing the title editor — it records the decisions,
interaction contract, and rollout guardrails.

### Build budgets (production)

| Budget          | Threshold              | Current              |
| --------------- | ---------------------- | -------------------- |
| Initial chunk   | 500kB warn / 1MB error | ~265 kB              |
| Component style | 4kB warn / 8kB error   | N/A (`--style=none`) |

## Skills & subagents

Skills in `.agents/skills/`:

- `angular-developer` — code generation & architecture guidance
- `frontend-design` — visual design direction
- `playwright-cli` — e2e browser testing

Reviewer subagents available:

- `angular-reviewer-subagent` — audits Angular architecture
- `frontend-design-subagent` — UX/UI review
- `vite-reviewer-subagent` — build/bundle analysis
