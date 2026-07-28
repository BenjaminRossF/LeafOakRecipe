# LeafOakRecipe — Developer & Agent Guide

Angular 22 standalone SPA with Tailwind CSS v4, Vitest, and a mock-swappable data layer.

**Hard constraint:** You are **forbidden** from making commits. Do not create commits, amend commits, use `git commit`, or any equivalent. Make file changes only — the user will handle version control.

## Commands

| Command | Action |
|---------|--------|
| `pnpm start` / `ng serve` | Dev server at `http://localhost:4200/` |
| `pnpm build` / `ng build` | Production build to `dist/` |
| `pnpm test` / `ng test` | Vitest via `@angular/build:unit-test` |
| `pnpm generate` / `ng generate` | Angular CLI schematics (see below) |
| `pnpm prettier` | Format with Prettier |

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

### Prettier & EditorConfig

- `printWidth: 100`, `singleQuote: true`, Angular HTML parser
- 2-space indent, UTF-8, LF line endings

## Architecture

### Folder layout (Angular-approved)

```
src/app/
├── core/                     Domain models + API ports (no UI)
│   ├── models/               Recipe, Ingredient
│   └── api/                  RecipeApi interface, RECIPE_API token, MockRecipeApi, seed data
├── layout/                   Eager shell chrome
│   └── header/
├── shared/ui/                Presentational multi-feature components
│   └── recipe-card/
├── features/                 Lazy route pages
│   └── recipes/
│       ├── recipe-list/      Browse + search (default export)
│       └── recipe-detail/    Detail + ingredients (default export)
├── app.ts                    Root: skip link, header, router-outlet, footer
├── app.config.ts             Router + RECIPE_API provider
└── app.routes.ts             Redirects + lazy loadComponent only
```

**Ownership rules:**
- Features never import `mock-recipes.ts` or `MockRecipeApi` — only `RECIPE_API`
- No feature-level barrel `index.ts` re-exporting pages + mocks
- `app.config.ts` references `MockRecipeApi` **class** only via `useClass`; seed data stays in the mock service

### Backend swap (when API exists)

1. `pnpm generate service core/api/http-recipe-api`
2. Implement `RecipeApi`, `@Service({ autoProvided: false })`
3. In `app.config.ts`: `provideHttpClient()` + `{ provide: RECIPE_API, useClass: HttpRecipeApi }`
4. Remove `MockRecipeApi` provider
5. Component layer unchanged

### Reactive state

- `resource()` for async data from `RecipeApi` (list + detail)
- `computed()` for client-side search filtering
- `input.required()` with `numberAttribute` for route param binding
- `@for (...; track item.id)` everywhere
- **Forbid** data-fetching `effect()` — only side effects (doc title updates)

### Build budgets (production)

| Budget | Threshold | Current |
|--------|-----------|---------|
| Initial chunk | 500kB warn / 1MB error | ~265 kB |
| Component style | 4kB warn / 8kB error | N/A (`--style=none`) |

## Skills & subagents

Skills in `.agents/skills/`:
- `angular-developer` — code generation & architecture guidance
- `frontend-design` — visual design direction
- `playwright-cli` — e2e browser testing

Reviewer subagents available:
- `angular-reviewer-subagent` — audits Angular architecture
- `frontend-design-subagent` — UX/UI review
- `vite-reviewer-subagent` — build/bundle analysis
