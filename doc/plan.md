# LeafOakRecipe MVP Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working MVP frontend that lists recipes, shows recipe detail (ingredients, price, description), and talks to a mock API layer that can later swap to a real backend without touching UI components.

**Architecture:** Angular 22 standalone app with signal-based state and `resource()` for async loads. A `RECIPE_API` injection token + `MockRecipeApi` (delayed Promises) simulate the backend. Feature routes lazy-load list and detail pages. Shell (header + outlet) stays on the initial chunk; mock seed data is imported only by the mock API class.

**Tech Stack:** Angular 22, Tailwind CSS v4 (CSS-first `@theme`), Vitest via `@angular/build:unit-test`, pnpm, path aliases `@app/*` and `@shared/*`.

**Design direction:** “Pantry label” — cream paper surfaces, moss/bark palette, Bitter (headings) + Source Sans 3 (body/UI). Cards read like jar labels (meta row → title → description), not generic SaaS cards with leaf icon spam. Price is ledger text with tabular nums, not candy badges.

**Scaffolding rule (user requirement):** Create **all components and services** with `pnpm generate ...` (`ng generate`). Hand-write only non-schematic artifacts (domain interfaces, injection tokens, mock seed data). After generate, edit the scaffolded files — do not recreate parallel hand-made trees.

---

## CLI generation conventions

Approved by Angular reviewer for this workspace (Angular 22, prefix `app`, sourceRoot `src`).

### Global rules

| Rule | Detail |
|------|--------|
| Command | Always `pnpm generate <schematic> ...` from **workspace root** |
| Paths | Relative to **`src/app`** — e.g. `layout/header`, **never** `src/app/layout/header` |
| Components | `--style=none` (Tailwind in templates; no empty `.css` / no `styleUrl`) |
| Lazy pages | Also `--export-default` for clean `loadComponent: () => import('...')` |
| Services | No `--type` → files `name.ts` / class `Name` (not `.service.ts` / `NameService`) |
| Defaults leave alone | Do **not** pass `--standalone` or `--change-detection`; do **not** re-add those to the decorator after generate |
| Tests | Do **not** pass `--skip-tests` |
| Token-provided services | CLI emits bare `@Service()`; **post-edit** to `@Service({ autoProvided: false })` (no CLI flag) |
| Hand-write only | Models, `RecipeApi` + `RECIPE_API`, `MOCK_RECIPES` |
| No facade service | Components inject `RECIPE_API` directly — do **not** generate a `RecipeService` for MVP |
| Imports | Shared UI via `@shared/ui/...`; core via `@app/core/...`. Do **not** rewrite CLI `templateUrl` to aliases |

### Generate cheat sheet (run once each, then edit)

```bash
# Service (mock API) — then set autoProvided: false
pnpm generate service core/api/mock-recipe-api

# Eager shell chrome — named export
pnpm generate component layout/header --style=none

# Shared presentational — named export
pnpm generate component shared/ui/recipe-card --style=none

# Lazy route pages — default export
pnpm generate component features/recipes/recipe-list --style=none --export-default
pnpm generate component features/recipes/recipe-detail --style=none --export-default
```

### Expected CLI output names

| Generate | Files | Class | Selector / export |
|----------|-------|-------|-------------------|
| `service core/api/mock-recipe-api` | `mock-recipe-api.ts`, `mock-recipe-api.spec.ts` | `MockRecipeApi` | named |
| `component layout/header --style=none` | `header.ts`, `.html`, `.spec.ts` (no `.css`) | `Header` | `app-header`, named |
| `component shared/ui/recipe-card --style=none` | `recipe-card.*` | `RecipeCard` | `app-recipe-card`, named |
| `component features/recipes/recipe-list --style=none --export-default` | `recipe-list.*` | `RecipeList` | **default** export |
| `component features/recipes/recipe-detail --style=none --export-default` | `recipe-detail.*` | `RecipeDetail` | **default** export |

### Styling policy

- **Default:** Tailwind utilities in templates; design tokens + a11y/motion in global `src/styles.css`.
- **`--style=none`:** preferred (Angular + Vite reviewers) — avoids empty CSS pipeline and style-budget noise.
- Component CSS is an **escape hatch only** (complex pseudo/keyframes that utilities cannot express). Do not dump one-off colors into component sheets — tokens stay global.

---

## Constraints & non-goals

| Do | Do not |
|----|--------|
| `pnpm generate` for components/services | Hand-create component/service class files from scratch |
| Mock `getAll` / `getById` only | Create/edit forms, tags, sort, pagination |
| Lazy `loadComponent` for features | Static imports of feature pages in `app.routes.ts` |
| `resource()` for async data | `effect()` that fetches data |
| `@Service({ autoProvided: false })` + token DI | Root-auto-provided mock; `environment.ts` for mock toggle |
| Tailwind utilities + global tokens | Large per-component CSS / `@apply` walls (4kB style budget) |
| CSS-first Tailwind v4 | `tailwind.config.js`, `@tailwind` directives, custom `vite.config.ts` |
| Text placeholders via layout | Fake food images / gray image boxes |
| WCAG AA, skip link, focus management | Decorative leaf icons on every card, dark mode, marketing home |

**Angular v22 defaults (never set explicitly after generate):**
- Do **not** set `standalone: true` (default).
- Do **not** set `changeDetection: OnPush` (CLI/v22 default; decorator omits it).
- Prefer `class` bindings over `ngClass` / `ngStyle`.
- Prefer `inject()` over constructor DI.
- Prefer `@Service()` over `@Injectable({ providedIn: 'root' })`.
- Use native control flow: `@if`, `@for` (always `track`), `@switch`.

**Build constraints:**
- Initial budget: 500kB warn / 1MB error. Keep shell thin; mock data only via mock API class.
- Component style budget: 4kB warn / 8kB error — prefer utilities; `--style=none` on generate.
- Use existing aliases `@app/*`, `@shared/*`. No new Vite config, proxy, SSR, or `provideHttpClient` until backend exists.
- No feature-level barrel `index.ts` that re-exports pages + mocks.

---

## File structure (CLI-realistic)

```
src/
├── index.html                          # fonts preconnect + stylesheet
├── styles.css                          # Tailwind + @theme design tokens
└── app/
    ├── app.ts                          # shell: skip link, header, outlet, footer
    ├── app.html
    ├── app.css                         # existing scaffold — leave as-is
    ├── app.config.ts                   # router + RECIPE_API provider
    ├── app.routes.ts                   # redirects + lazy loadComponent only
    ├── app.spec.ts                     # shell tests (not recipe-card)
    ├── core/
    │   ├── models/
    │   │   └── recipe.ts               # HAND: Recipe, Ingredient
    │   └── api/
    │       ├── recipe-api.ts           # HAND: interface + RECIPE_API token
    │       ├── mock-recipes.ts         # HAND: seed data (6–8 recipes)
    │       ├── mock-recipe-api.ts      # GENERATE service; edit autoProvided: false
    │       └── mock-recipe-api.spec.ts # GENERATE then rewrite tests
    ├── layout/
    │   └── header/
    │       ├── header.ts               # GENERATE --style=none
    │       ├── header.html
    │       └── header.spec.ts
    ├── shared/
    │   └── ui/
    │       └── recipe-card/
    │           ├── recipe-card.ts      # GENERATE --style=none
    │           ├── recipe-card.html
    │           └── recipe-card.spec.ts
    └── features/
        └── recipes/
            ├── recipe-list/
            │   ├── recipe-list.ts      # GENERATE --style=none --export-default
            │   ├── recipe-list.html
            │   └── recipe-list.spec.ts
            └── recipe-detail/
                ├── recipe-detail.ts    # GENERATE --style=none --export-default
                ├── recipe-detail.html
                └── recipe-detail.spec.ts
```

**Delete after move:** `src/app/models.ts` (replaced by `core/models/recipe.ts`).

**Optional later (YAGNI until second use):** extract `empty-state`, `loading-skeleton`, `search-field` via `pnpm generate component shared/ui/... --style=none`. MVP inlines loading/empty/error in list and detail templates.

**Folder conventions (Angular-approved):**
- `core/` — domain models + API ports/adapters (not mixed into app root)
- `layout/` — eager shell chrome
- `shared/ui/` — presentational multi-feature UI
- `features/recipes/` — lazy recipe pages only (no feature-local mock data folder)
- Features never import `mock-recipes` or `MockRecipeApi` — only `RECIPE_API`

---

## Design tokens (lock these)

### Colors (`@theme` in `styles.css`)

| Token | Hex | Role |
|-------|-----|------|
| `--color-cream` | `#FAF8F5` | App ground |
| `--color-cream-deep` | `#F0EBE3` | Alt surface / skeleton / footer |
| `--color-ink` | `#2C2416` | Primary text |
| `--color-ink-muted` | `#5C5346` | Secondary / meta (not sage for small text) |
| `--color-moss` | `#3F5C45` | Brand, links, primary chrome |
| `--color-moss-deep` | `#2A3D30` | Hover/active brand |
| `--color-sage` | `#A8B5A0` | Borders, dividers only |
| `--color-leaf` | `#5B8A62` | Focus / sparse interactive highlight |
| `--color-danger` | `#8B3A2F` | Errors |
| `--color-surface` | `#FFFCF8` | Card face |

### Typography

| Role | Family | Load weights |
|------|--------|--------------|
| Display / titles | **Bitter** | 600 |
| Body / UI / price | **Source Sans 3** | 400, 600 |

Fallbacks: Bitter → `Georgia, 'Times New Roman', serif`; Source Sans 3 → `system-ui, sans-serif`.

Type scale: `xs` 0.75rem · `sm` 0.875rem · `base` 1rem · `lg` 1.125rem · `xl` 1.5rem · `2xl` 2rem.

### Layout rules

- Shell: sticky header `h-14`–`h-16`, `main#main-content` `max-w-6xl mx-auto px-4 sm:px-6 py-8`, minimal footer.
- List grid: 1 / 2 (`sm`) / 3 (`lg`) cols; gap `gap-5`–`gap-6`.
- Card stack: meta (ingredient count · price) → title (2-line clamp) → description (2–3 line clamp, muted). Whole card is one link. Optional 2–3px moss left hairline. Hover lift only under `prefers-reduced-motion: no-preference`.
- Detail: back link; mobile stack; `md+` ~60/40 with sticky ingredients panel; name | qty rows, qty right-aligned `tabular-nums`.
- Search: labelled field, clear when non-empty, live result count, dual empty copy (catalog empty vs no matches).

### Interface copy

| State | Copy |
|-------|------|
| List empty | “No recipes on the shelf yet.” |
| Search empty | “Nothing matches “{query}.”” + Clear search |
| Detail 404 | “That recipe isn’t in the pantry.” + Browse recipes |
| Detail error | “Couldn’t load this recipe.” + Browse recipes |
| List error | “Couldn’t load recipes.” + retry affordance if easy, else refresh message |
| Loading (SR) | “Loading recipes…” / “Loading recipe…” (`sr-only` ok with skeleton) |

### Document titles

- List: `Recipes · LeafOak`
- Detail: `{name} · LeafOak`
- 404 detail: `Recipe not found · LeafOak`

---

## States matrix

| Surface | Loading | Empty / 404 | Error | Success |
|---------|---------|-------------|-------|---------|
| List | Card-shaped skeletons + `aria-busy` | Catalog empty copy | Error copy | Grid + count |
| List + search | (filter is sync) | No-matches + clear | — | Filtered grid + count |
| Detail | Detail skeleton / placeholder | Pantry 404 + link home | Error + link | Title, price, desc, ingredients |

---

## Dependency graph (implementation order)

```
Task 1 models (hand-write)
  → Task 2 mock API (hand-write port/seed + generate service)
    → Task 3 design tokens + fonts
      → Task 4 shell + generate header + routes
        → Task 5 generate recipe-card
          → Task 6 generate recipe-list
            → Task 7 generate recipe-detail
              → Task 8 a11y polish + app.spec + build verify
```

---

### Task 1: Domain models (hand-write)

**Files:**
- Create: `src/app/core/models/recipe.ts` (hand-write — no schematic needed)
- Delete: `src/app/models.ts`

> Interfaces can optionally be started with `pnpm generate interface core/models/recipe`, but a single cohesive hand-written file is preferred (Angular reviewer).

- [ ] **Step 1: Create `Recipe` and `Ingredient` types**

```ts
// src/app/core/models/recipe.ts
export interface Ingredient {
  name: string;
  quantity: number;
}

/** Domain recipe. `id` is numeric for mock MVP; HTTP may later use string ids. */
export interface Recipe {
  id: number;
  name: string;
  description: string;
  price: number;
  ingredients: Ingredient[];
}
```

- [ ] **Step 2: Delete legacy file**

```bash
git rm -f src/app/models.ts
```

Nothing should import the old `RecipeModel` name.

- [ ] **Step 3: Commit**

```bash
git add src/app/core/models/recipe.ts
git commit -m "refactor: add Recipe domain model under core"
```

---

### Task 2: Mock API layer

**Files:**
- Create (hand): `src/app/core/api/recipe-api.ts`
- Create (hand): `src/app/core/api/mock-recipes.ts`
- Generate: `src/app/core/api/mock-recipe-api.ts` + `.spec.ts`
- Modify: `src/app/app.config.ts`

**Ownership rule:** `MOCK_RECIPES` is imported **only** from `mock-recipe-api.ts`. Never from `main.ts`, `app.ts`, `app.config.ts`, or feature components. `app.config.ts` only references the `MockRecipeApi` **class** via `useClass`.

- [ ] **Step 1: Hand-write API contract**

```ts
// src/app/core/api/recipe-api.ts
import { InjectionToken } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';

/**
 * Backend port for recipes. Swap MockRecipeApi → HttpRecipeApi in app.config
 * when the real API is ready; feature components stay unchanged.
 */
export interface RecipeApi {
  getAll(abortSignal?: AbortSignal): Promise<Recipe[]>;
  getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined>;
}

export const RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API');
```

- [ ] **Step 2: Hand-write seed data (6–8 short recipes)**

Keep strings short (no HTML, no base64):

```ts
// src/app/core/api/mock-recipes.ts
import { Recipe } from '@app/core/models/recipe';

export const MOCK_RECIPES: readonly Recipe[] = [
  {
    id: 1,
    name: 'Herb Garden Frittata',
    description: 'Eggs, soft herbs, and a warm skillet breakfast for slow mornings.',
    price: 8.5,
    ingredients: [
      { name: 'Eggs', quantity: 6 },
      { name: 'Fresh herbs (mixed)', quantity: 1 },
      { name: 'Milk', quantity: 0.25 },
      { name: 'Butter', quantity: 1 },
    ],
  },
  {
    id: 2,
    name: 'Roasted Root Medley',
    description: 'Carrots, parsnips, and beets with olive oil and thyme.',
    price: 11.0,
    ingredients: [
      { name: 'Carrots', quantity: 4 },
      { name: 'Parsnips', quantity: 3 },
      { name: 'Beets', quantity: 2 },
      { name: 'Olive oil (tbsp)', quantity: 3 },
      { name: 'Thyme sprigs', quantity: 4 },
    ],
  },
  {
    id: 3,
    name: 'Lemon Myrtle Pasta',
    description: 'Bright citrus pasta with garlic, olive oil, and cracked pepper.',
    price: 14.25,
    ingredients: [
      { name: 'Spaghetti (g)', quantity: 400 },
      { name: 'Lemons', quantity: 2 },
      { name: 'Garlic cloves', quantity: 3 },
      { name: 'Olive oil (tbsp)', quantity: 4 },
      { name: 'Parmesan (g)', quantity: 80 },
    ],
  },
  {
    id: 4,
    name: 'Oak-Smoked Bean Stew',
    description: 'Slow beans, smoked paprika, and crusty bread weather.',
    price: 12.0,
    ingredients: [
      { name: 'Dried beans (cups)', quantity: 2 },
      { name: 'Onion', quantity: 1 },
      { name: 'Smoked paprika (tsp)', quantity: 2 },
      { name: 'Vegetable stock (cups)', quantity: 4 },
    ],
  },
  {
    id: 5,
    name: 'Honey Oat Loaf',
    description: 'A tender everyday loaf with honey and rolled oats.',
    price: 6.75,
    ingredients: [
      { name: 'Bread flour (g)', quantity: 400 },
      { name: 'Rolled oats (g)', quantity: 80 },
      { name: 'Honey (tbsp)', quantity: 3 },
      { name: 'Yeast (tsp)', quantity: 2 },
    ],
  },
  {
    id: 6,
    name: 'Crisp Apple Slaw',
    description: 'Shredded apple, cabbage, and a sharp cider dressing.',
    price: 7.5,
    ingredients: [
      { name: 'Green apples', quantity: 2 },
      { name: 'Cabbage (cups shredded)', quantity: 3 },
      { name: 'Cider vinegar (tbsp)', quantity: 2 },
      { name: 'Dijon mustard (tsp)', quantity: 1 },
    ],
  },
  {
    id: 7,
    name: 'Forest Mushroom Toast',
    description: 'Sautéed mushrooms on thick toast with crème fraîche.',
    price: 10.0,
    ingredients: [
      { name: 'Mixed mushrooms (g)', quantity: 300 },
      { name: 'Sourdough slices', quantity: 4 },
      { name: 'Crème fraîche (tbsp)', quantity: 4 },
      { name: 'Garlic cloves', quantity: 2 },
    ],
  },
  {
    id: 8,
    name: 'Evening Lentil Soup',
    description: 'Comfort lentils with carrot, celery, and bay.',
    price: 9.25,
    ingredients: [
      { name: 'Brown lentils (cups)', quantity: 1.5 },
      { name: 'Carrot', quantity: 2 },
      { name: 'Celery stalks', quantity: 2 },
      { name: 'Bay leaves', quantity: 2 },
    ],
  },
] as const;
```

- [ ] **Step 3: Generate the mock service**

```bash
pnpm generate service core/api/mock-recipe-api
```

Expected files:
- `src/app/core/api/mock-recipe-api.ts` — class `MockRecipeApi`, bare `@Service()`
- `src/app/core/api/mock-recipe-api.spec.ts` — CLI default TestBed inject (will be replaced)

- [ ] **Step 4: Implement service (post-edit generated file)**

Replace generated body with:

```ts
// src/app/core/api/mock-recipe-api.ts
import { Service } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';
import { RecipeApi } from './recipe-api';
import { MOCK_RECIPES } from './mock-recipes';

const MOCK_DELAY_MS = 300;

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => resolve(), ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Not root-auto-provided — wired only via RECIPE_API token in app.config. */
@Service({ autoProvided: false })
export class MockRecipeApi implements RecipeApi {
  async getAll(abortSignal?: AbortSignal): Promise<Recipe[]> {
    await delay(MOCK_DELAY_MS, abortSignal);
    return MOCK_RECIPES.map((r) => structuredClone(r));
  }

  async getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined> {
    await delay(MOCK_DELAY_MS, abortSignal);
    const found = MOCK_RECIPES.find((r) => r.id === id);
    return found ? structuredClone(found) : undefined;
  }
}
```

- [ ] **Step 5: Replace generated spec (do not keep `TestBed.inject(MockRecipeApi)`)**

CLI specs assume root auto-provide and break with `autoProvided: false`. Use direct construction:

```ts
// src/app/core/api/mock-recipe-api.spec.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MockRecipeApi } from './mock-recipe-api';

describe('MockRecipeApi', () => {
  let api: MockRecipeApi;

  beforeEach(() => {
    api = new MockRecipeApi();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns all seeded recipes after delay', async () => {
    const promise = api.getAll();
    await vi.advanceTimersByTimeAsync(300);
    const recipes = await promise;
    expect(recipes.length).toBeGreaterThanOrEqual(6);
    expect(recipes[0]).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        name: expect.any(String),
        description: expect.any(String),
        price: expect.any(Number),
        ingredients: expect.any(Array),
      }),
    );
  });

  it('returns a recipe by id', async () => {
    const allPromise = api.getAll();
    await vi.advanceTimersByTimeAsync(300);
    const all = await allPromise;
    const target = all[0];

    const onePromise = api.getById(target.id);
    await vi.advanceTimersByTimeAsync(300);
    const one = await onePromise;
    expect(one).toEqual(target);
  });

  it('returns undefined for unknown id', async () => {
    const promise = api.getById(999_999);
    await vi.advanceTimersByTimeAsync(300);
    await expect(promise).resolves.toBeUndefined();
  });

  it('rejects when aborted before delay completes', async () => {
    const controller = new AbortController();
    const promise = api.getAll(controller.signal);
    controller.abort();
    await vi.advanceTimersByTimeAsync(300);
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});
```

- [ ] **Step 6: Register provider in `app.config.ts`**

```ts
// src/app/app.config.ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { routes } from './app.routes';
import { RECIPE_API } from './core/api/recipe-api';
import { MockRecipeApi } from './core/api/mock-recipe-api';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    { provide: RECIPE_API, useClass: MockRecipeApi },
  ],
};
```

- [ ] **Step 7: Run tests — expect pass**

```bash
pnpm test -- --run src/app/core/api/mock-recipe-api.spec.ts
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/app/core/api src/app/app.config.ts
git commit -m "feat: add mock RecipeApi with delayed responses"
```

---

### Task 3: Design tokens, fonts, global base

**Files:**
- Modify: `src/styles.css`
- Modify: `src/index.html`

- [ ] **Step 1: Add font preconnect + stylesheet to `index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>LeafOakRecipe</title>
    <base href="/" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" type="image/x-icon" href="favicon.ico" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Bitter:wght@600&family=Source+Sans+3:wght@400;600&display=swap"
      rel="stylesheet"
    />
  </head>
  <body class="bg-cream text-ink antialiased">
    <app-root></app-root>
  </body>
</html>
```

- [ ] **Step 2: Replace `styles.css` with Tailwind + tokens**

```css
/* src/styles.css */
@import 'tailwindcss';

@theme {
  --color-cream: #faf8f5;
  --color-cream-deep: #f0ebe3;
  --color-ink: #2c2416;
  --color-ink-muted: #5c5346;
  --color-moss: #3f5c45;
  --color-moss-deep: #2a3d30;
  --color-sage: #a8b5a0;
  --color-leaf: #5b8a62;
  --color-danger: #8b3a2f;
  --color-surface: #fffcf8;

  --font-display: 'Bitter', Georgia, 'Times New Roman', serif;
  --font-sans: 'Source Sans 3', system-ui, sans-serif;

  --shadow-card: 0 1px 2px rgb(44 36 22 / 0.06), 0 4px 12px rgb(44 36 22 / 0.04);
  --shadow-card-hover: 0 2px 4px rgb(44 36 22 / 0.08), 0 8px 20px rgb(44 36 22 / 0.08);
}

@layer base {
  html {
    font-family: var(--font-sans);
  }

  :focus-visible {
    outline: 2px solid var(--color-leaf);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border-width: 0;
}
```

**Note:** Use only complete Tailwind class strings in templates (no dynamic `'text-' + x` concatenation).

- [ ] **Step 3: Visual smoke (optional while serving)**

```bash
pnpm start
```

Open `http://localhost:4200/` — body should be cream with ink text; fonts load with `display=swap`.

- [ ] **Step 4: Commit**

```bash
git add src/styles.css src/index.html
git commit -m "feat: add pantry design tokens and fonts"
```

---

### Task 4: App shell, header, routes

**Files:**
- Generate: `src/app/layout/header/*`
- Modify: `src/app/app.ts`, `src/app/app.html`, `src/app/app.routes.ts`

- [ ] **Step 1: Generate header component**

```bash
pnpm generate component layout/header --style=none
```

Expected: `src/app/layout/header/header.ts`, `header.html`, `header.spec.ts` — class `Header`, selector `app-header`, **no** `.css`.

- [ ] **Step 2: Replace generated header test**

```ts
// src/app/layout/header/header.spec.ts
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Header } from './header';

describe('Header', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders brand and recipes nav link', async () => {
    const fixture = TestBed.createComponent(Header);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('LeafOak');
    const link = el.querySelector('a[href="/recipes"]');
    expect(link).toBeTruthy();
    expect(link?.textContent?.trim()).toContain('Recipes');
  });
});
```

- [ ] **Step 3: Implement header (edit generated TS + HTML)**

```ts
// src/app/layout/header/header.ts
import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './header.html',
})
export class Header {}
```

```html
<!-- src/app/layout/header/header.html -->
<header
  class="sticky top-0 z-40 border-b border-sage/40 bg-cream/95 backdrop-blur-sm"
>
  <div class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
    <a
      routerLink="/recipes"
      class="font-display text-lg font-semibold tracking-tight text-moss no-underline hover:text-moss-deep"
    >
      LeafOak
    </a>
    <nav aria-label="Primary">
      <a
        routerLink="/recipes"
        routerLinkActive="text-moss-deep underline decoration-leaf underline-offset-4"
        class="min-h-11 min-w-11 inline-flex items-center px-2 text-sm font-semibold text-moss hover:text-moss-deep"
      >
        Recipes
      </a>
    </nav>
  </div>
</header>
```

Leave CLI defaults: no `standalone: true`, no `changeDetection` field, no `styleUrl`.

- [ ] **Step 4: Wire shell in App**

```ts
// src/app/app.ts
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from './layout/header/header';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Header],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
```

```html
<!-- src/app/app.html -->
<a
  href="#main-content"
  class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-moss"
>
  Skip to recipes
</a>

<app-header />

<main id="main-content" class="min-h-[calc(100dvh-8rem)]">
  <div class="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    <router-outlet />
  </div>
</main>

<footer class="border-t border-sage/40 bg-cream-deep">
  <p class="mx-auto max-w-6xl px-4 py-4 text-sm text-ink-muted sm:px-6">
    LeafOak · recipes for the home table
  </p>
</footer>
```

- [ ] **Step 5: Define routes skeleton**

List/detail components are generated in Tasks 6–7. You may leave route `loadComponent` paths ready now or add them when those files exist. **Target end state:**

```ts
// src/app/app.routes.ts
import { Routes } from '@angular/router';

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

**Critical:** never statically import list/detail components in this file. Default export on lazy components means no `.then(m => m.X)`.

- [ ] **Step 6: Run header tests**

```bash
pnpm test -- --run src/app/layout/header/header.spec.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/layout src/app/app.ts src/app/app.html src/app/app.routes.ts
git commit -m "feat: add app shell, header, and recipe routes"
```

---

### Task 5: Recipe card (presentational)

**Files:**
- Generate: `src/app/shared/ui/recipe-card/*`

- [ ] **Step 1: Generate component**

```bash
pnpm generate component shared/ui/recipe-card --style=none
```

Expected: `RecipeCard`, selector `app-recipe-card`, named export, no `.css`.

- [ ] **Step 2: Replace generated spec**

```ts
// src/app/shared/ui/recipe-card/recipe-card.spec.ts
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecipeCard } from './recipe-card';
import { Recipe } from '@app/core/models/recipe';

const sample: Recipe = {
  id: 42,
  name: 'Test Stew',
  description: 'A hearty bowl for cold evenings.',
  price: 12.5,
  ingredients: [
    { name: 'Potato', quantity: 3 },
    { name: 'Onion', quantity: 1 },
  ],
};

describe('RecipeCard', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecipeCard],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders meta, title, description and links to detail', async () => {
    const fixture = TestBed.createComponent(RecipeCard);
    fixture.componentRef.setInput('recipe', sample);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Test Stew');
    expect(el.textContent).toContain('A hearty bowl');
    expect(el.textContent).toContain('2 ingredients');
    expect(el.textContent).toMatch(/\$12\.50/);

    const link = el.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/recipes/42');
  });
});
```

- [ ] **Step 3: Implement recipe card (edit generated files)**

```ts
// src/app/shared/ui/recipe-card/recipe-card.ts
import { CurrencyPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Recipe } from '@app/core/models/recipe';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink, CurrencyPipe],
  templateUrl: './recipe-card.html',
})
export class RecipeCard {
  readonly recipe = input.required<Recipe>();
}
```

```html
<!-- src/app/shared/ui/recipe-card/recipe-card.html -->
<article
  class="group h-full rounded-2xl border border-sage/40 bg-surface shadow-[var(--shadow-card)] transition duration-150 motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-[var(--shadow-card-hover)]"
>
  <a
    [routerLink]="['/recipes', recipe().id]"
    class="flex h-full flex-col gap-2 border-l-[3px] border-l-moss p-5 text-inherit no-underline"
  >
    <div
      class="flex items-baseline justify-between gap-3 text-xs font-semibold tracking-wide text-ink-muted"
    >
      <span>{{ recipe().ingredients.length }} ingredients</span>
      <span class="font-sans tabular-nums text-ink">
        {{ recipe().price | currency: 'USD' : 'symbol-narrow' : '1.2-2' }}
      </span>
    </div>

    <h2
      class="font-display text-lg font-semibold leading-snug tracking-tight text-ink line-clamp-2 group-hover:text-moss-deep"
    >
      {{ recipe().name }}
    </h2>

    <p class="text-sm leading-relaxed text-ink-muted line-clamp-3">
      {{ recipe().description }}
    </p>
  </a>
</article>
```

Import elsewhere as:

```ts
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';
```

- [ ] **Step 4: Run test — expect pass**

```bash
pnpm test -- --run src/app/shared/ui/recipe-card/recipe-card.spec.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/app/shared/ui/recipe-card
git commit -m "feat: add pantry-style recipe card"
```

---

### Task 6: Recipe list page

**Files:**
- Generate: `src/app/features/recipes/recipe-list/*`
- Ensure: `app.routes.ts` lazy-loads default export

- [ ] **Step 1: Generate list component**

```bash
pnpm generate component features/recipes/recipe-list --style=none --export-default
```

Expected: `export default class RecipeList`, no `.css`. Spec should import default (CLI does this).

- [ ] **Step 2: Replace generated list tests**

```ts
// src/app/features/recipes/recipe-list/recipe-list.spec.ts
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeList from './recipe-list';

const recipes: Recipe[] = [
  {
    id: 1,
    name: 'Alpha Soup',
    description: 'First',
    price: 5,
    ingredients: [{ name: 'Water', quantity: 1 }],
  },
  {
    id: 2,
    name: 'Beta Bread',
    description: 'Second',
    price: 4,
    ingredients: [{ name: 'Flour', quantity: 2 }],
  },
];

describe('RecipeList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes', component: RecipeList }]),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => recipes,
            getById: async () => undefined,
          },
        },
      ],
    }).compileComponents();
  });

  it('renders recipe cards after load', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Alpha Soup');
    expect(el.textContent).toContain('Beta Bread');
    expect(el.querySelectorAll('app-recipe-card').length).toBe(2);
  });

  it('filters by search query', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();

    component.search.set('bread');
    await harness.fixture.whenStable();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Beta Bread');
    expect(el.textContent).not.toContain('Alpha Soup');
  });
});
```

- [ ] **Step 3: Implement list (edit generated TS + HTML)**

```ts
// src/app/features/recipes/recipe-list/recipe-list.ts
import { Component, computed, inject, resource, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';

@Component({
  selector: 'app-recipe-list',
  imports: [RecipeCard],
  templateUrl: './recipe-list.html',
})
export default class RecipeList {
  private readonly api = inject(RECIPE_API);
  private readonly title = inject(Title);

  readonly search = signal('');

  readonly recipesResource = resource({
    loader: ({ abortSignal }) => this.api.getAll(abortSignal),
  });

  readonly filteredRecipes = computed(() => {
    const list = this.recipesResource.value() ?? [];
    const q = this.search().trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => r.name.toLowerCase().includes(q));
  });

  readonly resultCountLabel = computed(() => {
    const q = this.search().trim();
    const n = this.filteredRecipes().length;
    if (q) return `${n} matching “${q}”`;
    return n === 1 ? '1 recipe' : `${n} recipes`;
  });

  constructor() {
    this.title.setTitle('Recipes · LeafOak');
  }

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);
  }

  clearSearch(): void {
    this.search.set('');
  }
}
```

```html
<!-- src/app/features/recipes/recipe-list/recipe-list.html -->
<section aria-labelledby="recipes-heading">
  <header class="mb-8 max-w-2xl">
    <h1
      id="recipes-heading"
      class="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
    >
      Recipes
    </h1>
    <p class="mt-2 text-base text-ink-muted">
      Dishes for the home table — what they cost and what goes in the pot.
    </p>
  </header>

  <div role="search" class="mb-6 flex flex-col gap-3 sm:max-w-sm">
    <label for="recipe-search" class="text-sm font-semibold text-ink">Search recipes</label>
    <div class="relative">
      <input
        id="recipe-search"
        type="search"
        name="q"
        autocomplete="off"
        class="w-full min-h-11 rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf"
        placeholder="Try pasta, stew, bread…"
        [value]="search()"
        (input)="onSearchInput($event)"
      />
      @if (search().trim()) {
        <button
          type="button"
          class="absolute right-2 top-1/2 min-h-11 min-w-11 -translate-y-1/2 text-sm font-semibold text-moss hover:text-moss-deep"
          (click)="clearSearch()"
        >
          Clear
        </button>
      }
    </div>
  </div>

  <div
    aria-live="polite"
    [attr.aria-busy]="recipesResource.isLoading()"
    class="min-h-40"
  >
    @if (recipesResource.isLoading()) {
      <p class="sr-only">Loading recipes…</p>
      <ul
        class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6"
        aria-hidden="true"
      >
        @for (i of [1, 2, 3, 4, 5, 6]; track i) {
          <li class="h-40 animate-pulse rounded-2xl bg-cream-deep"></li>
        }
      </ul>
    } @else if (recipesResource.error()) {
      <div class="rounded-2xl border border-danger/30 bg-surface p-6" role="alert">
        <p class="font-display text-lg text-ink">Couldn’t load recipes.</p>
        <p class="mt-2 text-sm text-ink-muted">
          Check your connection and try refreshing the page.
        </p>
      </div>
    } @else if ((recipesResource.value() ?? []).length === 0) {
      <div class="rounded-2xl border border-sage/40 bg-surface p-6">
        <p class="font-display text-lg text-ink">No recipes on the shelf yet.</p>
      </div>
    } @else if (filteredRecipes().length === 0) {
      <div class="rounded-2xl border border-sage/40 bg-surface p-6">
        <p class="font-display text-lg text-ink">
          Nothing matches “{{ search().trim() }}.”
        </p>
        <button
          type="button"
          class="mt-4 min-h-11 rounded-lg bg-moss px-4 text-sm font-semibold text-cream hover:bg-moss-deep"
          (click)="clearSearch()"
        >
          Clear search
        </button>
      </div>
    } @else {
      <p class="mb-4 text-sm font-semibold text-ink-muted">{{ resultCountLabel() }}</p>
      <ul class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        @for (recipe of filteredRecipes(); track recipe.id) {
          <li>
            <app-recipe-card [recipe]="recipe" />
          </li>
        }
      </ul>
    }
  </div>
</section>
```

- [ ] **Step 4: Confirm route uses default export**

```ts
loadComponent: () => import('./features/recipes/recipe-list/recipe-list'),
```

- [ ] **Step 5: Run list tests**

```bash
pnpm test -- --run src/app/features/recipes/recipe-list/recipe-list.spec.ts
```

Expected: PASS. If `resource` timing is flaky, prefer `whenStable` / flush microtasks — avoid changing production code for tests unless necessary.

- [ ] **Step 6: Commit**

```bash
git add src/app/features/recipes/recipe-list src/app/app.routes.ts
git commit -m "feat: add recipe list with search and mock loading"
```

---

### Task 7: Recipe detail page

**Files:**
- Generate: `src/app/features/recipes/recipe-detail/*`
- Ensure route: `recipes/:id` → default export

- [ ] **Step 1: Generate detail component**

```bash
pnpm generate component features/recipes/recipe-detail --style=none --export-default
```

- [ ] **Step 2: Replace generated detail tests**

```ts
// src/app/features/recipes/recipe-detail/recipe-detail.spec.ts
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeDetail from './recipe-detail';

const recipe: Recipe = {
  id: 7,
  name: 'Forest Toast',
  description: 'Mushrooms on bread.',
  price: 10,
  ingredients: [
    { name: 'Mushrooms', quantity: 200 },
    { name: 'Bread', quantity: 2 },
  ],
};

describe('RecipeDetail', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'recipes/:id',
            loadComponent: () => import('./recipe-detail'),
          },
        ]),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => [recipe],
            getById: async (id: number) => (id === 7 ? recipe : undefined),
          },
        },
      ],
    }).compileComponents();
  });

  it('renders recipe detail', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/7', RecipeDetail);
    await harness.fixture.whenStable();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Forest Toast');
    expect(el.textContent).toContain('Mushrooms');
    expect(el.textContent).toContain('Bread');
  });

  it('shows not-found for unknown id', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('isn’t in the pantry');
  });
});
```

- [ ] **Step 3: Implement detail (edit generated files)**

```ts
// src/app/features/recipes/recipe-detail/recipe-detail.ts
import { CurrencyPipe } from '@angular/common';
import {
  Component,
  effect,
  inject,
  input,
  numberAttribute,
  resource,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';

@Component({
  selector: 'app-recipe-detail',
  imports: [RouterLink, CurrencyPipe],
  templateUrl: './recipe-detail.html',
})
export default class RecipeDetail {
  private readonly api = inject(RECIPE_API);
  private readonly title = inject(Title);

  /** Bound from `:id` via withComponentInputBinding */
  readonly id = input.required<number, string>({ transform: numberAttribute });

  readonly recipeResource = resource({
    params: () => this.id(),
    loader: ({ params, abortSignal }) => {
      if (!Number.isFinite(params) || params <= 0) {
        return Promise.resolve(undefined);
      }
      return this.api.getById(params, abortSignal);
    },
  });

  constructor() {
    effect(() => {
      const recipe = this.recipeResource.value();
      if (this.recipeResource.isLoading()) {
        this.title.setTitle('Loading · LeafOak');
        return;
      }
      if (recipe) {
        this.title.setTitle(`${recipe.name} · LeafOak`);
      } else {
        this.title.setTitle('Recipe not found · LeafOak');
      }
    });
  }
}
```

```html
<!-- src/app/features/recipes/recipe-detail/recipe-detail.html -->
<div>
  <a
    routerLink="/recipes"
    class="inline-flex min-h-11 items-center text-sm font-semibold text-moss hover:text-moss-deep"
  >
    ← Recipes
  </a>

  <div class="mt-6" [attr.aria-busy]="recipeResource.isLoading()">
    @if (recipeResource.isLoading()) {
      <p class="sr-only">Loading recipe…</p>
      <div class="space-y-4" aria-hidden="true">
        <div class="h-10 w-2/3 animate-pulse rounded bg-cream-deep"></div>
        <div class="h-4 w-1/4 animate-pulse rounded bg-cream-deep"></div>
        <div class="h-24 w-full animate-pulse rounded bg-cream-deep"></div>
      </div>
    } @else if (recipeResource.error()) {
      <div class="rounded-2xl border border-danger/30 bg-surface p-6" role="alert">
        <h1 class="font-display text-2xl font-semibold text-ink">Couldn’t load this recipe.</h1>
        <a
          routerLink="/recipes"
          class="mt-4 inline-flex min-h-11 items-center font-semibold text-moss"
        >
          Browse recipes
        </a>
      </div>
    } @else if (!recipeResource.value()) {
      <div class="rounded-2xl border border-sage/40 bg-surface p-6">
        <h1 class="font-display text-2xl font-semibold text-ink">
          That recipe isn’t in the pantry.
        </h1>
        <a
          routerLink="/recipes"
          class="mt-4 inline-flex min-h-11 items-center font-semibold text-moss"
        >
          Browse recipes
        </a>
      </div>
    } @else {
      @let recipe = recipeResource.value()!;

      <div class="md:grid md:grid-cols-5 md:gap-10">
        <div class="md:col-span-3">
          <h1 class="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {{ recipe.name }}
          </h1>
          <p class="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-ink-muted">
            <span class="text-base font-semibold tabular-nums text-ink">
              {{ recipe.price | currency: 'USD' : 'symbol-narrow' : '1.2-2' }}
            </span>
            <span aria-hidden="true">·</span>
            <span>{{ recipe.ingredients.length }} ingredients</span>
          </p>
          <p class="mt-6 max-w-xl text-base leading-relaxed text-ink">
            {{ recipe.description }}
          </p>
        </div>

        <aside
          class="mt-10 md:col-span-2 md:mt-0 md:sticky md:top-24 md:self-start"
          aria-labelledby="ingredients-heading"
        >
          <div
            class="rounded-2xl border border-sage/40 bg-surface p-5 shadow-[var(--shadow-card)]"
          >
            <h2 id="ingredients-heading" class="font-display text-lg font-semibold text-ink">
              Ingredients
            </h2>
            <ul class="mt-4 max-h-[min(28rem,60vh)] space-y-2 overflow-y-auto">
              @for (ing of recipe.ingredients; track ing.name) {
                <li
                  class="flex items-baseline justify-between gap-4 border-b border-sage/30 py-2 text-sm last:border-0"
                >
                  <span class="text-ink">{{ ing.name }}</span>
                  <span class="shrink-0 tabular-nums text-ink-muted">{{ ing.quantity }}</span>
                </li>
              }
            </ul>
          </div>
        </aside>
      </div>
    }
  </div>
</div>
```

- [ ] **Step 4: Confirm detail route**

```ts
{
  path: 'recipes/:id',
  loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail'),
},
```

- [ ] **Step 5: Run detail tests**

```bash
pnpm test -- --run src/app/features/recipes/recipe-detail/recipe-detail.spec.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/features/recipes/recipe-detail src/app/app.routes.ts
git commit -m "feat: add recipe detail page with ingredients ledger"
```

---

### Task 8: Shell tests, a11y polish, build verification

**Files:**
- Modify: `src/app/app.spec.ts`
- Touch-up any templates from a11y checklist below

- [ ] **Step 1: Rewrite `app.spec.ts` for shell (drop root `app-recipe-card`)**

```ts
// src/app/app.spec.ts
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { RECIPE_API } from './core/api/recipe-api';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => [],
            getById: async () => undefined,
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders shell landmarks', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('a[href="#main-content"]')).toBeTruthy();
    expect(el.querySelector('app-header')).toBeTruthy();
    expect(el.querySelector('main#main-content')).toBeTruthy();
    expect(el.querySelector('router-outlet')).toBeTruthy();
    expect(el.querySelector('footer')).toBeTruthy();
  });
});
```

- [ ] **Step 2: A11y checklist (manual pass while `pnpm start`)**

- [ ] One `h1` per route; card titles are `h2`
- [ ] Landmarks: header, `main#main-content`, footer
- [ ] Skip link works (Tab once → Enter → focus main)
- [ ] Search has visible label (not placeholder-only)
- [ ] Results region `aria-live="polite"` + `aria-busy` while loading
- [ ] Focus rings visible on links, cards, input, buttons (leaf outline)
- [ ] Touch targets ≥ 44px for nav, back, clear
- [ ] Moss/cream and muted/cream pass AA for text sizes used
- [ ] `prefers-reduced-motion`: hover lift disabled (base CSS rule)
- [ ] Optional: after navigations, move focus to the route `h1` (`tabindex="-1"` + `.focus()`)

- [ ] **Step 3: Run full unit suite**

```bash
pnpm test -- --run
```

Expected: all PASS.

- [ ] **Step 4: Production build + budget check**

```bash
pnpm build
```

Expected: success. Note initial vs lazy chunk sizes. Confirm mock data is not on the main chunk (only referenced from `MockRecipeApi`). No empty component CSS files under features/layout/shared.

- [ ] **Step 5: Manual E2E smoke**

```bash
pnpm start
```

1. `/` redirects to `/recipes`
2. Skeletons flash ~300ms, then 8 cards
3. Search filters; clear restores
4. Open a card → detail with sticky ingredients on desktop
5. `/recipes/999` → pantry not-found + browse link
6. Unknown path → recipes

- [ ] **Step 6: Final commit**

```bash
git add src/app/app.spec.ts
git commit -m "test: align app shell specs and verify MVP build"
```

---

## Backend swap (future — not MVP work)

When the API exists:

1. `pnpm generate service core/api/http-recipe-api` then implement `RecipeApi`, `@Service({ autoProvided: false })`.
2. In `app.config.ts`: `provideHttpClient()` + `{ provide: RECIPE_API, useClass: HttpRecipeApi }`.
3. Remove or gate `MockRecipeApi` provider.
4. Feature components and `resource()` loaders stay the same.

No `environment.ts` required until base URL / flags are real.

---

## Self-review (plan author)

| Spec item | Task |
|-----------|------|
| `pnpm generate` for components/services | Tasks 2, 4, 5, 6, 7 |
| Domain models | Task 1 (hand-write) |
| Mock backend simulation | Task 2 |
| Design system / pantry aesthetic | Task 3 + card/list/detail templates |
| Shell + routing | Task 4 |
| Recipe card | Task 5 |
| List + search + states | Task 6 |
| Detail + ingredients + 404 | Task 7 |
| Tests, a11y, build budgets | Task 8 |
| Folder conventions (core/layout/shared/ui/features) | Angular reviewer approved |
| Lazy chunks / no root mock import | Tasks 2, 4, 6, 7 constraints |
| No create/edit, no images, no vite.config | Non-goals |

**Type consistency:** `Recipe`, `Ingredient`, `RecipeApi`, `RECIPE_API`, `MockRecipeApi`, default-export `RecipeList` / `RecipeDetail`, route param `id` via `input` + `numberAttribute`.

**Reviewer merge notes:**
- Angular: layout approved; generate-first; `--style=none`; `--export-default` on lazy pages; `autoProvided: false` post-edit; no `RecipeService` facade.
- Vite: no custom vite config; empty CSS avoided via `--style=none`; keep dynamic `import()` only.
- Frontend design: tokens/a11y stay global; component CSS only as escape hatch (aligned with `--style=none` default).

---

## Execution handoff

Plan complete and saved to `doc/plan.md`.

**Two execution options:**

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks  
2. **Inline Execution** — execute tasks in this session with checkpoints  

Which approach?
