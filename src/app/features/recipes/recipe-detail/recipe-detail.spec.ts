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
    // Steps: one click-to-edit trigger per step (the block Edit button is gone).
    expect(el.querySelectorAll('[data-test="edit-step"]')).toHaveLength(2);
    expect(el.querySelector('[data-test="add-step"]')).not.toBeNull();
  });

  it('hides edit affordances for non-owners and never PATCHes', async () => {
    userId.set(OTHER_ID);
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-title"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-portion"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-ingredients"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-step"]')).toBeNull();
    expect(el.querySelector('[data-test="step-move-up"]')).toBeNull();
    expect(el.querySelector('[data-test="remove-step"]')).toBeNull();
    expect(el.querySelector('[data-test="add-step"]')).toBeNull();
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

  it('saves the edited step after the debounce with the full steps array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    const step = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    step.value = 'Stir constantly.';
    step.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { steps: Recipe['steps'] };
    expect(patch.steps).toHaveLength(2);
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
    // Regression for the html:245 TypeError: doc/api-reference.md §PATCH says the
    // 200 body is the full Recipe, but an observed partial echo (here: only the
    // patched field) must not replace the whole loaded shape. Editing PORTION
    // hides the portion view (html:172,174), making html:245 the first read of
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
    // The pre-save steps survive via the doSave merge — the steps view (html:245)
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
    // Pins the html:245,397,399,549 optional-chaining guards: an API body
    // that omits the collection fields must render counts of 0 and the empty
    // states — never throw "Cannot read properties of undefined (reading 'length')".
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({ steps: undefined, ingredients: undefined }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('0 ingredients');
    expect(el.textContent).toContain('0 steps');
    // Owner sees the clickable empty-state trigger (the italic text is the
    // non-owner branch — asserted in the non-owner empty-state test).
    expect(el.querySelector('[data-test="add-step"]')).not.toBeNull();
    expect(el.querySelector('[data-test="add-step"]')?.textContent).toContain(
      'Add your first step',
    );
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

  it('renders each step as a clickable trigger with a quiet pencil for the owner', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const triggers = el.querySelectorAll('ol button[data-test="edit-step"]');
    expect(triggers).toHaveLength(2);
    // Accessible name carries the step number + resting content, so screen
    // readers hear which step they are about to edit.
    expect(triggers[0]?.getAttribute('aria-label')).toBe('Edit step 1, Toast the bread.');
    expect(triggers[1]?.getAttribute('aria-label')).toBe('Edit step 2, Add mushrooms.');
    // Disguised as the step text — no button chrome; the pencil is the only affordance.
    const t0 = triggers[0] as HTMLButtonElement;
    expect(t0.className).not.toContain('border');
    expect(t0.className).not.toContain('bg-surface');
    expect(t0.className).not.toContain('rounded-lg');
    const icon = el.querySelector('[data-test="step-edit-icon"]');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    // The pencil follows the title/servings icon language: 150 ms fade on
    // hover/focus, 90% on coarse pointers.
    // jsdom returns an SVGAnimatedString object for SVG className (not a plain
    // string), so read the class attribute directly — the assertion is about the
    // classes the template assigns, not the DOM object shape.
    const iconClass = icon?.getAttribute('class') ?? '';
    expect(iconClass).toContain('opacity-0');
    expect(iconClass).toContain('group-hover:opacity-100');
    expect(iconClass).toContain('group-focus-visible:opacity-100');
    expect(iconClass).toContain('pointer-coarse:opacity-90');
    expect(iconClass).toContain('transition-opacity');
    expect(iconClass).toContain('duration-150');
  });

  it('renders plain non-interactive steps for non-owners', async () => {
    userId.set(OTHER_ID);
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-step"]')).toBeNull();
    expect(el.querySelector('[data-test="step-edit-icon"]')).toBeNull();
    expect(el.querySelector('[data-test="remove-step"]')).toBeNull();
    expect(el.querySelector('[data-test="add-step"]')).toBeNull();
    expect(el.textContent).toContain('Toast the bread.');
  });

  it('shows the read-only empty-state text for non-owners with no steps', async () => {
    userId.set(OTHER_ID);
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: [] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No steps yet — add your first one.');
    expect(el.querySelector('[data-test="add-step"]')).toBeNull();
  });

  it('opens only the clicked step as an in-place editor', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    expect(editor).not.toBeNull();
    expect(editor.value).toBe('Add mushrooms.');
    // The other step stays in view mode; there is no block edit mode anymore.
    expect(el.querySelectorAll('[data-test="edit-step"]')).toHaveLength(1);
    expect(el.textContent).toContain('Toast the bread.');
    expect(el.querySelector('[data-test="done-steps"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-steps"]')).toBeNull();
  });

  it('renders the step editor as a discreet, borderless textarea (inline disguise)', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    // Same typography as the step text, no form chrome.
    expect(editor.className).toContain('text-base');
    expect(editor.className).toContain('leading-relaxed');
    expect(editor.className).toContain('text-ink');
    expect(editor.className).not.toContain('border');
    expect(editor.className).not.toContain('rounded-lg');
    expect(editor.className).not.toContain('bg-surface');
    // Softened animated focus ring (the title/servings recipe).
    expect(editor.className).toContain('outline-transparent');
    expect(editor.className).toContain('transition');
    expect(editor.className).toContain('duration-200');
    expect(editor.className).toContain('focus-visible:outline-leaf/50');
    // The swap must not shift layout: identical padding box in both modes.
    expect(editor.className).toContain('py-2.5');
    expect(editor.className).toContain('-my-2.5');
    // The textarea tracks its content instead of scrolling (auto-grow support).
    expect(editor.className).toContain('resize-none');
    expect(editor.className).toContain('overflow-hidden');
    // sr-only label + keyboard hint wired via aria-describedby.
    const label = el.querySelector('label[for="step-0"]');
    expect(label?.className).toContain('sr-only');
    const hint = el.querySelector('#step-edit-hint');
    expect(hint?.className).toContain('sr-only');
    expect(hint?.textContent?.trim()).toBe(
      'Enter to save · Shift+Enter for a new line · Esc to cancel',
    );
    expect(editor.getAttribute('aria-describedby')).toContain('step-edit-hint');
  });

  it('moves focus into the step editor and back to the step trigger on Enter', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[data-test="step-content"]'));
    // Enter on an unchanged draft closes without a PATCH and returns focus.
    document
      .querySelector('[data-test="step-content"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-step"]')[0]);
  });

  it('saves and closes the step editor on Enter with the full steps array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = 'Stir constantly.';
    editor.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    // Flush the save microtask chain (mock resolve → merge → closeStepEditor) so
    // the view-mode trigger renders BEFORE the focus-return timer fires — the
    // focus assertion below must never race the re-render.
    await Promise.resolve();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', {
      steps: ['Stir constantly.', 'Add mushrooms.'],
    });
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(el.textContent).toContain('Stir constantly.');
    // Focus returns to the edited row's trigger.
    await wait(50);
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-step"]')[0]);
  });

  it('cancels without saving the step editor on Esc', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = 'Discarded draft.';
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    // Wait past the 800 ms debounce to prove the pending save was cancelled.
    await wait(950);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(el.textContent).toContain('Toast the bread.');
    expect(el.textContent).not.toContain('Discarded draft.');
    // closeStepEditor returns focus to the edited row's trigger.
    await wait(50);
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-step"]')[0]);
  });

  it('closes the step editor on Enter without a PATCH when unchanged', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = ' Add mushrooms. '; // same value with padding — trim makes it clean
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
  });

  it('Shift+Enter keeps the editor open and the newline is autosaved after the debounce', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = 'Toast the bread.\nBoth sides.';
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }),
    );
    fixture.detectChanges();
    // Shift+Enter must NOT close the editor (plain Enter would).
    expect(el.querySelector('[data-test="step-content"]')).not.toBeNull();
    await wait(900);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { steps: Recipe['steps'] };
    expect(patch.steps[0]).toBe('Toast the bread.\nBoth sides.');
    // The editor stays open after the autosave (no closeOnSuccess on debounce).
    expect(el.querySelector('[data-test="step-content"]')).not.toBeNull();
  });

  it('grows the textarea with its content on input (height tracks scrollHeight)', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    // Stub a real scrollHeight so the wiring is proven (jsdom always reports 0).
    Object.defineProperty(editor, 'scrollHeight', { configurable: true, value: 120 });
    editor.dispatchEvent(new Event('input'));
    expect(editor.style.height).toBe('120px');
    // jsdom's natural scrollHeight (0) must fall back to 'auto', never pin 0
    // (which would collapse the textarea in jsdom).
    Object.defineProperty(editor, 'scrollHeight', { configurable: true, value: 0 });
    editor.dispatchEvent(new Event('input'));
    expect(editor.style.height).toBe('auto');
  });

  it('closes the step editor and flushes its save when the title editor is opened', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = 'Flushed step.';
    editor.dispatchEvent(new Event('input'));
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', {
      steps: ['Flushed step.', 'Add mushrooms.'],
    });
    expect(document.getElementById('recipe-title')).not.toBeNull();
  });

  it('returns focus to the add-step button when the edited step disappears after save', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: ['Only step.'] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-step"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = ''; // emptied steps are filtered out on save
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { steps: [] });
    // No trigger remains — closeStepEditor falls back to the last trigger, then
    // the "+ Add step" button (WCAG 2.4.3 focus order, 2.1.1 keyboard).
    await wait(50);
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('[data-test="add-step"]'));
  });

  it('clears the step editor when the route changes while a step editor is open', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = 'Draft that must not save.';
    editor.dispatchEvent(new Event('input'));
    await wait(50);
    await fixture.whenStable();
    const router = TestBed.inject(Router);
    await router.navigate(['/recipes', '999']);
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // The route-param reset effect cancels the pending debounce and closes the editor.
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
  });

  it('does not open a step editor on the new recipe when the route changes mid-await', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    // Open the title editor with a pending debounce, then click "+ Add step":
    // closeOtherPartEditor flushes the title PATCH and awaits it.
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const title = el.querySelector('#recipe-title') as HTMLInputElement;
    title.value = 'Flushed title.';
    title.dispatchEvent(new Event('input'));
    (el.querySelector('[data-test="add-step"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    // The title PATCH is in flight; navigate away before it resolves.
    const router = TestBed.inject(Router);
    await router.navigate(['/recipes', '999']);
    fixture.detectChanges();
    await wait(50);
    resolveSave(baseRecipe({ title: 'Flushed title.' }));
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // The continuation must bail on the id guard: no editor on the new recipe,
    // and no PATCH with the new id (a stale-draft clone would corrupt it).
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
  });

  it('keeps the title editor mounted when its flushed save fails on a step-trigger click', async () => {
    api.updateRecipe.mockRejectedValueOnce(new ApiErrorResponse(400, { error: 'title too long' }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const title = el.querySelector('#recipe-title') as HTMLInputElement;
    title.value = 'A title that is far too long to ever save.';
    title.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // startEditingStep → closeOtherPartEditor awaited the flush; it failed → the
    // title editor stays mounted with its draft + banner, and no step editor opens.
    expect(el.querySelector('#recipe-title')).not.toBeNull();
    expect((el.querySelector('#recipe-title') as HTMLInputElement).value).toBe(
      'A title that is far too long to ever save.',
    );
    expect(fixture.nativeElement.textContent).toContain('title too long');
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
  });

  it('closes the title editor and flushes its save when a step is removed', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const title = el.querySelector('#recipe-title') as HTMLInputElement;
    title.value = 'Flushed title.';
    title.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // closeOtherPartEditor flushes the title draft, then the removal PATCHes.
    expect(api.updateRecipe).toHaveBeenCalledTimes(2);
    const patches = api.updateRecipe.mock.calls.map((c) => c[1]) as Record<string, unknown>[];
    expect(patches[0]).toEqual({ title: 'Flushed title.' });
    expect(patches[1]).toEqual({ steps: ['Toast the bread.'] });
    expect(el.querySelector('#recipe-title')).toBeNull();
  });

  for (const action of [
    { label: 'remove', selector: '[data-test="remove-step"]', index: 1 },
    { label: 'move up', selector: '[data-test="step-move-up"]', index: 1 },
    { label: 'move down', selector: '[data-test="step-move-down"]', index: 0 },
  ] as const) {
    it(`does not apply a stale ${action.label} after a route change during a pending part save`, async () => {
      let resolveSave!: (r: Recipe) => void;
      api.updateRecipe.mockImplementationOnce(
        () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
      );
      const harness = await render();
      const el = harness.fixture.nativeElement as HTMLElement;

      (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
      harness.fixture.detectChanges();
      await wait(50);
      await harness.fixture.whenStable();
      const title = el.querySelector('#recipe-title') as HTMLInputElement;
      title.value = 'Flushed title.';
      title.dispatchEvent(new Event('input'));
      (el.querySelectorAll(action.selector)[action.index] as HTMLElement).click();
      harness.fixture.detectChanges();

      await harness.navigateByUrl('/recipes/999', RecipeDetail);
      await harness.fixture.whenStable();
      resolveSave(baseRecipe({ title: 'Flushed title.' }));
      await wait(50);
      await harness.fixture.whenStable();
      harness.fixture.detectChanges();

      expect(api.updateRecipe).toHaveBeenCalledTimes(1);
      expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'Flushed title.' });
    });
  }

  it('re-focuses a surviving step trigger after the removal merge completes', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    await wait(50);
    await fixture.whenStable();
    (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    // The optimistic view removes the row immediately, so focus lands on the
    // surviving trigger at that index (or the Add step fallback).
    const interimTriggers = el.querySelectorAll('[data-test="edit-step"]');
    const interimAddStep = el.querySelector('[data-test="add-step"]');
    expect(
      Array.from(interimTriggers).includes(document.activeElement as Element) ||
        document.activeElement === interimAddStep,
    ).toBe(true);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { steps: ['Toast the bread.'] });
    // Now the PATCH lands: the merge re-renders one less row, destroying the
    // focused trigger in the process (it is the `track $index` tail). Without the
    // post-merge re-focus this orphans focus onto <body>.
    resolveSave(baseRecipe({ steps: ['Toast the bread.'] }));
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(document.activeElement).not.toBe(document.body);
    const triggers = el.querySelectorAll('[data-test="edit-step"]');
    const addStep = el.querySelector('[data-test="add-step"]');
    expect(
      Array.from(triggers).includes(document.activeElement as Element) ||
        document.activeElement === addStep,
    ).toBe(true);
  });

  it('makes the structural affordances inert while a step editor is open', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    // The rail stays MOUNTED (layout reserved — no sibling re-flow) but is
    // invisible, non-focusable, and hidden from assistive tech.
    const rail = el.querySelector('[data-test="remove-step"]')?.closest('span') as HTMLElement;
    expect(rail.className).toContain('invisible');
    expect(rail.getAttribute('aria-hidden')).toBe('true');
    const railButtons = rail.querySelectorAll('button');
    expect(railButtons).toHaveLength(3);
    railButtons.forEach((button) => {
      const railButton = button as HTMLButtonElement;
      expect(railButton.disabled).toBe(true);
      railButton.focus();
      expect(document.activeElement).not.toBe(railButton);
    });
    // The sibling trigger is inert too (tabindex -1, aria-hidden).
    const sibling = el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLButtonElement;
    expect(sibling.tabIndex).toBe(-1);
    expect(sibling.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('[data-test="add-step"]')).toBeNull();
  });

  it('adds a step from view mode and opens its editor', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="add-step"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    expect(editor).not.toBeNull();
    expect(editor.value).toBe('');
    expect(document.activeElement).toBe(editor);
    editor.value = 'Serve hot.';
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', {
      steps: ['Toast the bread.', 'Add mushrooms.', 'Serve hot.'],
    });
    expect(el.querySelectorAll('[data-test="edit-step"]')).toHaveLength(3);
  });

  it('does not PATCH an empty added step before its first input', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="add-step"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(900);
    await fixture.whenStable();
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(editor).not.toBeNull();
    expect(editor.value).toBe('');
  });

  it('adds the first step from the empty state', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: [] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const add = el.querySelector('[data-test="add-step"]') as HTMLElement;
    expect(add.textContent).toContain('Add your first step');
    add.click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(el.querySelector('[data-test="step-content"]')).not.toBeNull();
  });

  it('adds the first step when the recipe response omits the steps array', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: undefined }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const add = el.querySelector('[data-test="add-step"]') as HTMLElement;
    expect(add.textContent).toContain('Add your first step');
    add.click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(el.querySelector('[data-test="step-content"]')).not.toBeNull();
  });

  it('removes a step from view mode and PATCHes the trimmed array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    // Repo convention: settle initial render before a row removal.
    await wait(50);
    await fixture.whenStable();
    (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    // Structural actions PATCH immediately (no debounce).
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    const patch = api.updateRecipe.mock.calls[0][1] as { steps: Recipe['steps'] };
    expect(patch.steps).toEqual(['Toast the bread.']);
    expect(el.textContent).not.toContain('Add mushrooms.');
  });

  it('moves a step up and PATCHes the reordered array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { steps: Recipe['steps'] };
    expect(patch.steps).toEqual(['Add mushrooms.', 'Toast the bread.']);
  });

  it('moves a step down and PATCHes the reordered array', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-down"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { steps: Recipe['steps'] };
    expect(patch.steps).toEqual(['Add mushrooms.', 'Toast the bread.']);
  });

  it('renders a reordered list before the structural PATCH resolves', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;

    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    await wait(50);
    fixture.detectChanges();

    const triggers = el.querySelectorAll('[data-test="edit-step"]');
    expect(triggers[0]?.textContent).toContain('Add mushrooms.');
    expect(triggers[1]?.textContent).toContain('Toast the bread.');

    resolveSave(baseRecipe({ steps: ['Add mushrooms.', 'Toast the bread.'] }));
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('disables reorder/remove at the list boundaries', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const ups = el.querySelectorAll('[data-test="step-move-up"]');
    const downs = el.querySelectorAll('[data-test="step-move-down"]');
    const removes = el.querySelectorAll('[data-test="remove-step"]');
    expect((ups[0] as HTMLButtonElement).disabled).toBe(true);
    expect((downs[1] as HTMLButtonElement).disabled).toBe(true);
    expect((removes[0] as HTMLButtonElement).disabled).toBe(false);
  });

  it('never removes the last remaining step', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: ['Only step.'] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const remove = el.querySelector('[data-test="remove-step"]') as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    remove.click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('moves focus to the same-index trigger after a row removal', async () => {
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({ steps: ['Toast the bread.', 'Add mushrooms.', 'Serve hot.'] }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    await wait(50);
    await fixture.whenStable();
    (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // The removed row's ✕ is gone with its row; focus lands on the trigger at
    // the same index (the row that slid up) — never <body> (WCAG 2.4.3). The
    // double-rAF focus helper re-queries AFTER the re-render.
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-step"]')[1]);
  });

  it('removes two steps in sequence — each PATCHes the full current array', async () => {
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({ steps: ['Toast the bread.', 'Add mushrooms.', 'Serve hot.'] }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    await wait(50);
    await fixture.whenStable();
    // The ✕ buttons are disabled while a PATCH is in flight (view indices are
    // stale vs the live draft), so removals are naturally sequential: each waits
    // for its merge, then PATCHes the latest array — no resurrected rows.
    (el.querySelectorAll('[data-test="remove-step"]')[2] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateRecipe).toHaveBeenCalledTimes(2);
    const patches = api.updateRecipe.mock.calls.map((c) => c[1]) as {
      steps: Recipe['steps'];
    }[];
    expect(patches[0]?.steps).toEqual(['Toast the bread.', 'Add mushrooms.']);
    expect(patches[1]?.steps).toEqual(['Toast the bread.']);
  });

  it('disables the structural buttons while a steps save is in flight', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    // In flight: ✕/↑/↓ are disabled (their view indices are stale vs the live
    // draft); the step triggers are inert too (a reorder could land the editor
    // on the wrong row after the merge); "+ Add step" stays enabled
    // (append-only, index-safe).
    expect(
      (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLButtonElement).disabled,
    ).toBe(true);
    const trigger = el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLButtonElement;
    expect(trigger.tabIndex).toBe(-1);
    expect(trigger.getAttribute('aria-hidden')).toBe('true');
    expect((el.querySelector('[data-test="add-step"]') as HTMLButtonElement).disabled).toBe(false);
    resolveSave(baseRecipe({ steps: ['Add mushrooms.', 'Toast the bread.'] }));
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLButtonElement).disabled,
    ).toBe(false);
    expect((el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLButtonElement).tabIndex).toBe(
      0,
    );
  });

  it('adds a step while a structural save is in flight — the final PATCH includes both changes', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    // The move-up PATCH is in flight; "+ Add step" opens the editor on the live
    // draft (already reordered) and the new row renders immediately via @let.
    (el.querySelector('[data-test="add-step"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    expect(editor).not.toBeNull();
    editor.value = 'Serve hot.';
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    resolveSave(baseRecipe({ steps: ['Add mushrooms.', 'Toast the bread.', 'Serve hot.'] }));
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    const patches = api.updateRecipe.mock.calls.map((c) => c[1]) as {
      steps: Recipe['steps'];
    }[];
    expect(patches[0]?.steps).toEqual(['Add mushrooms.', 'Toast the bread.']);
    expect(patches[1]?.steps).toEqual(['Add mushrooms.', 'Toast the bread.', 'Serve hot.']);
  });

  it('shows the save indicator while a structural steps save is in flight', async () => {
    let resolveSave!: (r: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    // Structural PATCHes fire immediately.
    await wait(50);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Saving…');
    resolveSave(baseRecipe({ steps: ['Add mushrooms.', 'Toast the bread.'] }));
    await wait(50);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Saving…');
  });

  it('shows the backend 400 banner above the steps when a structural save fails', async () => {
    api.updateRecipe.mockRejectedValueOnce(
      new ApiErrorResponse(400, { error: 'steps must be an array of non-empty strings' }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'steps must be an array of non-empty strings',
    );
    // The banner renders below the Steps heading even with no editor open.
    // (Deviation from the brief's verbatim text: the brief asserted
    // `banner.compareDocumentPosition(h2) & FOLLOWING`, which — since
    // compareDocumentPosition describes the ARGUMENT's position relative to the
    // receiver — requires the banner to PRECEDE the heading, contradicting this
    // comment and the brief's own Step 3 ("The banner sits below the Steps
    // heading"). Operands swapped to assert the shipped + specified layout.)
    const banner = el.querySelector('[role="alert"]') as HTMLElement;
    const h2 = el.querySelector('h2') as HTMLElement;
    expect(h2.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // Dismiss clears the banner.
    (el.querySelector('[aria-label="Dismiss error"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('does not render the steps chrome for another part’s error', async () => {
    api.updateRecipe.mockRejectedValueOnce(new ApiErrorResponse(400, { error: 'title too long' }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    const title = el.querySelector('#recipe-title') as HTMLInputElement;
    title.value = 'A title that is far too long to ever save.';
    title.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('title too long');
    // Exactly one banner, and it lives in the title block — before the Steps h2.
    // (If the steps chrome leaked, a second alert would appear after the h2.)
    const alerts = el.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    const h2 = el.querySelector('h2') as HTMLElement;
    expect(alerts[0]?.compareDocumentPosition(h2) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('keeps the steps chrome visible when a steps save fails generically (no 400 body)', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('network down'));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // backendErrorPart === 'steps' keeps the chrome rendered; the indicator shows
    // the generic failure state even without a banner body.
    expect(el.querySelector('app-save-indicator')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Save failed — edits preserved');
  });

  it('keeps the other part’s editor mounted when its flushed save fails on a structural action', async () => {
    api.updateRecipe.mockRejectedValueOnce(new ApiErrorResponse(400, { error: 'title too long' }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const title = el.querySelector('#recipe-title') as HTMLInputElement;
    title.value = 'A title that is far too long to ever save.';
    title.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="remove-step"]')[1] as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    // closeOtherPartEditor awaited the flush; it failed → the title editor stays
    // mounted with its draft + banner, and the removal never happened.
    expect(el.querySelector('#recipe-title')).not.toBeNull();
    expect((el.querySelector('#recipe-title') as HTMLInputElement).value).toBe(
      'A title that is far too long to ever save.',
    );
    expect(fixture.nativeElement.textContent).toContain('title too long');
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
  });

  it('shows the steps chrome while a step editor is open', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-save-indicator')).not.toBeNull();
  });

  it('renders no save indicator at idle — zero heading height', async () => {
    // Pins the deliverable's no-bounce contract: at initial render (no editor
    // open, no save in flight) the indicator must not render at all, so the
    // Steps heading row contributes zero indicator height and never bounces
    // when a structural save starts (recipe-detail.html:212-216 @if gate).
    const { fixture } = await render();
    expect(fixture.nativeElement.querySelector('app-save-indicator')).toBeNull();
  });
});
