# Architecture

## Component tree

```
<App>
  <a#skip-link />                Skip to main content
  <app-header />                 Sticky brand + "Recipes" nav
  <main#main-content>
    <router-outlet />
    ├── <app-recipe-list />      /recipes        (lazy)
    │     └── <app-recipe-card />  (× N)
    └── <app-recipe-detail />    /recipes/:id    (lazy)
  </main>
  <footer />                     "LeafOak · recipes for the home table"
</App>
```

## Dependency graph

```
                  ┌──────────────────┐
                  │    app.config     │
                  │ provideRouter()   │
                  │ {RECIPE_API, Mock}│
                  └────────┬─────────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
         ┌────▼─────┐ ┌───▼────┐ ┌─────▼──────┐
         │  App.ts  │ │ Header │ │RecipesList │
         │ Router   │ │(layout)│ │  (lazy)    │
         │ Outlet   │ └────────┘ │            │
         └──────────┘            │ inject(    │
                                 │  RECIPE_API│
                                 │ )          │
                                 │ resource() │
                                 └─────┬──────┘
                                       │
                           ┌───────────┼───────────┐
                           │           │           │
                      ┌────▼─────┐ ┌──▼─────┐ ┌───▼──────────┐
                      │RecipeCard│ │Recipes │ │ MockRecipeApi│
                      │(shared)  │ │ Detail │ │ (core/api)   │
                      │          │ │ (lazy) │ │              │
                      │input()   │ │inject( │ │ autoProvided │
                      │recipe    │ │ RECIPE │ │ : false      │
                      │RouterLink│ │ _API)  │ │              │
                      └──────────┘ │resource│ │ MOCK_RECIPES │
                                   │   ()   │ │ (seed data)  │
                                   └────────┘ └──────────────┘
```

## Data flow

### Recipe list (`/recipes`)

```
User navigates  ──►  route activates  ──►  RecipeList component
                                                   │
                                   inject(RECIPE_API).getAll(signal)
                                                   │
                                        ┌──────────▼──────────┐
                                        │   resource()         │
                                        │   isLoading → true   │
                                        │   value → Recipe[]   │
                                        │   error → Error      │
                                        └──────────┬──────────┘
                                                   │
                                         ┌─────────▼─────────┐
                                         │  computed()         │
                                         │  signal('search') → │
                                         │  filter by name    │
                                         │  → filteredRecipe[] │
                                         └─────────┬─────────┘
                                                   │
                                          ┌────────▼────────┐
                                          │  Template:        │
                                          │  @if(isLoading)   │ → skeleton
                                          │  @if(error)       │ → error state
                                          │  @if(empty)       │ → no catalog
                                          │  @if(no match)    │ → clear search
                                          │  @else            │ → app-recipe-card × N
                                          └──────────────────┘
```

States handled:
- **Loading** — 6 card-shaped skeletons, `aria-busy="true"`, SR-only text
- **Error** — "Couldn't load recipes."
- **Catalog empty** — "No recipes on the shelf yet."
- **Search empty** — "Nothing matches X." + Clear search button
- **Success** — result count + responsive grid

### Recipe detail (`/recipes/:id`)

```
Route :id  ──►  withComponentInputBinding()  ──►  input.required(id)
                                                         │
                                          resource({ params: () => id(),
                                            loader: api.getById(id, signal) })
                                                         │
                                               ┌─────────▼─────────┐
                                               │ Template:          │
                                               │ @if(isLoading)     │ → skeleton
                                               │ @if(error)         │ → error + back
                                               │ @if(!value)        │ → "not in pantry"
                                               │ @else              │
                                               │  ├─ Title, price   │
                                               │  ├─ Description    │
                                               │  └─ Ingredients    │
                                               │     ledger (aside) │
                                               └───────────────────┘
```

Desktop: 60/40 split — metadata left, sticky ingredients panel right. Mobile: single column stack.

## Key types

```ts
interface Recipe {
  id: number;
  name: string;
  description: string;
  price: number;
  ingredients: Ingredient[];
}

interface Ingredient {
  name: string;
  quantity: number;
}

interface RecipeApi {
  getAll(signal?: AbortSignal): Promise<Recipe[]>;
  getById(id: number, signal?: AbortSignal): Promise<Recipe | undefined>;
}
```

## Layers and responsibilities

| Layer | Path | Owns | Depends on |
|-------|------|------|------------|
| Core | `core/` | `Recipe`, `Ingredient`, `RecipeApi`, `RECIPE_API`, mock impl, seed data | Nothing |
| Layout | `layout/` | Header nav | `@angular/router` |
| Shared UI | `shared/ui/` | `RecipeCard` (presentational) | `@app/core/models`, `@angular/router` |
| Features | `features/recipes/` | List page, detail page | `RECIPE_API`, `RecipeCard` |
| Shell | `app.ts` | Skip link, header, outlet, footer | `layout/`, `@angular/router` |

## Routing

```ts
{ path: '',          redirectTo: 'recipes' },
{ path: 'recipes',   loadComponent: () => import('...recipe-list') },
{ path: 'recipes/:id', loadComponent: () => import('...recipe-detail') },
{ path: '**',        redirectTo: 'recipes' },
```

- `withComponentInputBinding()` binds `:id` to `input.required<number>()`
- Lazy pages use **default export** — no `.then(m => m.Component)`
- `RouterTestingHarness` in test suites with `withComponentInputBinding()` in test providers
