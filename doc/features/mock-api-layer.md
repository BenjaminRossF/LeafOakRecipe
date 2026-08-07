# Mock API Layer

## Why

The backend does not exist yet. The frontend needs to ship with realistic data and loading behavior that feels like a real network call. When the API arrives, the swap must be a one-line provider change.

## Design

```
RECIPE_API token (InjectionToken<RecipeApi>)
       │
       │  provide: RECIPE_API, useClass: MockRecipeApi
       │
       ▼
MockRecipeApi                           (later → HttpRecipeApi)
  implements RecipeApi
  delay(300ms, abortSignal)            // simulates network latency
  reads MOCK_RECIPES (seed data)
  returns structuredClone()             // prevents mutation
```

## API contract

```ts
// src/app/core/api/recipe-api.ts
export interface RecipeApi {
  getAll(abortSignal?: AbortSignal): Promise<Recipe[]>;
  getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined>;
}

export const RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API');
```

Only two methods for MVP: list all and get by id. Both accept an optional `AbortSignal` so stale requests can be cancelled during fast navigation.

## Mock implementation

```ts
@Service({ autoProvided: false })
export class MockRecipeApi implements RecipeApi {
  async getAll(abortSignal?: AbortSignal): Promise<Recipe[]> {
    await delay(300, abortSignal);
    return MOCK_RECIPES.map((r) => structuredClone(r));
  }

  async getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined> {
    await delay(300, abortSignal);
    const found = MOCK_RECIPES.find((r) => r.id === id);
    return found ? structuredClone(found) : undefined;
  }
}
```

Key decisions:

- **`autoProvided: false`** — the mock is never root-injectable. It only exists through the `RECIPE_API` token binding in `app.config.ts`. This prevents accidental `inject(MockRecipeApi)` in components (they should only depend on `RECIPE_API`).
- **300ms delay** — enough to trigger loading skeletons and `aria-busy` in the UI, fast enough to feel snappy.
- **`structuredClone()`** — returns fresh copies so tests and components can't accidentally mutate seed data.
- **`delay()` supports `AbortSignal`** — when the user navigates quickly, the previous resource loader cancels its inflight request via the signal passed from `resource()`.

## Seed data

8 home-cook recipes in `src/app/core/api/mock-recipes.ts`:

```ts
export const MOCK_RECIPES: readonly Recipe[] = [
  { id: 1, name: 'Herb Garden Frittata', price: 8.50, ... },
  { id: 2, name: 'Roasted Root Medley',   price: 11.00, ... },
  // ...
] as const;
```

**Ownership rule:** `MOCK_RECIPES` is imported **only** from `mock-recipe-api.ts`. Never from `main.ts`, `app.ts`, `app.config.ts`, or feature components. This keeps mock data on the service chunk (lazy/async), not the initial bundle.

## Provider wiring

```ts
// src/app/app.config.ts
providers: [
  provideRouter(routes, withComponentInputBinding()),
  { provide: RECIPE_API, useClass: MockRecipeApi },
];
```

## Features consuming the API

```ts
// RecipeList
private readonly api = inject(RECIPE_API);
readonly recipesResource = resource({
  loader: ({ abortSignal }) => this.api.getAll(abortSignal),
});

// RecipeDetail
readonly id = input.required<number, string>({ transform: numberAttribute });
readonly recipeResource = resource({
  params: () => this.id(),
  loader: ({ params, abortSignal }) => this.api.getById(params, abortSignal),
});
```

Features never import `MockRecipeApi` or `MOCK_RECIPES`. They only consume `RECIPE_API`.

## Testing

Mock API tests use **direct construction** (never `TestBed.inject()` because `autoProvided: false`):

```ts
beforeEach(() => {
  api = new MockRecipeApi();
  vi.useFakeTimers();
});
```

Features provide a fake API via the token:

```ts
{ provide: RECIPE_API, useValue: { getAll: async () => recipes, getById: async (id) => ... } }
```

## Swap to real backend

When the API exists:

1. `pnpm generate service core/api/http-recipe-api`
2. Implement `RecipeApi`, mark `@Service({ autoProvided: false })`
3. `app.config.ts`: add `provideHttpClient()` + change `useClass`
4. **Component layer is untouched** — same `RECIPE_API` token, same `resource()` contract
