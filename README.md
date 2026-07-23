# LeafOakRecipe

Angular 22 recipe browser — browse home-cook dishes, see ingredients, price, and descriptions. Built with standalone components, signals, and a swappable mock API layer.

## Quick start

```bash
pnpm install
pnpm start        # http://localhost:4200
pnpm test         # Vitest
pnpm build        # Production build to dist/
```

## Architecture

The frontend is an Angular 22 standalone SPA backed by an injectable data layer that currently uses in-memory mock data. When the backend is ready, swap the provider — components don't change.

```
src/app/
├── core/                       Domain models + API ports
│   ├── models/recipe.ts        Recipe, Ingredient
│   └── api/
│       ├── recipe-api.ts       RecipeApi interface + RECIPE_API token
│       ├── mock-recipes.ts     Seed data (8 recipes)
│       └── mock-recipe-api.ts  MockApi (300ms delay, abort support)
├── layout/header/              App chrome (sticky nav)
├── shared/ui/recipe-card/      Presentational recipe card
├── features/recipes/
│   ├── recipe-list/            Browse + search (lazy)
│   └── recipe-detail/          Detail + ingredients ledger (lazy)
└── app.ts, app.config.ts, app.routes.ts
```

Key technical choices:

- **Signals + `resource()`** for async state — loading, error, empty, and success are first-class states
- **`RECIPE_API` injection token** + `MockRecipeApi` → swap to `HttpRecipeApi` with one provider change
- **Lazy `loadComponent`** routes — list and detail are separate chunks
- **Tailwind v4 CSS-first** — design tokens in `styles.css`, utilities in templates, no per-component CSS
- **Vitest** via `@angular/build:unit-test`; 12 tests, 6 suites

## Documentation

| Document | What |
|----------|------|
| [`AGENTS.md`](AGENTS.md) | Commands, conventions, generation rules for developers and AI agents |
| [`doc/architecture.md`](doc/architecture.md) | Component tree, data flow, dependency graph |
| [`doc/features/`](doc/features/) | Technical deep-dives per feature |

## Stack

Angular 22 · TypeScript 6.0 · Tailwind CSS v4 · Vitest · pnpm
