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
    path: 'recipes/:id',
    loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail'),
  },
  { path: '**', redirectTo: 'recipes' },
];
```

**Critical rule:** never statically import feature components in `app.routes.ts`. All feature imports must be dynamic `import()` calls. A single static import collapses code splitting entirely.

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
loadComponent: () => import('./features/recipes/recipe-list/recipe-list')
// No .then(m => m.RecipeList) needed
```

## Route param binding

```ts
// app.config.ts
provideRouter(routes, withComponentInputBinding())

// recipe-detail.ts
readonly id = input.required<number, string>({ transform: numberAttribute });
```

`withComponentInputBinding()` reads `:id` from the URL and feeds it directly into the component's `input()`. No `ActivatedRoute` injection, no manual subscription.

## Production chunk graph

```
Initial (265 kB):
  main           (app shell, header, router)
  styles         (Tailwind utilities + design tokens)

Lazy:
  recipe-list    (5.9 kB)  → loads on /recipes
  recipe-detail  (3.9 kB)  → loads on /recipes/:id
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
provideRouter(
  [{ path: 'recipes/:id', component: RecipeDetail }],
  withComponentInputBinding(),
)
```

## Barrel file policy

**No feature-level `index.ts`** that re-exports pages + mocks. Barrels widen HMR invalidation, weaken code splitting, and risk accidentally pulling mock data into feature chunks.
