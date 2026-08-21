# Lazy Routing & Code Splitting

## Route configuration

```ts
// src/app/app.routes.ts
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'recipes' },
  {
    path: 'recipes',
    loadComponent: () => import('./features/recipes/recipe-list/recipe-list'),
  },
  {
    path: 'recipes/new',
    loadComponent: () => import('./features/recipes/recipe-new/recipe-new'),
    canActivate: [requireAuthenticated, createRecipeAndRedirect],
  },
  {
    path: 'recipes/:id',
    loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail'),
  },
  {
    path: 'signup',
    loadComponent: () => import('./features/auth/signup/signup'),
  },
  { path: '**', redirectTo: 'recipes' },
];
```

> **Auth note:** There is no `/login` or `/callback` route. Authentication uses the `angular-auth-oidc-client` library which triggers a redirect to Cognito Hosted UI from any page and handles the callback transparently. The `signup` page gates its form behind auth state internally.

**Critical rule:** never statically import feature components in `app.routes.ts`. All feature imports must be dynamic `import()` calls. A single static import collapses code splitting entirely.

The create route composes the named `requireAuthenticated` guard before
`createRecipeAndRedirect`. `requireAuthenticated` awaits the one-shot OIDC
readiness contract and redirects anonymous or pending direct navigation to
`/recipes` without logging in, writing a return path, or touching the API. Only
after that guard succeeds does `createRecipeAndRedirect` call `POST /recipes`,
navigate to the new detail route with `state: { isNew: true }`, or store the
create error and return to `/recipes`.

## Default exports

Lazy route components use **default export**:

```ts
// recipe-list.ts
export default class RecipeList { ... }

// recipe-detail.ts
export default class RecipeDetail { ... }
```

This enables clean imports:

```ts
loadComponent: () => import('./features/recipes/recipe-list/recipe-list');
// No .then(m => m.RecipeList) needed
```

## Route param binding

```ts
// app.config.ts
provideRouter(routes, withComponentInputBinding())

// recipe-detail.ts
readonly id = input.required<string>();
```

`withComponentInputBinding()` reads `:id` from the URL and feeds it directly into the component's `input()`. No `ActivatedRoute` injection, no manual subscription.

## Production chunk graph

```
Initial (265 kB):
  main           (app shell, header, router)
  styles         (Tailwind utilities + design tokens)

Lazy:
  recipe-list    (5.9 kB)  → loads on /recipes
  recipe-new     (3.5 kB)  → loads on /recipes/new
  recipe-detail  (3.9 kB)  → loads on /recipes/:id
  signup         (4.2 kB)  → loads on /signup
```

Both lazy chunks reference `RecipeCard` (shared), which is pulled into a common chunk by the build. The card itself is under `shared/ui/` and imported with:

```ts
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';
```

## Route testing

Routed components use `RouterTestingHarness`:

```ts
const harness = await RouterTestingHarness.create();
await harness.navigateByUrl('/recipes', RecipeList);
await harness.fixture.whenStable();
```

Detail tests must include `withComponentInputBinding()` in their test providers:

```ts
provideRouter([{ path: 'recipes/:id', component: RecipeDetail }], withComponentInputBinding());
```

## Barrel file policy

**No feature-level `index.ts`** that re-exports pages + mocks. Barrels widen HMR invalidation, weaken code splitting, and risk accidentally pulling mock data into feature chunks.
