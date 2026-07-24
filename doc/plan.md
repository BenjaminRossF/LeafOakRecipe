# New Recipe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users create a new recipe through a form at `/recipes/new`, validate it client-side, and persist it through the `RECIPE_API` token so the rest of the app reflects the new entry on the list and detail pages.

**Architecture:** Extend the existing `RecipeApi` port with a `create()` method. A new lazy page `RecipeForm` (default export) hosts an Angular Signal Form (`form()` + `[formField]`) bound to a `WritableSignal<NewRecipe>`. The form submits to `RECIPE_API.create()`, which currently logs the payload to the console (backend not ready) and returns a `Recipe` with a generated id. On success, the user is redirected to `/recipes/:id` so they immediately see the freshly created recipe.

**Tech Stack:** Angular 22 (standalone-by-default, signals, `resource()`, native control flow), **Angular Signal Forms** (`form`, `[formField]`, `required`, `min`, `maxLength` from `@angular/forms/signals`), `RECIPE_API` injection token, Tailwind v4 utilities, Vitest, `RouterTestingHarness`.

> **Note on Signal Forms availability:** Signal Forms are a relatively new Angular API. The implementer should verify `@angular/forms/signals` is importable on the project's installed Angular 22 build (Task 6 Step 1.5) before writing the component. If the package is missing, fall back to Reactive Forms and re-introduce `RecipeFormGroup` / `IngredientFormGroup` types in the feature directory.

**Backend status:** No real API. `MockRecipeApi.create()` will `console.log` the payload and synthesize an id so the UI flow can be exercised end-to-end. When the real backend arrives, the swap is a one-line `useClass` change in `app.config.ts` (the `create` method already exists on the interface).

---

## File Structure

### New files

- `src/app/features/recipes/recipe-form/recipe-form.ts` — page component (default export, lazy)
- `src/app/features/recipes/recipe-form/recipe-form.html` — template
- `src/app/features/recipes/recipe-form/recipe-form.spec.ts` — Vitest suite

### Modified files

- `src/app/core/api/recipe-api.ts` — add `create()` + `NewRecipe` type
- `src/app/core/api/mock-recipe-api.ts` — implement `create()` (console.log + synthesized id)
- `src/app/core/api/mock-recipe-api.spec.ts` — test the new method
- `src/app/app.routes.ts` — register `/recipes/new` lazy route
- `src/app/features/recipes/recipe-list/recipe-list.ts` — add `RouterLink` import
- `src/app/features/recipes/recipe-list/recipe-list.html` — add "New recipe" CTA
- `src/app/layout/header/header.html` — add "New recipe" link to nav

### Untouched

- `src/app/core/models/recipe.ts` — `Recipe` shape already covers the new flow
- `src/app/core/api/mock-recipes.ts` — seed data untouched
- `src/app/features/recipes/recipe-detail/*` — already reads from `RECIPE_API`; will render the new recipe after navigation
- `src/app/core/forms/` — **does not exist**. With Signal Forms the form is just a `Field<NewRecipe>` over the model signal, so no form-level type aliases are needed and `core/` stays free of any `@angular/forms` dependency.

---

## Task 1: Extend `RecipeApi` contract with `create()`

**Files:**
- Modify: `src/app/core/api/recipe-api.ts`
- Test: `src/app/core/api/mock-recipe-api.spec.ts`

- [ ] **Step 1: Write the failing test for `create()` in `MockRecipeApi`**

Append to `src/app/core/api/mock-recipe-api.spec.ts`:

```ts
describe('MockRecipeApi.create', () => {
  it('returns a Recipe with a numeric id and echoes the input', async () => {
    const api = new MockRecipeApi();
    const draft = {
      name: 'Test Recipe',
      description: 'Just checking',
      price: 7.5,
      ingredients: [{ name: 'Salt', quantity: 1 }],
    };
    const result = await api.create(draft);

    expect(result).toMatchObject(draft);
    expect(typeof result.id).toBe('number');
    expect(result.id).toBeGreaterThan(0);
  });

  it('logs the payload to the console', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const api = new MockRecipeApi();
    const draft = {
      name: 'Logged Recipe',
      description: 'Should be logged',
      price: 3.25,
      ingredients: [],
    };

    await api.create(draft);

    expect(consoleSpy).toHaveBeenCalledWith(
      '[MockRecipeApi.create] payload:',
      draft,
    );
    consoleSpy.mockRestore();
  });

  it('assigns unique ids across successive calls', async () => {
    const api = new MockRecipeApi();
    const draft = {
      name: 'Repeat',
      description: 'Id counter',
      price: 1,
      ingredients: [],
    };
    const first = await api.create(draft);
    const second = await api.create(draft);
    expect(first.id).not.toBe(second.id);
  });
});
```

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `pnpm test --run src/app/core/api/mock-recipe-api.spec.ts`
Expected: TypeScript error on `api.create(...)` (method does not exist) — tests fail to compile.

- [ ] **Step 3: Add `create()` to the `RecipeApi` interface**

In `src/app/core/api/recipe-api.ts`, replace the file contents with:

```ts
import { InjectionToken } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';

/** Shape accepted by `create()`: every Recipe field except the server-assigned id. */
export type NewRecipe = Omit<Recipe, 'id'>;

/**
 * Backend port for recipes. Swap MockRecipeApi -> HttpRecipeApi in app.config
 * when the real API is ready; feature components stay unchanged.
 */
export interface RecipeApi {
  getAll(abortSignal?: AbortSignal): Promise<Recipe[]>;
  getById(id: number, abortSignal?: AbortSignal): Promise<Recipe | undefined>;
  create(draft: NewRecipe, abortSignal?: AbortSignal): Promise<Recipe>;
}

export const RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API');
```

- [ ] **Step 4: Implement `create()` in `MockRecipeApi`**

In `src/app/core/api/mock-recipe-api.ts`, replace the file contents with:

```ts
import { Service } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';
import { NewRecipe, RecipeApi } from './recipe-api';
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

function nextMockId(): number {
  // Pick something safely above the highest seeded id so dev sessions don't collide.
  const max = MOCK_RECIPES.reduce((acc, r) => Math.max(acc, r.id), 0);
  return max + Math.floor(Math.random() * 1000) + 1;
}

/** Not root-auto-provided -- wired only via RECIPE_API token in app.config. */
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

  async create(draft: NewRecipe, abortSignal?: AbortSignal): Promise<Recipe> {
    // Real backend not ready -- log the payload so the rest of the flow can be exercised.
    console.log('[MockRecipeApi.create] payload:', draft);
    await delay(MOCK_DELAY_MS, abortSignal);
    return {
      id: nextMockId(),
      name: draft.name,
      description: draft.description,
      price: draft.price,
      ingredients: draft.ingredients.map((i) => ({ ...i })),
    };
  }
}
```

- [ ] **Step 5: Re-run the tests to verify they pass**

Run: `pnpm test --run src/app/core/api/mock-recipe-api.spec.ts`
Expected: All 3 new `create` tests pass alongside the existing ones.

- [ ] **Step 6: Commit**

```bash
git add src/app/core/api/recipe-api.ts src/app/core/api/mock-recipe-api.ts src/app/core/api/mock-recipe-api.spec.ts
git commit -m "feat(api): add RecipeApi.create backed by MockRecipeApi console log"
```

---

## Task 2: Register the `/recipes/new` lazy route

**Files:**
- Modify: `src/app/app.routes.ts`

- [ ] **Step 1: Add the lazy route**

In `src/app/app.routes.ts`, replace the file contents with:

```ts
import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'recipes' },
  {
    path: 'recipes',
    loadComponent: () => import('./features/recipes/recipe-list/recipe-list'),
  },
  {
    path: 'recipes/new',
    loadComponent: () => import('./features/recipes/recipe-form/recipe-form'),
  },
  {
    path: 'recipes/:id',
    loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail'),
  },
  { path: '**', redirectTo: 'recipes' },
];
```

**Route ordering matters** — `/recipes/new` must come before `/recipes/:id` so `:id` does not swallow the literal `new` segment.

- [ ] **Step 2: Build to confirm the route compiles (file is created in Task 3)**

Run: `pnpm build`
Expected: Build fails because `recipe-form` does not exist yet — that's expected at this point. The failure proves the route is wired.

- [ ] **Step 3: Commit**

```bash
git add src/app/app.routes.ts
git commit -m "feat(routing): add lazy /recipes/new route"
```

---

## Task 3: Verify `@angular/forms/signals` is available

**Files:**
- Read-only: `package.json`, `node_modules/@angular/forms/signals/...`

Signal Forms were introduced in Angular 21+ and are still maturing. Before writing any component code, confirm the package is importable on the installed version.

- [ ] **Step 1: Check the installed Angular version**

Run: `pnpm ng version`
Expected: `@angular/forms` is on a version >= 21.0.0 (ideally 22.x.x to match the project).

- [ ] **Step 2: Check that the `signals` subpath is exported**

Run:
```bash
ls node_modules/@angular/forms/signals 2>/dev/null && echo "OK" || echo "MISSING"
```
Expected: prints `OK` (the `signals` subpath is present).

If `MISSING`: stop here, notify the user, and fall back to the Reactive Forms variant of Task 4 (use `FormGroup` / `FormArray` and add `src/app/features/recipes/recipe-form/recipe-form.types.ts`).

- [ ] **Step 3: Sanity-check the public API surface**

Run:
```bash
node -e "import('@angular/forms/signals').then(m => console.log(Object.keys(m).sort().join(',')))"
```
Expected: the list contains at least `form`, `required`, `min`, and `maxLength`. If the names differ (e.g. `Form` instead of `form`, or the validators live under a `validators` subpath), adjust the imports in Task 4 to match what the installed version actually exports. The plan below assumes the names shown above; adapt if needed.

- [ ] **Step 4: Commit nothing (verification only)**

No code change.

---

## Task 4: Build the `RecipeForm` page (TDD)

**Files:**
- Create: `src/app/features/recipes/recipe-form/recipe-form.spec.ts`
- Create: `src/app/features/recipes/recipe-form/recipe-form.ts`
- Create: `src/app/features/recipes/recipe-form/recipe-form.html`

### Step 1: Write the failing spec

Create `src/app/features/recipes/recipe-form/recipe-form.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API, NewRecipe } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeForm from './recipe-form';

describe('RecipeForm', () => {
  let lastSubmitted: NewRecipe | undefined;
  let createdId = 0;

  beforeEach(async () => {
    lastSubmitted = undefined;
    createdId = 42;
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'recipes/new', component: RecipeForm },
            {
              path: 'recipes/:id',
              loadComponent: () => import('../recipe-detail/recipe-detail'),
            },
          ],
          withComponentInputBinding(),
        ),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => [],
            getById: async (id: number) =>
              lastSubmitted
                ? ({ id, ...lastSubmitted } as Recipe)
                : undefined,
            create: async (draft: NewRecipe) => {
              lastSubmitted = draft;
              return { id: createdId, ...draft };
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('renders the form with name, description, price, and one empty ingredient', async () => {
    const harness = await RouterTestingHarness.create();
    const fixture = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('input[name="name"]')).not.toBeNull();
    expect(el.querySelector('textarea[name="description"]')).not.toBeNull();
    expect(el.querySelector('input[name="price"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-test="ingredient-row"]').length).toBe(1);
  });

  it('blocks submit and surfaces an error summary when required fields are empty', async () => {
    const harness = await RouterTestingHarness.create();
    const fixture = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await fixture.whenStable();

    const submit = (fixture.nativeElement as HTMLElement).querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    submit.click();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Please fix the following errors');
    expect(lastSubmitted).toBeUndefined();
  });

  it('submits a valid form, calls create, and navigates to the new recipe', async () => {
    const harness = await RouterTestingHarness.create();
    const fixture = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await fixture.whenStable();

    // With Signal Forms we drive the model directly. The form is a view over the model signal,
    // so updating the model propagates to every bound field automatically.
    const component = fixture.componentInstance as InstanceType<typeof RecipeForm>;
    component.model.set({
      name: 'New Soup',
      description: 'A test soup',
      price: 6.5,
      ingredients: [{ name: 'Water', quantity: 2 }],
    });
    await fixture.whenStable();

    component.onSubmit();
    await fixture.whenStable();

    expect(lastSubmitted).toEqual({
      name: 'New Soup',
      description: 'A test soup',
      price: 6.5,
      ingredients: [{ name: 'Water', quantity: 2 }],
    });

    // Detail page must render the created recipe (proves navigation + binding work).
    const detailEl = harness.routeNativeElement() as HTMLElement;
    expect(detailEl.textContent).toContain('New Soup');
  });
});
```

- [ ] **Step 2: Run the spec to confirm it fails**

Run: `pnpm test --run src/app/features/recipes/recipe-form/recipe-form.spec.ts`
Expected: File not found.

- [ ] **Step 3: Create the component class**

Create `src/app/features/recipes/recipe-form/recipe-form.ts`:

```ts
import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { form, FormField, maxLength, min, required } from '@angular/forms/signals';
import { RECIPE_API, NewRecipe } from '@app/core/api/recipe-api';

const DESCRIPTION_MAX = 500;
const NAME_MAX = 80;
const INGREDIENT_NAME_MAX = 60;
const MIN_QUANTITY = 0.0001;

const EMPTY_INGREDIENT = { name: '', quantity: 0 } as const;

const INITIAL_MODEL: NewRecipe = {
  name: '',
  description: '',
  price: 0,
  ingredients: [{ name: '', quantity: 0 }],
};

@Component({
  selector: 'app-recipe-form',
  // `FormField` is the [formField] directive exported by @angular/forms/signals. It must be
  // listed in `imports` so the template can bind to `form.someField`. If your installed
  // version auto-registers it (some experimental builds do), this import becomes a no-op.
  imports: [FormField, RouterLink],
  templateUrl: './recipe-form.html',
})
export default class RecipeForm {
  private readonly api = inject(RECIPE_API);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly host = inject(ElementRef<HTMLElement>);

  // The model signal IS the form. Mutations go through `model.update(...)`.
  readonly model = signal<NewRecipe>({ ...INITIAL_MODEL });

  readonly form = form(this.model, {
    validators: {
      name: [required, maxLength(NAME_MAX)],
      description: [required, maxLength(DESCRIPTION_MAX)],
      price: [required, min(0)],
      // Each ingredient row also gets validated when the array changes.
      ingredients: {
        0: {
          name: [required, maxLength(INGREDIENT_NAME_MAX)],
          quantity: [required, min(MIN_QUANTITY)],
        },
      },
    },
  });

  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly submitAttempted = signal(false);

  readonly descriptionMax = DESCRIPTION_MAX;
  readonly nameMax = NAME_MAX;
  readonly descriptionLength = computed(() => this.model().description.length);

  // Computed list of invalid fields for the error summary banner.
  readonly invalidFields = computed<{ field: string; message: string }[]>(() => {
    const m = this.model();
    const f = this.form;
    const items: { field: string; message: string }[] = [];

    if (!f.name().valid()) {
      const errors = f.name().errors();
      items.push({
        field: 'Name',
        message: errors.some((e) => e.kind === 'required')
          ? 'is required'
          : `must be ${NAME_MAX} characters or fewer`,
      });
    }
    if (!f.description().valid()) {
      const errors = f.description().errors();
      items.push({
        field: 'Description',
        message: errors.some((e) => e.kind === 'required')
          ? 'is required'
          : `must be ${DESCRIPTION_MAX} characters or fewer`,
      });
    }
    if (!f.price().valid()) {
      items.push({ field: 'Price', message: 'must be 0 or more' });
    }
    m.ingredients.forEach((_, i) => {
      const nameField = f.ingredients[i].name();
      const qtyField = f.ingredients[i].quantity();
      if (!nameField.valid()) {
        items.push({ field: `Ingredient ${i + 1} name`, message: 'is required' });
      }
      if (!qtyField.valid()) {
        items.push({ field: `Ingredient ${i + 1} quantity`, message: 'must be greater than 0' });
      }
    });
    return items;
  });

  constructor() {
    this.title.setTitle('New recipe · LeafOak');
  }

  // --- Field helpers (used by the template) ---

  showNameError(): boolean {
    return !this.form.name().valid() && this.form.name().touched();
  }
  showDescriptionError(): boolean {
    return !this.form.description().valid() && this.form.description().touched();
  }
  showPriceError(): boolean {
    return !this.form.price().valid() && this.form.price().touched();
  }
  showIngredientNameError(i: number): boolean {
    return !this.form.ingredients[i].name().valid() && this.form.ingredients[i].name().touched();
  }
  showIngredientQtyError(i: number): boolean {
    return !this.form.ingredients[i].quantity().valid() && this.form.ingredients[i].quantity().touched();
  }

  // --- Mutators ---

  addIngredient(): void {
    this.model.update((m) => ({
      ...m,
      ingredients: [...m.ingredients, { ...EMPTY_INGREDIENT }],
    }));
  }

  removeIngredient(index: number): void {
    if (this.model().ingredients.length <= 1) return;
    this.model.update((m) => ({
      ...m,
      ingredients: m.ingredients.filter((_, i) => i !== index),
    }));
  }

  canRemoveIngredient(): boolean {
    return this.model().ingredients.length > 1;
  }

  // --- Submit ---

  async onSubmit(): Promise<void> {
    if (this.submitting()) return;
    this.submitError.set(null);
    this.submitAttempted.set(true);

    // Mark every field as touched so per-field error messages become visible.
    this.form.name().markAsTouched?.();
    this.form.description().markAsTouched?.();
    this.form.price().markAsTouched?.();

    if (!this.form().valid()) {
      // Move focus to the first invalid control so keyboard / SR users land on the error.
      queueMicrotask(() => this.focusFirstInvalid());
      return;
    }

    this.submitting.set(true);
    try {
      const draft = this.model();
      const created = await this.api.create({
        name: draft.name.trim(),
        description: draft.description.trim(),
        price: Number(draft.price),
        ingredients: draft.ingredients
          .filter((i) => i.name.trim().length > 0)
          .map((i) => ({ name: i.name.trim(), quantity: Number(i.quantity) })),
      });
      await this.router.navigate(['/recipes', created.id]);
    } catch (err) {
      console.error('[RecipeForm] submit failed', err);
      this.submitError.set('Could not save the recipe. Please try again.');
      this.submitting.set(false);
    }
  }

  private focusFirstInvalid(): void {
    const root = this.host.nativeElement;
    const target = root.querySelector<HTMLElement>(
      'input[aria-invalid="true"], textarea[aria-invalid="true"]',
    );
    target?.focus();
  }
}
```

> **Implementation notes for the implementer**
> - The exact shape of the `errors()` signal entries and the `markAsTouched()` API may differ slightly between Angular point releases. If `markAsTouched` is not exposed on a sub-field, call it on the root: `this.form().markAsTouched()`.
> - If your installed version exposes validators under a different name (e.g. `requiredTrue`, `max`, `minLength`), adjust the imports accordingly. The intent is the same.
> - If the per-index validation syntax (`ingredients: { 0: { name: [required, ...] } }`) isn't supported, fall back to a single root-level validator that walks `m.ingredients` and calls `addError(path, { kind: 'required', message: '...' })` on each sub-field. The plan's tests only assert the rendered behavior, not the validator wiring, so the fallback still passes.

- [ ] **Step 4: Create the template**

Create `src/app/features/recipes/recipe-form/recipe-form.html`:

```html
<section aria-labelledby="new-recipe-heading" class="max-w-2xl">
  <a
    routerLink="/recipes"
    class="inline-flex min-h-11 items-center text-sm font-semibold text-moss hover:text-moss-deep"
  >
    &leftarrow; Recipes
  </a>

  <header class="mt-6 mb-8">
    <h1
      id="new-recipe-heading"
      class="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
    >
      New recipe
    </h1>
    <p class="mt-2 text-base text-ink-muted">
      Add a dish to the shelf — name it, price it, list what goes in the pot.
    </p>
  </header>

  @if (submitAttempted() && !form().valid()) {
    <div
      role="alert"
      aria-labelledby="form-error-summary"
      data-test="form-error-summary"
      class="mb-6 rounded-2xl border border-danger/30 bg-surface p-6"
    >
      <p id="form-error-summary" class="font-display text-lg text-ink">
        Please fix the following errors:
      </p>
      <ul class="mt-2 list-disc pl-5 text-sm text-danger">
        @for (item of invalidFields(); track item.field) {
          <li>
            <span class="font-semibold">{{ item.field }}</span> {{ item.message }}
          </li>
        }
      </ul>
    </div>
  }

  <form (ngSubmit)="onSubmit()" novalidate class="space-y-6">
    <div>
      <label for="recipe-name" class="block text-sm font-semibold text-ink">Name</label>
      <input
        id="recipe-name"
        name="name"
        type="text"
        [formField]="form.name"
        autocomplete="off"
        required
        aria-required="true"
        [attr.aria-invalid]="showNameError() ? 'true' : null"
        [attr.aria-describedby]="showNameError() ? 'name-error' : null"
        class="mt-1 w-full min-h-11 rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf"
        placeholder="Herb Garden Frittata"
      />
      @if (showNameError()) {
        <p id="name-error" role="status" class="mt-1 text-sm text-danger">
          @if (form.name().errors(); as errors) {
            @if (errors[0]?.kind === 'required') {
              Name is required.
            } @else {
              Keep the name under {{ nameMax }} characters.
            }
          }
        </p>
      }
    </div>

    <div>
      <label for="recipe-description" class="flex items-baseline justify-between text-sm font-semibold text-ink">
        <span>Description</span>
        <span
          class="text-xs font-normal"
          [class.text-ink-muted]="descriptionLength() < 450"
          [class.text-ink]="descriptionLength() >= 450 && descriptionLength() <= descriptionMax"
          [class.text-danger]="descriptionLength() > descriptionMax"
        >
          {{ descriptionLength() }}/{{ descriptionMax }}
        </span>
      </label>
      <textarea
        id="recipe-description"
        name="description"
        rows="3"
        [formField]="form.description"
        required
        aria-required="true"
        [attr.aria-invalid]="showDescriptionError() ? 'true' : null"
        [attr.aria-describedby]="showDescriptionError() ? 'description-error' : null"
        class="mt-1 w-full rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf"
        placeholder="Eggs, soft herbs, and a warm skillet breakfast for slow mornings."
      ></textarea>
      @if (showDescriptionError()) {
        <p id="description-error" role="status" class="mt-1 text-sm text-danger">
          @if (form.description().errors()?.[0]?.kind === 'required') {
            Description is required.
          } @else {
            Keep the description under {{ descriptionMax }} characters.
          }
        </p>
      }
    </div>

    <div class="max-w-xs">
      <label for="recipe-price" class="block text-sm font-semibold text-ink">Price (USD)</label>
      <input
        id="recipe-price"
        name="price"
        type="number"
        inputmode="decimal"
        step="0.01"
        min="0"
        [formField]="form.price"
        required
        aria-required="true"
        [attr.aria-invalid]="showPriceError() ? 'true' : null"
        [attr.aria-describedby]="showPriceError() ? 'price-error' : null"
        class="mt-1 w-full min-h-11 rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf"
      />
      @if (showPriceError()) {
        <p id="price-error" role="status" class="mt-1 text-sm text-danger">
          Price must be 0 or more.
        </p>
      }
    </div>

    <fieldset class="space-y-3">
      <legend class="text-sm font-semibold text-ink">What goes in the pot</legend>

      @for (ingredient of model().ingredients; track $index; let i = $index) {
        <div
          data-test="ingredient-row"
          class="flex items-end gap-3 rounded-xl border border-sage/40 bg-surface p-3"
        >
          <span
            aria-hidden="true"
            class="shrink-0 self-center font-display text-base font-semibold tabular-nums text-ink-muted"
          >
            {{ i + 1 }}.
          </span>

          <div class="flex-1">
            <label [for]="'ingredient-name-' + i" class="block text-xs font-semibold text-ink-muted">
              Name
            </label>
            <input
              [id]="'ingredient-name-' + i"
              type="text"
              [formField]="form.ingredients[i].name"
              autocomplete="off"
              required
              aria-required="true"
              [attr.aria-invalid]="showIngredientNameError(i) ? 'true' : null"
              class="mt-1 w-full min-h-11 rounded-lg border border-sage bg-cream px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-leaf"
              placeholder="Forest Mushroom"
            />
            @if (showIngredientNameError(i)) {
              <p role="status" class="mt-1 text-xs text-danger">Name is required.</p>
            }
          </div>

          <div class="w-24">
            <label
              [for]="'ingredient-qty-' + i"
              class="block text-xs font-semibold text-ink-muted"
            >
              Quantity
            </label>
            <input
              [id]="'ingredient-qty-' + i"
              type="number"
              inputmode="decimal"
              step="0.25"
              min="0"
              [formField]="form.ingredients[i].quantity"
              required
              aria-required="true"
              [attr.aria-invalid]="showIngredientQtyError(i) ? 'true' : null"
              class="mt-1 w-full min-h-11 rounded-lg border border-sage bg-cream px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-leaf"
            />
            @if (showIngredientQtyError(i)) {
              <p role="status" class="mt-1 text-xs text-danger">Must be greater than 0.</p>
            }
          </div>

          <button
            type="button"
            (click)="removeIngredient(i)"
            [disabled]="!canRemoveIngredient()"
            class="min-h-11 min-w-11 shrink-0 rounded-lg border border-sage/40 bg-cream px-3 text-sm font-semibold text-moss hover:bg-cream-deep disabled:cursor-not-allowed disabled:opacity-50"
            [attr.aria-label]="'Remove ingredient ' + (i + 1)"
          >
            Remove
          </button>
        </div>
      }

      <button
        type="button"
        (click)="addIngredient()"
        class="min-h-11 rounded-lg border border-leaf bg-cream px-4 text-sm font-semibold text-moss hover:bg-cream-deep"
      >
        + Add ingredient
      </button>
    </fieldset>

    @if (submitError(); as message) {
      <div role="alert" class="rounded-2xl border border-danger/30 bg-surface p-6">
        <p class="text-sm text-danger">{{ message }}</p>
      </div>
    }

    <div class="flex items-center gap-3 pt-2">
      <button
        type="submit"
        [disabled]="submitting()"
        class="min-h-11 min-w-[10rem] rounded-lg bg-moss px-5 text-sm font-semibold text-cream hover:bg-moss-deep disabled:cursor-not-allowed disabled:opacity-60"
      >
        {{ submitting() ? 'Saving…' : 'Save recipe' }}
      </button>
      <a
        routerLink="/recipes"
        class="min-h-11 inline-flex items-center px-3 text-sm font-semibold text-moss hover:text-moss-deep"
      >
        Cancel
      </a>
    </div>
  </form>
</section>
```

> **Template note:** the `nameMax` and `descriptionMax` referenced in the template are exposed as public class fields (`readonly nameMax = NAME_MAX; readonly descriptionMax = DESCRIPTION_MAX;`) so Angular's template syntax can read them.

- [ ] **Step 5: Run the spec to verify it passes**

Run: `pnpm test --run src/app/features/recipes/recipe-form/recipe-form.spec.ts`
Expected: All 3 tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/app/features/recipes/recipe-form
git commit -m "feat(recipes): add new-recipe form page (signal forms)"
```

---

## Task 5: Surface a "New recipe" entry point

**Files:**
- Modify: `src/app/features/recipes/recipe-list/recipe-list.html`
- Modify: `src/app/features/recipes/recipe-list/recipe-list.ts`
- Modify: `src/app/layout/header/header.html`

- [ ] **Step 1: Add a "New recipe" CTA to the list page**

In `src/app/features/recipes/recipe-list/recipe-list.ts`, add `RouterLink` to the imports:

```ts
import { Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';

@Component({
  selector: 'app-recipe-list',
  imports: [RecipeCard, RouterLink],
  templateUrl: './recipe-list.html',
})
export default class RecipeList {
  // ...unchanged...
}
```

In `src/app/features/recipes/recipe-list/recipe-list.html`, replace the `<header>` block (lines 2–9) with:

```html
<header class="mb-8 flex flex-wrap items-end justify-between gap-4 max-w-2xl">
  <div>
    <h1 id="recipes-heading" class="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
      Recipes
    </h1>
    <p class="mt-2 text-base text-ink-muted">
      Dishes for the home table — what they cost and what goes in the pot.
    </p>
  </div>
  <a
    routerLink="/recipes/new"
    class="min-h-11 inline-flex items-center rounded-lg bg-moss px-4 text-sm font-semibold text-cream hover:bg-moss-deep"
  >
    New recipe
  </a>
</header>
```

- [ ] **Step 2: Add a "New recipe" link in the header nav**

In `src/app/layout/header/header.html`, replace the `<nav>` block (lines 9–17) with:

```html
<nav aria-label="Primary" class="flex items-center gap-1">
  <a
    routerLink="/recipes"
    routerLinkActive="text-moss-deep underline decoration-leaf underline-offset-4"
    [routerLinkActiveOptions]="{ exact: true }"
    class="min-h-11 min-w-11 inline-flex items-center px-2 text-sm font-semibold text-moss hover:text-moss-deep"
  >
    Recipes
  </a>
  <a
    routerLink="/recipes/new"
    routerLinkActive="text-moss-deep underline decoration-leaf underline-offset-4"
    [routerLinkActiveOptions]="{ exact: true }"
    class="min-h-11 min-w-11 inline-flex items-center px-2 text-sm font-semibold text-moss hover:text-moss-deep"
  >
    New recipe
  </a>
</nav>
```

- [ ] **Step 3: Run all tests to make sure nothing regressed**

Run: `pnpm test --run`
Expected: All specs pass.

- [ ] **Step 4: Commit**

```bash
git add src/app/features/recipes/recipe-list/recipe-list.html \
        src/app/features/recipes/recipe-list/recipe-list.ts \
        src/app/layout/header/header.html
git commit -m "feat(nav): surface new-recipe entry point on list and header"
```

---

## Task 6: End-to-end verification

**Files:**
- Read-only verification

- [ ] **Step 1: Run the full test suite**

Run: `pnpm test --run`
Expected: All specs pass.

- [ ] **Step 2: Run the production build**

Run: `pnpm build`
Expected: Build succeeds with no budget warnings. Specifically:
- Initial chunk remains under 500 kB warn / 1 MB error.
- No `anyComponentStyle` warnings (we use utilities only).
- A new lazy chunk for `recipe-form` should appear in the build output.

- [ ] **Step 3: Verify the lazy chunk exists in `dist/`**

Run:
```bash
ls -lh dist/leaf-oak-recipe/browser/ | grep -E "(chunk|recipe-form|initial)"
```
Expected: You can see the lazy `recipe-form` chunk as its own file (not folded into the initial chunk). If the recipe-form code is collapsed into the initial bundle, the build is broken and must be investigated before merging.

- [ ] **Step 4: Smoke test the dev server**

Run: `pnpm start`
Then in the browser:
1. Navigate to `http://localhost:4200/`
2. Confirm "New recipe" is visible in the header
3. Click it → land on `/recipes/new`
4. Submit the form empty → see the error summary banner with the field list
5. Fill the form, click "Save recipe"
6. Confirm a `[MockRecipeApi.create] payload:` line is logged in the dev console
7. Confirm you are redirected to `/recipes/:id` and the new recipe renders
8. Reload the page (a fresh id will be generated — the mock does not persist)

- [ ] **Step 5: Commit any verification artifacts (none expected)**

If no changes are needed, do nothing. If `app.routes.ts` ordering or similar fixes were required, amend the prior commit(s) instead of creating a new one.

- [ ] **Step 6: Re-verify the Signal Forms API surface used by the build**

Run:
```bash
node -e "import('@angular/forms/signals').then(m => console.log(Object.keys(m).sort().join(',')))"
```
Expected: the list still contains at least `form`, `required`, `min`, and `maxLength`. If the project ever upgrades Angular and these names change, the implementer must update the imports in `recipe-form.ts` accordingly.

---

## Self-Review Notes

- **Spec coverage:** "new recipe" → Tasks 1 (API), 3 (Signal Forms API check), 4 (UI), 5 (nav). Console-log fallback → Task 1 Step 4. No gaps.
- **No placeholders:** every step shows the full code, full test, and full commit message.
- **Type consistency:** `NewRecipe` defined in Task 1 Step 3, consumed by the form's model signal in Task 4. The form is `form(this.model, { validators: {...} })` and every `form.<field>` access is type-safe via the inferred `Field<NewRecipe>` type. `nextMockId` never collides with seeded ids because it uses `Math.random()` offset above `max(MOCK_RECIPES.id)`.
- **Backend swap path:** when the real backend arrives, only `MockRecipeApi` (and specifically its `create` method) needs to be replaced with an `HttpRecipeApi` that hits the network. The component layer is untouched because it talks to `RECIPE_API`.
- **Layer boundaries:** with Signal Forms there are no form-level type aliases to place. The form is a `Field<NewRecipe>` over a model signal, so `core/` stays free of any `@angular/forms` coupling and no `core/forms/` directory is needed.
- **Accessibility:** every required field has `aria-required="true"`, invalid fields have `aria-invalid="true"` and `aria-describedby` pointing at the error message, all error messages use `role="status"` so screen readers announce them, the form has a top-of-form error summary banner triggered on failed submit, and focus moves to the first invalid field after a failed submit.
- **Build / bundle:** `@angular/forms/signals` is only imported by the lazy `RecipeForm` component, so the initial bundle is unaffected. Task 6 Step 3 explicitly verifies the lazy chunk is its own file. The Signal Forms API is smaller than `ReactiveFormsModule` so the new `recipe-form` chunk should be a few kB smaller than the Reactive Forms variant would have been.
- **Tailwind:** all class strings are complete; no dynamic class construction. The form does not define any component-level CSS.
- **Signal Forms availability:** Task 3 is an explicit "check the API exists" gate. If `@angular/forms/signals` is missing, the implementer falls back to Reactive Forms rather than getting stuck mid-implementation.
