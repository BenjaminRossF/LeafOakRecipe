import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { vi } from 'vitest';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { Recipe } from '@app/core/models/recipe';
import RecipeDetail from './recipe-detail';

const OWNER_ID = 'u1';
const OTHER_ID = 'u2';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function baseRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: '7',
    userId: OWNER_ID,
    title: 'Forest Toast',
    portion_number: 2,
    ingredients: [
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
    ],
    steps: ['Toast the bread.', 'Add mushrooms.'],
    ...overrides,
  };
}

function fakeApi(initial: Recipe) {
  let recipe = initial;
  return {
    getRecipeById: vi.fn(async (id: string) => (id === recipe.id ? recipe : undefined)),
    updateRecipe: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      recipe = { ...recipe, ...patch };
      return recipe;
    }),
  };
}

describe('RecipeDetail', () => {
  let api: ReturnType<typeof fakeApi>;
  let userId: ReturnType<typeof signal<string | null>>;

  beforeEach(async () => {
    api = fakeApi(baseRecipe());
    userId = signal(OWNER_ID);
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'recipes/:id', component: RecipeDetail }],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        { provide: RECIPE_API, useValue: api },
        { provide: USER_API, useValue: { getUserById: async () => undefined } },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: signal(true),
            isLoading: signal(false),
            userId,
            login: vi.fn(() => Promise.resolve()),
            logout: () => Promise.resolve(),
            getCachedToken: () => null,
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.title = '';
  });

  async function render(route = '/recipes/7'): Promise<RouterTestingHarness> {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(route, RecipeDetail);
    await harness.fixture.whenStable();
    return harness;
  }

  it('renders title, ingredients, and steps', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Forest Toast');
    expect(el.textContent).toContain('Mushrooms');
    expect(el.textContent).toContain('Toast the bread.');
  });

  it('shows not-found for unknown id', async () => {
    const { fixture } = await render('/recipes/999');
    expect(fixture.nativeElement.textContent).toContain("isn't in the pantry");
  });

  it('shows owner-only edit affordances for every part', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-title"]')).not.toBeNull();
    expect(el.querySelector('[data-test="edit-portion"]')).not.toBeNull();
    expect(el.querySelector('[data-test="edit-ingredients"]')).not.toBeNull();
    expect(el.querySelector('[data-test="edit-steps"]')).not.toBeNull();
  });

  it('hides edit affordances for non-owners and never PATCHes', async () => {
    userId.set(OTHER_ID);
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-title"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-portion"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-ingredients"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-steps"]')).toBeNull();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('opens the title editor inline and saves one field after the debounce', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    expect(titleInput).not.toBeNull();
    titleInput.value = 'Sourdough Forest Toast';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'Sourdough Forest Toast' });
    expect(fixture.nativeElement.textContent).toContain('Sourdough Forest Toast');
  });

  it('debounces: intermediate keystrokes collapse into a single PATCH', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'A';
    titleInput.dispatchEvent(new Event('input'));
    await wait(400);
    titleInput.value = 'AB';
    titleInput.dispatchEvent(new Event('input'));
    await wait(400);
    titleInput.value = 'ABC';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'ABC' });
  });

  it('keeps the editor open with the draft when the PATCH fails', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('boom'));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Never Saved';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.getElementById('recipe-title')).not.toBeNull();
    expect((document.getElementById('recipe-title') as HTMLInputElement).value).toBe('Never Saved');
    expect(fixture.nativeElement.textContent).toContain('Save failed');
  });

  it('shows Saving... while the request is in flight', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'In Flight';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Saving…');
    resolveSave(baseRecipe({ title: 'In Flight' }));
    await wait(50);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Saving…');
  });

  it('auto-opens the title editor when arriving via the new-recipe flow', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'currentNavigation').mockReturnValue({
      extras: { state: { isNew: true } },
    } as never);
    const { fixture } = await render();
    expect(document.getElementById('recipe-title')).not.toBeNull();
  });

  it('adds an ingredient row and PATCHes the full ingredients array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-ingredients"]') as HTMLElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-test="add-ingredient"]') as HTMLElement).click();
    fixture.detectChanges();
    // The new row starts empty; buildPatch('ingredients') filters empty names, so
    // type a real name before the debounce fires or the PATCH would omit the row.
    const rows = el.querySelectorAll('[data-test="ingredient-row"]');
    const newName = rows[rows.length - 1].querySelector(
      '[data-test="ingredient-name"]',
    ) as HTMLInputElement;
    newName.value = 'Porcini';
    newName.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    const patch = api.updateRecipe.mock.calls[0][1] as { ingredients: Recipe['ingredients'] };
    expect(patch.ingredients).toHaveLength(3);
    expect(patch.ingredients[2].name).toBe('Porcini');
  });

  it('removes an ingredient row and PATCHes the trimmed array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-ingredients"]') as HTMLElement).click();
    fixture.detectChanges();
    // Settle the focus-into-editor timer before removing a row: jsdom's click()
    // does not move focus, so the focused row input stays attached through the
    // removal. Without this settle, Angular's NG01904 orphan-field guard is
    // triggered on blur (angular/angular#66711); real-browser click latency
    // makes this ordering natural, the spec just has to await it.
    await wait(50);
    const rows = el.querySelectorAll('[data-test="ingredient-row"]');
    (rows[1].querySelector('[data-test="remove-ingredient"]') as HTMLElement).click();
    await wait(900);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { ingredients: Recipe['ingredients'] };
    expect(patch.ingredients).toHaveLength(1);
    expect(patch.ingredients[0].name).toBe('Mushrooms');
  });

  it('keeps the ingredients editor open for further changes', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-ingredients"]') as HTMLElement).click();
    fixture.detectChanges();
    const nameInput = el.querySelector(
      '[data-test="ingredient-row"] [data-test="ingredient-name"]',
    ) as HTMLInputElement;
    nameInput.value = 'Porcini';
    nameInput.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-test="done-ingredients"]')).not.toBeNull();
  });

  it('saves steps after debounce with the full steps array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-steps"]') as HTMLElement).click();
    fixture.detectChanges();
    const step = el.querySelector(
      '[data-test="step-row"] [data-test="step-content"]',
    ) as HTMLTextAreaElement;
    step.value = 'Stir constantly.';
    step.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { steps: Recipe['steps'] };
    expect(patch.steps[0]).toBe('Stir constantly.');
  });

  it('saves a portion change as a single-field PATCH', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-portion"]') as HTMLElement).click();
    fixture.detectChanges();
    const portionInput = document.getElementById('recipe-portion') as HTMLInputElement;
    portionInput.value = '6';
    portionInput.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { portion_number: 6 });
  });

  it('keeps the editor open and shows the backend banner on a 400', async () => {
    api.updateRecipe.mockRejectedValueOnce(
      new ApiErrorResponse(400, {
        error: 'Request body must contain at least one field to update',
      }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Bad';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.getElementById('recipe-title')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain(
      'Request body must contain at least one field',
    );
  });

  it('navigates away when the recipe is deleted mid-edit (404)', async () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    api.updateRecipe.mockRejectedValueOnce(
      new ApiErrorResponse(404, { error: 'Recipe with id "7" not found' }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Gone';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // api-reference.md:652 — the exact message must render (mocked Router keeps
    // the component mounted so the banner is assertable), then navigate away.
    expect(fixture.nativeElement.textContent).toContain('This recipe no longer exists');
    expect(navigateSpy).toHaveBeenCalledWith(['/recipes']);
  });

  it('moves focus into the ingredients editor and back to the Edit button on close', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-ingredients"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    const nameInput = el.querySelector(
      '[data-test="ingredient-row"] [data-test="ingredient-name"]',
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(nameInput);
    (el.querySelector('[data-test="done-ingredients"]') as HTMLElement).click();
    // Render the view-mode button synchronously BEFORE the focus-return timer
    // fires, so the re-queried edit button exists when closeEditor's setTimeout(0)
    // runs (FIFO-timer ordering must not be left to chance).
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    const editBtn = el.querySelector('[data-test="edit-ingredients"]') as HTMLElement;
    expect(document.activeElement).toBe(editBtn);
  });

  it('shows the load-error state when the initial fetch fails', async () => {
    api.getRecipeById.mockRejectedValueOnce(new Error('network down'));
    const { fixture } = await render();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load this recipe.");
  });

  it('shows the not-found state when the recipe fetch returns 404', async () => {
    api.getRecipeById.mockRejectedValueOnce(
      new ApiErrorResponse(404, { error: 'Recipe with id "999" not found' }),
    );
    const harness = await render('/recipes/999');
    // Pins the error branch (html:17-27): the 404 must surface as a resource
    // error — not a resolved-undefined fallback (html:38-48), which renders the
    // same heading and would otherwise make the text assertion vacuous.
    // The harness fixture is the router outlet's RootCmp, so reach the routed
    // component via routeDebugElement, not fixture.componentInstance.
    expect(harness.routeDebugElement).not.toBeNull();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    expect(component.recipeResource.error()).toBeInstanceOf(ApiErrorResponse);
    expect(harness.fixture.nativeElement.textContent).toContain("isn't in the pantry");
  });

  it('sets the document title to "Recipe not found" on a 404', async () => {
    api.getRecipeById.mockRejectedValueOnce(
      new ApiErrorResponse(404, { error: 'Recipe with id "999" not found' }),
    );
    await render('/recipes/999');
    await wait(50);
    expect(document.title).toBe('Recipe not found · LeafOak');
  });

  it('sets the document title to "Recipe unavailable" on a non-404 error', async () => {
    api.getRecipeById.mockRejectedValueOnce(new Error('network down'));
    await render('/recipes/7');
    await wait(50);
    expect(document.title).toBe('Recipe unavailable · LeafOak');
  });

  it('redirects to login exactly once when the recipe fetch is unauthorized', async () => {
    const auth = TestBed.inject(AuthService);
    api.getRecipeById.mockRejectedValueOnce(
      new ApiErrorResponse(401, { error: 'Missing or invalid Cognito claims' }),
    );
    const { fixture } = await render('/recipes/7');
    expect(vi.mocked(auth.login)).toHaveBeenCalledTimes(1);
  });

  it('does not re-trigger login when a 401 re-fires after a route-param change', async () => {
    const auth = TestBed.inject(AuthService);
    // Persistent rejection (not Once): the second resource run must also 401.
    // The shared instance is fine — the guard re-fires because the resource
    // clears error() during reload before the second rejection lands.
    api.getRecipeById.mockRejectedValue(
      new ApiErrorResponse(401, { error: 'Missing or invalid Cognito claims' }),
    );
    const harness = await render('/recipes/7');
    // Non-vacuous: the first 401 must have triggered login exactly once.
    expect(vi.mocked(auth.login)).toHaveBeenCalledTimes(1);
    // Same-route param change reuses this component instance; the resource
    // re-runs and rejects again, and the loginRedirected guard (recipe-detail.ts:153)
    // must prevent a second authorize() while the redirect is in flight.
    await harness.navigateByUrl('/recipes/8', RecipeDetail);
    await wait(50);
    await harness.fixture.whenStable();
    // Prove the re-fire actually happened, so the guard was exercised (not vacuous).
    expect(api.getRecipeById).toHaveBeenCalledTimes(2);
    expect(api.getRecipeById).toHaveBeenLastCalledWith('8', expect.anything());
    expect(vi.mocked(auth.login)).toHaveBeenCalledTimes(1);
  });

  it('flushes a pending title save when ingredients are opened first', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Flushed';
    titleInput.dispatchEvent(new Event('input'));
    // Open the ingredients editor before the 800 ms debounce fires: the pending
    // title save must still be flushed exactly once, targeting the same id.
    (el.querySelector('[data-test="edit-ingredients"]') as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'Flushed' });
  });

  it('moves focus to the add button when an editor opens with no rows', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ ingredients: [] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-ingredients"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[data-test="add-ingredient"]'));
  });

  it('resets the edit state when the route param changes mid-debounce', async () => {
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    harness.fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Stale Draft';
    titleInput.dispatchEvent(new Event('input'));
    // Navigate to another id before the 800 ms debounce fires: the pending save
    // must be dropped — never PATCH the new id with the old draft — and the
    // editor must close for the new recipe.
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    await wait(1100);
    await harness.fixture.whenStable();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(document.getElementById('recipe-title')).toBeNull();
  });

  it('ignores an in-flight save when the route changes mid-request', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    harness.fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'In Flight';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900); // debounce fires; the PATCH is in flight
    // Navigate away while the PATCH is pending. Resolving it must NOT write
    // recipe 7's data into the /recipes/999 view (the id guard in doSave skips
    // every side effect once the route param no longer matches the captured id).
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    resolveSave(baseRecipe({ title: 'In Flight' }));
    await wait(50);
    await harness.fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'In Flight' });
    expect(harness.fixture.nativeElement.textContent).toContain("isn't in the pantry");
    expect(harness.fixture.nativeElement.textContent).not.toContain('In Flight');
  });

  it('ignores a stale 404 when the route changes mid-request', async () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    let rejectSave!: (e: unknown) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((_resolve, reject) => (rejectSave = reject)),
    );
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    harness.fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Gone';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900); // debounce fires; the PATCH is in flight
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    // Recipe 7 is deleted by another client while we are already viewing 999:
    // the stale 404 must NOT banner or navigate the new recipe.
    rejectSave(new ApiErrorResponse(404, { error: 'Recipe with id "7" not found' }));
    await wait(50);
    await harness.fixture.whenStable();
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(harness.fixture.nativeElement.textContent).not.toContain('This recipe no longer exists');
    expect(harness.fixture.nativeElement.textContent).toContain("isn't in the pantry");
  });

  it('keeps the loaded steps when a save response omits the steps array (partial PATCH echo)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Regression for the html:306 TypeError: doc/api-reference.md §PATCH says the
    // 200 body is the full Recipe, but an observed partial echo (here: only the
    // patched field) must not replace the whole loaded shape. Editing PORTION
    // hides the portion view (html:172,174), making html:306 the first read of
    // recipe.steps — the exact site in the reported stack trace. Pre-fix, the
    // binding throws during CD and TestBed's error handler rejects whenStable()/
    // rethrows, failing the test before any text assertion.
    api.updateRecipe.mockResolvedValueOnce({ portion_number: 6 } as Recipe);
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-portion"]') as HTMLElement).click();
    harness.fixture.detectChanges();
    const portionInput = document.getElementById('recipe-portion') as HTMLInputElement;
    portionInput.value = '6';
    portionInput.dispatchEvent(new Event('input'));
    await wait(900);
    await harness.fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { portion_number: 6 });
    // The pre-save steps survive via the doSave merge — the steps view (html:306)
    // still renders them while the portion editor stays open.
    expect(el.textContent).toContain('Toast the bread.');
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    expect(component.recipeResource.value()?.steps).toEqual(['Toast the bread.', 'Add mushrooms.']);
    expect(component.recipeResource.value()?.portion_number).toBe(6);
    expect(errorSpy).not.toHaveBeenCalledWith(
      'ERROR',
      expect.objectContaining({
        message: expect.stringContaining('Cannot read properties of undefined'),
      }),
    );
  });

  it('renders gracefully when the loaded recipe lacks steps and ingredients arrays', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Pins the html:172,174,306,308,470 optional-chaining guards: an API body
    // that omits the collection fields must render counts of 0 and the empty
    // states — never throw "Cannot read properties of undefined (reading 'length')".
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({ steps: undefined, ingredients: undefined }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('0 ingredients');
    expect(el.textContent).toContain('0 steps');
    expect(el.textContent).toContain('No steps yet — add your first one.');
    expect(el.textContent).toContain('No ingredients yet — add your first one.');
    expect(errorSpy).not.toHaveBeenCalledWith(
      'ERROR',
      expect.objectContaining({
        message: expect.stringContaining('Cannot read properties of undefined'),
      }),
    );
  });

  it('renders the title as a clickable button inside the h1 for the owner', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    // Pins the click-to-edit pattern: the owner's title is a native <button>
    // INSIDE the <h1> (keyboard-activatable, announced as a button), not a
    // separate Edit button beside the heading. Pre-change the Edit button is a
    // flex-row sibling of the h1 (old html:104-119), so this query returns null.
    const trigger = el.querySelector(
      'h1 button[data-test="edit-title"]',
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute('aria-label')).toBe('Edit title');
    // The h1's accessible name must stay the recipe title: name-from-content
    // roles derive the heading name from an embedded control's ACCESSIBLE name,
    // so without this pin the button's "Edit title" would replace "Forest Toast"
    // in screen-reader heading navigation. Pinned explicitly (jsdom does not
    // compute accessible names).
    expect(el.querySelector('h1')?.getAttribute('aria-label')).toBe('Forest Toast');
    // The only visible affordance: a pencil icon that fades in on hover/focus.
    // It must stay decorative (aria-hidden) so the button's "Edit title"
    // accessible name is the sole announcement.
    const icon = el.querySelector('[data-test="title-edit-icon"]');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    // Clicking the title itself opens the inline editor (replaces the old
    // separate Edit button path).
    trigger?.click();
    fixture.detectChanges();
    expect(document.getElementById('recipe-title')).not.toBeNull();
  });

  it('renders a plain non-interactive heading for non-owners', async () => {
    userId.set(OTHER_ID);
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const h1 = el.querySelector('h1');
    expect(h1?.textContent?.trim()).toBe('Forest Toast');
    expect(h1?.querySelector('button')).toBeNull();
    expect(el.querySelector('[data-test="title-edit-icon"]')).toBeNull();
  });

  it('returns focus to the title trigger when the title editor closes', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    // startEditing's setTimeout(0) focus-first-field targets #recipe-title.
    expect(document.activeElement).toBe(document.getElementById('recipe-title'));
    // Enter is the only "done" affordance now; a clean draft closes without a PATCH.
    document
      .getElementById('recipe-title')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    // Render the view-mode trigger synchronously BEFORE the focus-return timer
    // fires, so the re-queried trigger exists when closeEditor's setTimeout(0) runs.
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    const trigger = el.querySelector('[data-test="edit-title"]') as HTMLElement;
    expect(document.activeElement).toBe(trigger);
  });

  it('renders the title editor as a discreet, borderless heading (inline disguise)', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const input = document.getElementById('recipe-title') as HTMLInputElement;
    expect(input).not.toBeNull();
    // The editor must look like the heading it replaces: same display font,
    // same sizes/weight/tracking — and NO form chrome (no border, no box,
    // no surface background). The caret + the global :focus-visible ring are
    // the only affordances (styles.css:27-30).
    expect(input.className).toContain('font-display');
    expect(input.className).toContain('font-semibold');
    expect(input.className).toContain('tracking-tight');
    expect(input.className).toContain('text-2xl');
    expect(input.className).toContain('sm:text-3xl');
    expect(input.className).not.toContain('border');
    expect(input.className).not.toContain('rounded-lg');
    expect(input.className).not.toContain('bg-surface');
    // The label and char count are sr-only (still in the a11y tree: the
    // label keeps the input's accessible name "Title", and the char count
    // keeps the 80-char cap feedback for screen readers).
    expect(el.querySelector('label[for="recipe-title"]')?.className).toContain('sr-only');
    const charCount = el.querySelector('[data-test="title-char-count"]');
    expect(charCount?.className).toContain('sr-only');
    // The char count actually renders the live count ("Forest Toast" = 12).
    expect(charCount?.textContent?.trim()).toBe('12 / 80');
    // The Enter/Esc keyboard hint is sr-only too (the title tooltip is not
    // keyboard-accessible; this keeps the hint in the a11y tree).
    const hint = el.querySelector('#title-edit-hint');
    expect(hint?.className).toContain('sr-only');
    expect(hint?.textContent?.trim()).toBe('Enter to save · Esc to cancel');
    expect(input.getAttribute('aria-describedby')).toContain('title-char-count');
    expect(input.getAttribute('aria-describedby')).toContain('title-edit-hint');
    // Enter is the only "done": there is no Done button to click.
    expect(el.querySelector('[data-test="done-title"]')).toBeNull();
  });

  it('saves and closes the title editor on Enter', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const input = document.getElementById('recipe-title') as HTMLInputElement;
    input.value = 'Maple Toast';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    // The char count tracks the draft live ("Maple Toast" = 11).
    expect(el.querySelector('[data-test="title-char-count"]')?.textContent?.trim()).toBe('11 / 80');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // finishEditing flushed the debounce and saved immediately (closeOnSuccess).
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'Maple Toast' });
    expect(document.getElementById('recipe-title')).toBeNull();
    expect(el.textContent).toContain('Maple Toast');
  });

  it('cancels without saving on Esc (debounce cancelled)', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const input = document.getElementById('recipe-title') as HTMLInputElement;
    input.value = 'Discarded Draft';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    // Wait past the 800 ms debounce to prove the pending save was cancelled.
    await wait(950);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(document.getElementById('recipe-title')).toBeNull();
    expect(el.textContent).toContain('Forest Toast');
    expect(el.textContent).not.toContain('Discarded Draft');
    // closeEditor returns focus to the view-mode trigger.
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[data-test="edit-title"]'));
  });

  it('closes the title editor on Enter without a PATCH when unchanged', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const input = document.getElementById('recipe-title') as HTMLInputElement;
    // Type the same value the recipe already has (with padding to exercise the
    // trim in buildPatch) — the draft is not dirty, so Enter must not PATCH.
    input.value = ' Forest Toast ';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(document.getElementById('recipe-title')).toBeNull();
  });

  it('does not retract an in-flight PATCH on Esc (server result still lands)', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const input = document.getElementById('recipe-title') as HTMLInputElement;
    input.value = 'In Flight Title';
    input.dispatchEvent(new Event('input'));
    // Debounce fires after 800 ms; the PATCH is now in flight (resolveSave held).
    await wait(950);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    // Esc closes the editor but cannot retract the submitted PATCH.
    expect(document.getElementById('recipe-title')).toBeNull();
    resolveSave(baseRecipe({ title: 'In Flight Title' }));
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('In Flight Title');
  });

  it('splits the meta line: servings up top, ingredient/step counts below the steps', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    // The servings trigger is the UPPER meta — it must precede the Steps h2.
    const servings = el.querySelector('[data-test="edit-portion"]') as HTMLElement | null;
    // querySelector('h2') resolves to the Steps heading — the main column
    // precedes the ingredients aside in DOM order.
    const stepsHeading = el.querySelector('h2') as HTMLElement;
    expect(servings).not.toBeNull();
    expect(servings?.textContent).toContain('2 servings');
    expect(stepsHeading.textContent).toContain('Steps');
    const servingsTrigger = servings as HTMLElement;
    expect(
      servingsTrigger.compareDocumentPosition(stepsHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    // The counts line is the LOWER meta — after the Steps content, holding ONLY
    // the ingredient/step counts (no "servings" word — that is the split).
    const counts = el.querySelector('[data-test="part-counts"]') as HTMLElement | null;
    expect(counts).not.toBeNull();
    expect(counts?.textContent).toContain('2 ingredients');
    expect(counts?.textContent).toContain('2 steps');
    expect(counts?.textContent).not.toContain('servings');
    // Exactly one counts line — insurance against accidental duplication.
    expect(el.querySelectorAll('[data-test="part-counts"]').length).toBe(1);
    expect(
      stepsHeading.compareDocumentPosition(counts as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('renders servings as a clickable trigger with a quiet pencil for the owner', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector(
      'button[data-test="edit-portion"]',
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    // The accessible name carries the resting value so screen-reader users hear
    // the current count without opening the editor ("Edit servings, 2").
    expect(trigger?.getAttribute('aria-label')).toBe('Edit servings, 2');
    // Disguised as the meta text — no button chrome (the pencil is the only affordance).
    expect(trigger?.className).not.toContain('border');
    expect(trigger?.className).not.toContain('bg-surface');
    expect(trigger?.className).not.toContain('rounded-lg');
    const icon = el.querySelector('[data-test="portion-edit-icon"]');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    // Clicking the servings text itself opens the discreet editor (replaces the
    // old separate Edit button path).
    trigger?.click();
    fixture.detectChanges();
    expect(document.getElementById('recipe-portion')).not.toBeNull();
  });

  it('renders plain servings text for non-owners', async () => {
    userId.set(OTHER_ID);
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-portion"]')).toBeNull();
    expect(el.querySelector('[data-test="portion-edit-icon"]')).toBeNull();
    expect(el.textContent).toContain('2 servings');
    // Non-owners get the split layout too: the counts line still renders below
    // the steps, without the word "servings".
    const counts = el.querySelector('[data-test="part-counts"]') as HTMLElement | null;
    expect(counts).not.toBeNull();
    expect(counts?.textContent).not.toContain('servings');
  });

  it('renders the servings editor as a discreet, borderless line (inline disguise)', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-portion"]') as HTMLElement).click();
    fixture.detectChanges();
    const input = document.getElementById('recipe-portion') as HTMLInputElement;
    expect(input).not.toBeNull();
    // Disguised as the view-mode meta text: same size, tabular numerals, muted
    // color — and NO form chrome (no border, no box, no surface background).
    expect(input.className).toContain('text-sm');
    expect(input.className).toContain('tabular-nums');
    expect(input.className).not.toContain('border');
    expect(input.className).not.toContain('rounded-lg');
    expect(input.className).not.toContain('bg-surface');
    // The softened, animated focus ring (the title pattern): constant geometry,
    // color-only 200 ms fade to 50%-alpha leaf on :focus-visible.
    expect(input.className).toContain('outline-transparent');
    expect(input.className).toContain('transition');
    expect(input.className).toContain('duration-200');
    expect(input.className).toContain('focus-visible:outline-leaf/50');
    // The static "servings" suffix keeps the editor looking like the content.
    expect(el.textContent).toContain('servings');
    // Number spinners are hidden (no-spinner) so the editor reads as text.
    expect(input.className).toContain('no-spinner');
    // sr-only label + keyboard hint, wired via aria-describedby.
    expect(el.querySelector('label[for="recipe-portion"]')?.className).toContain('sr-only');
    const hint = el.querySelector('#portion-edit-hint');
    expect(hint?.className).toContain('sr-only');
    expect(hint?.textContent?.trim()).toBe('Enter to save · Esc to cancel');
    expect(input.getAttribute('aria-describedby')).toContain('portion-edit-hint');
    // Enter is the only "done": there is no Done button.
    expect(el.querySelector('[data-test="done-portion"]')).toBeNull();
  });

  it('saves and closes the servings editor on Enter', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-portion"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    // startEditing's setTimeout(0) focus-first-field targets #recipe-portion.
    expect(document.activeElement).toBe(document.getElementById('recipe-portion'));
    const input = document.getElementById('recipe-portion') as HTMLInputElement;
    input.value = '6';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // finishEditing flushed the debounce and saved immediately (closeOnSuccess).
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { portion_number: 6 });
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(document.getElementById('recipe-portion')).toBeNull();
    expect(el.textContent).toContain('6 servings');
  });

  it('cancels without saving the servings editor on Esc', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-portion"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const input = document.getElementById('recipe-portion') as HTMLInputElement;
    input.value = '9';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    // Wait past the 800 ms debounce to prove the pending save was cancelled.
    await wait(950);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(document.getElementById('recipe-portion')).toBeNull();
    expect(el.textContent).toContain('2 servings');
    expect(el.textContent).not.toContain('9 servings');
    // closeEditor returns focus to the servings trigger.
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[data-test="edit-portion"]'));
  });

  it('closes the servings editor on Enter without a PATCH when unchanged', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-portion"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const input = document.getElementById('recipe-portion') as HTMLInputElement;
    input.value = '2'; // same as the loaded recipe — the draft is not dirty
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(document.getElementById('recipe-portion')).toBeNull();
  });
});
