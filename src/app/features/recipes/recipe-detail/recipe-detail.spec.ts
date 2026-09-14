import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
// @ts-expect-error Vitest runs this spec in Node; the application tsconfig omits Node typings.
import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { BOOK_API } from '@app/core/api/book-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { ToastService } from '@app/core/toast/toast.service';
import { Recipe, RecipeDetail as RecipeDetailModel, Unit } from '@app/core/models/recipe';
import { Book } from '@app/core/models/book';
import RecipeDetail from './recipe-detail';
import RecipeList from '../recipe-list/recipe-list';

const OWNER_ID = 'u1';
const OTHER_ID = 'u2';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function settleDisclosureFocus(): Promise<void> {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await wait(0);
}

function baseRecipe(overrides: Partial<RecipeDetailModel> = {}): RecipeDetailModel {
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
    status: 'ACTIVE',
    books: [],
    ...overrides,
  };
}

function fakeApi(initial: RecipeDetailModel) {
  let detail = initial;
  return {
    getRecipeById: vi.fn(async (id: string, _abortSignal?: AbortSignal) =>
      id === detail.id ? structuredClone(detail) : undefined,
    ),
    getRecipes: vi.fn(async () => ({
      recipes: detail.status === 'ACTIVE' ? [detail] : [],
      cursor: undefined,
    })),
    updateRecipe: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      detail = { ...detail, ...patch };
      const saved: Recipe = detail;
      return saved;
    }),
    deleteRecipe: vi.fn(async () => {
      detail = { ...detail, status: 'PENDING_DELETE' as const };
      const deleted: Recipe = detail;
      return deleted;
    }),
    undoDeleteRecipe: vi.fn(async () => {
      detail = { ...detail, status: 'ACTIVE' as const };
      const restored: Recipe = detail;
      return restored;
    }),
  };
}

function plainIngredients(patch: Record<string, unknown>): Recipe['ingredients'] {
  return (patch['ingredients'] as Recipe['ingredients']).map(({ name, quantity, unit }) => ({
    name,
    quantity,
    unit,
  }));
}

function baseBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 'book-1',
    userId: OWNER_ID,
    bookName: 'Weeknight meals',
    normalizedBookName: 'weeknight meals',
    icon: 'Soup',
    color: '#3F5C45',
    status: 'ACTIVE',
    ...overrides,
  };
}

describe('RecipeDetail', () => {
  let api: ReturnType<typeof fakeApi>;
  let userId: ReturnType<typeof signal<string | null>>;
  let sessionGeneration: ReturnType<typeof signal<number>>;
  let bookApi: {
    getBooks: ReturnType<typeof vi.fn>;
    getRecipeBooks: ReturnType<typeof vi.fn>;
    attachBook: ReturnType<typeof vi.fn>;
    detachBook: ReturnType<typeof vi.fn>;
    createBook: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    api = fakeApi(baseRecipe());
    userId = signal(OWNER_ID);
    sessionGeneration = signal(1);
    bookApi = {
      getBooks: vi.fn().mockResolvedValue({ books: [baseBook()], cursor: undefined }),
      getRecipeBooks: vi.fn().mockResolvedValue({ books: [], cursor: undefined }),
      attachBook: vi.fn().mockResolvedValue({ userId: OWNER_ID, recipeId: '7', bookId: 'book-1' }),
      detachBook: vi.fn().mockResolvedValue(undefined),
      createBook: vi.fn().mockResolvedValue(baseBook()),
    };
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'recipes', component: RecipeList },
            { path: 'recipes/:id', component: RecipeDetail },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        { provide: RECIPE_API, useValue: api },
        { provide: BOOK_API, useValue: bookApi },
        { provide: USER_API, useValue: { getUserById: async () => undefined } },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: signal(true),
            isLoading: signal(false),
            userId,
            sessionGeneration,
            waitForReady: vi.fn(() => Promise.resolve()),
            login: vi.fn(() => Promise.resolve()),
            logout: () => Promise.resolve(),
            onLogout: vi.fn(() => () => undefined),
            getCachedToken: () => null,
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(async () => {
    try {
      TestBed.inject(ToastService).dismiss();
    } catch {
      // Keep teardown safe for tests that fail before configuring the injector.
    }
    await TestBed.resetTestingModule();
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

  async function renderResourceError(route: string): Promise<RouterTestingHarness> {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(route, RecipeDetail);
    await harness.fixture.whenStable();
    await wait(50);
    harness.fixture.detectChanges();
    return harness;
  }

  it('renders title, ingredients, and steps', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Forest Toast');
    expect(el.textContent).toContain('Mushrooms');
    expect(el.textContent).toContain('Toast the bread.');
    expect(el.querySelector('[data-test="recipe-detail-heading"]')).toBe(document.activeElement);
  });

  it('starts with no open touch actions target', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;

    expect(component.touchActionsTarget()).toBeNull();
  });

  it('opens, switches, toggles, and explicitly closes touch actions', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const ingredient = { part: 'ingredient' as const, index: 0 };
    const step = { part: 'step' as const, index: 1 };

    component.toggleTouchActions(ingredient);
    expect(component.touchActionsTarget()).toEqual(ingredient);

    component.toggleTouchActions(step);
    expect(component.touchActionsTarget()).toEqual(step);

    component.toggleTouchActions(step);
    expect(component.touchActionsTarget()).toBeNull();

    component.toggleTouchActions(ingredient);
    component.closeTouchActions({ restoreFocus: false });
    expect(component.touchActionsTarget()).toBeNull();
  });

  it('restores disclosure focus after the rendered trigger settles', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const host = harness.routeDebugElement?.nativeElement as HTMLElement;
    const trigger = host.querySelector(
      '[data-test="ingredient-touch-actions"]',
    ) as HTMLButtonElement;

    component.toggleTouchActions({ part: 'ingredient', index: 0 });
    component.closeTouchActions();

    expect(document.activeElement).not.toBe(trigger);
    await settleDisclosureFocus();
    expect(document.activeElement).toBe(trigger);
  });

  it('renders accessible mounted touch disclosures for every owner row', async () => {
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    const ingredientRows = el.querySelectorAll('ul > li');
    const stepRows = el.querySelectorAll('ol > li');

    expect(ingredientRows).toHaveLength(2);
    expect(stepRows).toHaveLength(2);

    for (const [index, row] of [...ingredientRows].entries()) {
      const trigger = row.querySelector('[data-test="ingredient-touch-actions"]');
      const panel = row.querySelector('[data-test="ingredient-touch-panel"]');
      expect(row.querySelectorAll('[data-test="ingredient-touch-actions"]')).toHaveLength(1);
      expect(row.querySelectorAll('[data-test="ingredient-touch-panel"]')).toHaveLength(1);
      expect(trigger?.getAttribute('aria-expanded')).toBe('false');
      expect(trigger?.getAttribute('aria-controls')).toBe(`ingredient-touch-panel-${index}`);
      expect(trigger?.getAttribute('aria-label')).toBe(`Actions for ingredient ${index + 1}`);
      expect(trigger?.getAttribute('title')).toBe(`Actions for ingredient ${index + 1}`);
      expect(panel?.getAttribute('role')).toBe('group');
      expect(panel?.getAttribute('aria-label')).toBe(`Actions for ingredient ${index + 1}`);
      expect(panel?.hasAttribute('hidden')).toBe(true);
      expect(panel?.hasAttribute('inert')).toBe(true);
    }

    for (const [index, row] of [...stepRows].entries()) {
      const trigger = row.querySelector('[data-test="step-touch-actions"]');
      const panel = row.querySelector('[data-test="step-touch-panel"]');
      expect(row.querySelectorAll('[data-test="step-touch-actions"]')).toHaveLength(1);
      expect(row.querySelectorAll('[data-test="step-touch-panel"]')).toHaveLength(1);
      expect(trigger?.getAttribute('aria-expanded')).toBe('false');
      expect(trigger?.getAttribute('aria-controls')).toBe(`step-touch-panel-${index}`);
      expect(trigger?.getAttribute('aria-label')).toBe(`Actions for step ${index + 1}`);
      expect(trigger?.getAttribute('title')).toBe(`Actions for step ${index + 1}`);
      expect(panel?.getAttribute('role')).toBe('group');
      expect(panel?.getAttribute('aria-label')).toBe(`Actions for step ${index + 1}`);
      expect(panel?.hasAttribute('hidden')).toBe(true);
      expect(panel?.hasAttribute('inert')).toBe(true);
    }

    const trigger = el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;
    const panel = el.querySelector('[data-test="ingredient-touch-panel"]') as HTMLElement;
    trigger.click();
    await harness.fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hasAttribute('hidden')).toBe(false);
    expect(panel.hasAttribute('inert')).toBe(false);
    expect(panel.style.top).not.toBe('');
    expect(panel.style.left).not.toBe('');
  });

  it('clears disclosure state when the route or ownership changes', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;

    component.toggleTouchActions({ part: 'step', index: 0 });
    await harness.navigateByUrl('/recipes/8', RecipeDetail);
    await harness.fixture.whenStable();
    expect(component.touchActionsTarget()).toBeNull();

    component.toggleTouchActions({ part: 'ingredient', index: 0 });
    userId.set(OTHER_ID);
    await harness.fixture.whenStable();
    expect(component.touchActionsTarget()).toBeNull();
  });

  it('does not restore move focus after ownership is lost during the save', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const sentinel = document.createElement('button');
    (harness.routeDebugElement?.nativeElement as HTMLElement).append(sentinel);

    void component.onIngredientMoveUp(1);
    await wait(50);
    userId.set(OTHER_ID);
    await harness.fixture.whenStable();
    sentinel.focus();
    resolveSave(baseRecipe({ ingredients: baseRecipe().ingredients?.slice().reverse() }));
    await wait(50);

    expect(document.activeElement).toBe(sentinel);
  });

  it('returns focus to a surviving trigger after a rejected reorder', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('reorder failed'));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;

    await component.onIngredientMoveUp(1);
    await wait(50);
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    await wait(50);

    expect(document.activeElement).toBe(
      el.querySelectorAll('[data-test="ingredient-touch-actions"]')[1],
    );
  });

  it('returns focus to a surviving trigger when an add action cannot flush another editor', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('flush failed'));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;

    await component.startEditing('title');
    await harness.fixture.whenStable();
    component.editModel.update((model) => ({ ...model, title: 'Unsaved title' }));
    component.onFieldChange('title');
    await component.onIngredientAdd();
    await wait(50);
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    await wait(50);

    expect(component.editingPart()).toBe('title');
    expect(document.activeElement).toBe(
      el.querySelectorAll('[data-test="ingredient-touch-actions"]')[1],
    );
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
    expect(el.querySelectorAll('[data-test="edit-ingredient"]')).toHaveLength(2);
    // Ingredients and steps use one click-to-edit trigger per row (the block Edit buttons are gone).
    expect(el.querySelectorAll('[data-test="edit-step"]')).toHaveLength(2);
    expect(el.querySelector('[data-test="add-step"]')).not.toBeNull();
  });

  it('renders the owner-only delete action with reserved geometry and accessible state', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('[data-test="delete-recipe"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('Delete “Forest Toast”');
    expect(button.classList).toContain('min-h-11');
    expect(button.querySelector('svg[lucideTrash2]')).not.toBeNull();

    userId.set(OTHER_ID);
    await fixture.whenStable();
    expect(el.querySelector('[data-test="delete-recipe"]')).toBeNull();
  });

  it('renders a PENDING_DELETE recipe as non-editable and never exposes delete controls', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ status: 'PENDING_DELETE' }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('This recipe is being removed.');
    expect(el.querySelector('[data-test="delete-recipe"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-title"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-step"]')).toBeNull();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('flushes the complete PATCH queue before DELETE and keeps Undo after detail destruction', async () => {
    let resolvePatch!: (recipe: Recipe) => void;
    const order: string[] = [];
    api.updateRecipe.mockImplementationOnce(() => {
      order.push('PATCH');
      return new Promise<Recipe>((resolve) => (resolvePatch = resolve));
    });
    api.deleteRecipe.mockImplementationOnce(async () => {
      order.push('DELETE');
      return baseRecipe({ status: 'PENDING_DELETE' });
    });
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditing('title');
    component.editModel.update((model) => ({ ...model, title: 'Queued title' }));
    component.onFieldChange('title');
    const deletion = component.deleteRecipe();
    await wait(50);
    expect(order).toEqual(['PATCH']);
    expect(api.deleteRecipe).not.toHaveBeenCalled();

    resolvePatch(baseRecipe({ title: 'Queued title' }));
    await deletion;
    await harness.fixture.whenStable();
    expect(order).toEqual(['PATCH', 'DELETE']);
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(RecipeList);

    const toast = TestBed.inject(ToastService);
    expect(toast.state()?.kind).toBe('visible');
    toast.runAction();
    await vi.waitFor(() => expect(api.undoDeleteRecipe).toHaveBeenCalledWith('7'));
  });

  it('flushes an active ingredient draft PATCH before DELETE', async () => {
    const order: string[] = [];
    api.updateRecipe.mockImplementationOnce(async (id, patch) => {
      order.push(`PATCH:${JSON.stringify(patch)}`);
      return baseRecipe({ ingredients: plainIngredients(patch) });
    });
    api.deleteRecipe.mockImplementationOnce(async () => {
      order.push('DELETE');
      return baseRecipe({ status: 'PENDING_DELETE' });
    });
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditingIngredient(0);
    component.editModel.update((model) => ({
      ...model,
      ingredients: model.ingredients.map((ingredient, index) =>
        index === 0 ? { ...ingredient, name: 'Roasted mushrooms' } : ingredient,
      ),
    }));
    component.onIngredientInput();
    await component.deleteRecipe();
    expect(order).toEqual([
      'PATCH:{"ingredients":[{"name":"Roasted mushrooms","quantity":200,"unit":"g"},{"name":"Bread","quantity":2,"unit":"cup"}]}',
      'DELETE',
    ]);
  });

  it('does not DELETE when flushing a pending PATCH fails', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('offline'));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditing('title');
    component.editModel.update((model) => ({ ...model, title: 'Never deleted' }));
    component.onFieldChange('title');
    await component.deleteRecipe();
    expect(api.deleteRecipe).not.toHaveBeenCalled();
    expect(component.saveStatus()).toBe('error');
    expect(component.isDeleting()).toBe(false);
  });

  it('shows pending state without navigating or showing Undo before DELETE succeeds', async () => {
    let resolveDelete!: (recipe: Recipe) => void;
    api.deleteRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveDelete = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const button = harness.fixture.nativeElement.querySelector(
      '[data-test="delete-recipe"]',
    ) as HTMLButtonElement;

    const deletion = component.deleteRecipe();
    await wait(50);
    harness.fixture.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/recipes/7');
    expect(TestBed.inject(ToastService).state()).toBeNull();
    expect(button.disabled).toBe(true);
    expect(
      harness.fixture.nativeElement.querySelector('[data-test="delete-pending"]'),
    ).not.toBeNull();
    await component.deleteRecipe();
    expect(api.deleteRecipe).toHaveBeenCalledTimes(1);

    resolveDelete(baseRecipe({ status: 'PENDING_DELETE' }));
    await deletion;
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(TestBed.inject(ToastService).state()?.kind).toBe('visible');
  });

  it('waits for multiple queued PATCHes and never starts one after DELETE', async () => {
    let resolveFirst!: (recipe: Recipe) => void;
    let resolveSecond!: (recipe: Recipe) => void;
    const order: string[] = [];
    api.updateRecipe
      .mockImplementationOnce(
        () =>
          new Promise<Recipe>((resolve) => {
            order.push('PATCH 1');
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Recipe>((resolve) => {
            order.push('PATCH 2');
            resolveSecond = resolve;
          }),
      );
    api.deleteRecipe.mockImplementationOnce(async () => {
      order.push('DELETE');
      return baseRecipe({ status: 'PENDING_DELETE' });
    });
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditing('title');
    component.editModel.update((model) => ({ ...model, title: 'First patch' }));
    component.onFieldChange('title');
    await wait(900);
    component.editModel.update((model) => ({ ...model, title: 'Second patch' }));
    component.onFieldChange('title');
    await wait(900);
    expect(order).toEqual(['PATCH 1']);

    const deletion = component.deleteRecipe();
    await wait(50);
    expect(order).toEqual(['PATCH 1']);
    resolveFirst(baseRecipe({ title: 'First patch' }));
    await wait(50);
    expect(order).toEqual(['PATCH 1', 'PATCH 2']);
    expect(api.deleteRecipe).not.toHaveBeenCalled();
    resolveSecond(baseRecipe({ title: 'Second patch' }));
    await deletion;
    expect(order).toEqual(['PATCH 1', 'PATCH 2', 'DELETE']);
    expect(order.slice(order.indexOf('DELETE') + 1)).toEqual([]);
    await harness.fixture.whenStable();
  });

  it('does not start a queued PATCH after logout', async () => {
    let resolveFirst!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveFirst = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;

    await component.startEditing('title');
    component.editModel.update((model) => ({ ...model, title: 'First patch' }));
    component.onFieldChange('title');
    await wait(900);
    component.editModel.update((model) => ({ ...model, title: 'Second patch' }));
    component.onFieldChange('title');
    await wait(900);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);

    userId.set(null);
    (TestBed.inject(AuthService).isAuthenticated as ReturnType<typeof signal>).set(false);
    sessionGeneration.set(2);
    resolveFirst(baseRecipe({ title: 'First patch' }));
    await wait(50);
    await harness.fixture.whenStable();

    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
  });

  it('keeps an invalid active draft visible and exposes the save error instead of deleting', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditingIngredient(0);
    component.editModel.update((model) => ({
      ...model,
      ingredients: model.ingredients.map((ingredient, index) =>
        index === 0 ? { ...ingredient, name: '   ' } : ingredient,
      ),
    }));
    component.onIngredientInput();
    await component.deleteRecipe();
    harness.fixture.detectChanges();

    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(api.deleteRecipe).not.toHaveBeenCalled();
    expect(component.editingIngredientIndex()).toBe(0);
    expect(harness.fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    expect(harness.fixture.nativeElement.textContent).toContain('Enter an ingredient name.');
  });

  it('treats DELETE 404 as unavailable without registering Undo', async () => {
    api.deleteRecipe.mockRejectedValueOnce(new ApiErrorResponse(404, { error: 'missing' }));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.deleteRecipe();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(TestBed.inject(ToastService).state()).toBeNull();
    expect(TestBed.inject(ToastService).runAction()).toBeUndefined();
  });

  it('re-enables the delete action after a retryable failure and recovers on retry', async () => {
    api.deleteRecipe.mockRejectedValueOnce(new Error('offline'));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.deleteRecipe();
    harness.fixture.detectChanges();
    expect(component.deleteError()).toBe("Couldn't delete the recipe. Try again.");
    expect(
      (
        harness.fixture.nativeElement.querySelector(
          '[data-test="delete-recipe"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(TestBed.inject(ToastService).state()).toBeNull();

    api.deleteRecipe.mockResolvedValueOnce(baseRecipe({ status: 'PENDING_DELETE' }));
    await component.deleteRecipe();
    await harness.fixture.whenStable();
    expect(api.deleteRecipe).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(TestBed.inject(ToastService).state()?.kind).toBe('visible');
  });

  it('does not continue a delete after logout', async () => {
    let resolveDelete!: (recipe: Recipe) => void;
    api.deleteRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveDelete = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const deletion = component.deleteRecipe();
    await wait(50);
    userId.set(null);
    (TestBed.inject(AuthService).isAuthenticated as ReturnType<typeof signal>).set(false);
    resolveDelete(baseRecipe({ status: 'PENDING_DELETE' }));
    await deletion;
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/recipes/7');
    expect(TestBed.inject(ToastService).state()).toBeNull();
  });

  it('does not navigate from a stale detail continuation after route replacement', async () => {
    let resolveDelete!: (recipe: Recipe) => void;
    api.deleteRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveDelete = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const deletion = component.deleteRecipe();
    await wait(50);
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    resolveDelete(baseRecipe({ status: 'PENDING_DELETE' }));
    await deletion;
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/recipes/999');
    expect(harness.fixture.nativeElement.textContent).toContain("isn't in the pantry");
    expect(TestBed.inject(ToastService).state()?.kind).toBe('visible');
  });

  it('exposes per-row ingredient controls only to the recipe owner', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-test="edit-ingredient"]')).toHaveLength(2);
    expect(el.querySelector('[data-test="edit-ingredients"]')).toBeNull();
    expect(el.querySelector('[data-test="done-ingredients"]')).toBeNull();
    expect(el.querySelector('[data-test="add-ingredient"]')).not.toBeNull();

    userId.set(OTHER_ID);
    await fixture.whenStable();
    expect(el.querySelector('[data-test="edit-ingredient"]')).toBeNull();
    expect(el.querySelector('[data-test="ingredient-move-up"]')).toBeNull();
    expect(el.querySelector('[data-test="ingredient-move-down"]')).toBeNull();
    expect(el.querySelector('[data-test="remove-ingredient"]')).toBeNull();
    expect(el.querySelector('[data-test="add-ingredient"]')).toBeNull();
  });

  it('keeps a whitespace-only ingredient draft open without PATCHing', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditingIngredient(0);
    component.editModel.update((model) => ({
      ...model,
      ingredients: model.ingredients.map((ingredient, index) =>
        index === 0 ? { ...ingredient, name: '   ' } : ingredient,
      ),
    }));
    component.onIngredientInput();
    await wait(900);
    await harness.fixture.whenStable().catch(() => undefined);

    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(component.editingIngredientIndex()).toBe(0);
    expect(component.recipeForm.ingredients[0].name().errors()).toContainEqual(
      expect.objectContaining({
        kind: 'ingredientName',
        message: 'Enter an ingredient name.',
      }),
    );
  });

  it('does not switch away from an invalid ingredient draft during a flush', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditingIngredient(0);
    component.editModel.update((model) => ({
      ...model,
      ingredients: model.ingredients.map((ingredient, index) =>
        index === 0 ? { ...ingredient, name: '\t ' } : ingredient,
      ),
    }));
    component.onIngredientInput();

    await component.startEditing('title');

    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(component.editingIngredientIndex()).toBe(0);
    expect(component.editingPart()).toBeNull();
  });

  it('keeps rapid ingredient editor and add calls to one active editor', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;

    await Promise.all([component.startEditingIngredient(0), component.startEditingIngredient(1)]);
    expect(component.editingIngredientIndex()).toBe(0);
    expect(component.editingPart()).toBeNull();
    expect(component.editingStepIndex()).toBeNull();

    component.cancelEditingIngredient();
    await Promise.all([component.onIngredientAdd(), component.onIngredientAdd()]);
    expect(component.editingIngredientIndex()).toBe(2);
    expect(component.editingPart()).toBeNull();
    expect(component.editModel().ingredients).toHaveLength(3);
    await wait(50);
  });

  it('rejects a concurrent ingredient structural mutation after the first save starts', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;

    await Promise.all([component.onIngredientMoveUp(1), component.onIngredientMoveDown(0)]);
    await wait(50);

    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', {
      ingredients: [
        { name: 'Bread', quantity: 2, unit: 'cup' },
        { name: 'Mushrooms', quantity: 200, unit: 'g' },
      ],
    });
  });

  it('hides edit affordances for non-owners and never PATCHes', async () => {
    userId.set(OTHER_ID);
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-title"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-portion"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-ingredient"]')).toBeNull();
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
    (el.querySelector('[data-test="add-ingredient"]') as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    // The new row starts empty; ingredient auto-save validates the active row and
    // skips the PATCH while it is invalid. Enter a real name before the debounce
    // fires; rows are removed only through an explicit remove action.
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
    // Settle the focus-into-editor timer before removing a row: jsdom's click()
    // does not move focus, so the focused row input stays attached through the
    // removal. Without this settle, Angular's NG01904 orphan-field guard is
    // triggered on blur (angular/angular#66711); real-browser click latency
    // makes this ordering natural, the spec just has to await it.
    await wait(50);
    const rows = el.querySelectorAll('[data-test="ingredient-row"]');
    (el.querySelectorAll('[data-test="remove-ingredient"]')[1] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    const patch = api.updateRecipe.mock.calls[0][1] as { ingredients: Recipe['ingredients'] };
    expect(patch.ingredients).toHaveLength(1);
    expect(patch.ingredients[0].name).toBe('Mushrooms');
  });

  it('keeps the edited ingredient row open while sibling rows stay in view mode', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    const nameInput = el.querySelector(
      '[data-test="ingredient-row"] [data-test="ingredient-name"]',
    ) as HTMLInputElement;
    nameInput.value = 'Porcini';
    nameInput.dispatchEvent(new Event('input'));
    await wait(900);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-test="done-ingredients"]')).toBeNull();
    expect(el.querySelectorAll('[data-test="ingredient-row"]')).toHaveLength(1);
    expect(el.querySelectorAll('[data-test="edit-ingredient"]')).toHaveLength(1);
    expect(el.textContent).toContain('Bread');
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

  it('moves focus into the ingredient editor and back to the same row trigger on close', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement;
    trigger.click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    const nameInput = el.querySelector(
      '[data-test="ingredient-row"] [data-test="ingredient-name"]',
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(nameInput);
    (el.querySelector('[data-test="ingredient-name"]') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    await settleDisclosureFocus();
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-ingredient"]')[0]);
  });

  it('shows the load-error state when the initial fetch fails', async () => {
    api.getRecipeById.mockRejectedValueOnce(new Error('network down'));
    const { fixture } = await renderResourceError('/recipes/7');
    expect(fixture.nativeElement.textContent).toContain("Couldn't load this recipe.");
  });

  it('shows the not-found state when the recipe fetch returns 404', async () => {
    api.getRecipeById.mockRejectedValueOnce(
      new ApiErrorResponse(404, { error: 'Recipe with id "999" not found' }),
    );
    const harness = await renderResourceError('/recipes/999');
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
    await renderResourceError('/recipes/999');
    await wait(50);
    expect(document.title).toBe('Recipe not found · LeafOak');
  });

  it('sets the document title to "Recipe unavailable" on a non-404 error', async () => {
    api.getRecipeById.mockRejectedValueOnce(new Error('network down'));
    await renderResourceError('/recipes/7');
    await wait(50);
    expect(document.title).toBe('Recipe unavailable · LeafOak');
  });

  it('redirects to login exactly once when the recipe fetch is unauthorized', async () => {
    const auth = TestBed.inject(AuthService);
    api.getRecipeById.mockRejectedValueOnce(
      new ApiErrorResponse(401, { error: 'Missing or invalid Cognito claims' }),
    );
    const { fixture } = await renderResourceError('/recipes/7');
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
    const harness = await renderResourceError('/recipes/7');
    // Non-vacuous: the first 401 must have triggered login exactly once.
    expect(vi.mocked(auth.login)).toHaveBeenCalledTimes(1);
    // Same-route param change reuses this component instance; the resource
    // re-runs and rejects again, and the loginRedirected guard (recipe-detail.ts:153)
    // must prevent a second authorize() while the redirect is in flight.
    await harness.navigateByUrl('/recipes/8', RecipeDetail);
    await wait(50);
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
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
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { title: 'Flushed' });
  });

  it('adds and focuses a new ingredient editor when the list is empty', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ ingredients: [] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="add-ingredient"]') as HTMLElement).click();
    fixture.detectChanges();
    await wait(50);
    fixture.detectChanges();
    expect(el.querySelector('[data-test="ingredient-name"]')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('[data-test="ingredient-name"]'));
  });

  it('edits ingredient name, quantity, and unit in one debounced full-array PATCH', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);

    const row = el.querySelector('[data-test="ingredient-row"]') as HTMLElement;
    const name = row.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    const quantity = row.querySelector('[data-test="ingredient-qty"]') as HTMLInputElement;
    const unit = row.querySelector('[data-test="ingredient-unit"]') as HTMLSelectElement;
    name.value = ' Porcini ';
    name.dispatchEvent(new Event('input'));
    quantity.value = '250';
    quantity.dispatchEvent(new Event('input'));
    unit.value = 'kg';
    unit.dispatchEvent(new Event('change', { bubbles: true }));
    unit.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await wait(900);
    await fixture.whenStable();

    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(plainIngredients(api.updateRecipe.mock.calls[0][1])).toEqual([
      { name: 'Porcini', quantity: 250, unit: 'kg' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
    ]);
  });

  it('collapses intermediate ingredient keystrokes into one PATCH', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'P';
    name.dispatchEvent(new Event('input'));
    await wait(400);
    name.value = 'Po';
    name.dispatchEvent(new Event('input'));
    await wait(400);
    name.value = 'Porcini';
    name.dispatchEvent(new Event('input'));
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(50);
    await fixture.whenStable();

    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(plainIngredients(api.updateRecipe.mock.calls[0][1])).toEqual([
      { name: 'Porcini', quantity: 200, unit: 'g' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
    ]);
  });

  it('closes an unchanged ingredient row on Enter without PATCHing', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[1] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = ' Bread ';
    name.dispatchEvent(new Event('input'));
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();

    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(el.querySelector('[data-test="ingredient-row"]')).toBeNull();
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-ingredient"]')[1]);
  });

  it('saves and closes a changed ingredient row on Enter', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Porcini';
    name.dispatchEvent(new Event('input'));
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);

    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-test="ingredient-row"]')).toBeNull();
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-ingredient"]')[0]);
  });

  it('cancels an ingredient draft on Esc and restores its original values', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const row = el.querySelector('[data-test="ingredient-row"]') as HTMLElement;
    const name = row.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    const quantity = row.querySelector('[data-test="ingredient-qty"]') as HTMLInputElement;
    const unit = row.querySelector('[data-test="ingredient-unit"]') as HTMLSelectElement;
    name.value = 'Discarded';
    name.dispatchEvent(new Event('input'));
    quantity.value = '99';
    quantity.dispatchEvent(new Event('input'));
    unit.value = 'kg';
    unit.dispatchEvent(new Event('change'));
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await wait(950);
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);

    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(el.querySelector('[data-test="ingredient-row"]')).toBeNull();
    expect(el.textContent).toContain('Mushrooms');
    expect(el.textContent).not.toContain('Discarded');
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="edit-ingredient"]')[0]);
  });

  it('keeps sibling ingredient rows and controls inert while one row is edited', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const triggerWrapper = el.querySelector('span[inert]') as HTMLElement;
    const siblingWrapper = triggerWrapper;
    const siblingTrigger = el.querySelector('[data-test="edit-ingredient"]');
    const rails = el.querySelectorAll('[data-test="remove-ingredient"]');

    expect(triggerWrapper).not.toBeNull();
    expect(siblingWrapper.getAttribute('inert')).toBe('');
    expect(siblingWrapper.getAttribute('tabindex')).toBe('-1');
    expect(siblingWrapper.getAttribute('aria-hidden')).toBe('true');
    expect(siblingTrigger).not.toBeNull();
    expect(rails).toHaveLength(1);
    rails.forEach((remove) => {
      const rail = (remove as HTMLElement).parentElement as HTMLElement;
      expect(rail.getAttribute('inert')).toBe('');
      expect(rail.getAttribute('tabindex')).toBe('-1');
      expect(rail.getAttribute('aria-hidden')).toBe('true');
    });

    (siblingTrigger as HTMLElement).click();
    (rails[0] as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('[data-test="ingredient-row"]')).not.toBeNull();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('labels the ingredient add action like the step add action', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="edit-ingredients"]')).toBeNull();
    expect(el.querySelector('[data-test="done-ingredients"]')).toBeNull();
    expect(el.querySelector('[data-test="add-ingredient"]')?.textContent?.trim()).toBe(
      '+ Add ingredient',
    );
    expect(el.querySelector('[data-test="add-ingredient"]')?.getAttribute('aria-label')).toBe(
      'Add ingredient',
    );
    expect(el.querySelector('[data-test="remove-ingredient"]')?.getAttribute('aria-label')).toBe(
      'Remove ingredient 1',
    );
    expect(
      el.querySelector('[data-test="ingredient-edit-icon"]')?.getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('offers every backend-supported ingredient unit', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-ingredient"]') as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(
      Array.from(el.querySelectorAll('[data-test="ingredient-unit"] option')).map(
        (option) => (option as HTMLOptionElement).value,
      ),
    ).toEqual(['g', 'kg', 'mg', 'cup', 'tsp', 'tbsp', 'u', 'l', 'ml']);
  });

  it('appends an ingredient and saves all three new-row fields after debounce', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="add-ingredient"]') as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const row = el.querySelector('[data-test="ingredient-row"]') as HTMLElement;
    const name = row.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    const quantity = row.querySelector('[data-test="ingredient-qty"]') as HTMLInputElement;
    const unit = row.querySelector('[data-test="ingredient-unit"]') as HTMLSelectElement;
    name.value = 'Porcini';
    name.dispatchEvent(new Event('input'));
    quantity.value = '3';
    quantity.dispatchEvent(new Event('input'));
    unit.value = 'tbsp';
    unit.dispatchEvent(new Event('change', { bubbles: true }));
    unit.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await wait(900);
    await fixture.whenStable();

    expect(plainIngredients(api.updateRecipe.mock.calls[0][1])).toEqual([
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
      { name: 'Porcini', quantity: 3, unit: 'tbsp' },
    ]);
  });

  it('ignores structural ingredient actions while a row editor is open', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    await component.startEditingIngredient(0);
    await component.onIngredientRemove(1);
    await component.onIngredientMoveDown(0);
    await component.onIngredientAdd();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(component.editingIngredientIndex()).toBe(0);
    expect(component.editModel().ingredients).toHaveLength(2);
    await harness.fixture.whenStable();
    expect(el.querySelector('[data-test="ingredient-row"]')).not.toBeNull();
  });

  it('removes an ingredient immediately, focuses a survivor, and disables last-row removal', async () => {
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({
        ingredients: [
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Oil', quantity: 1, unit: 'tbsp' },
        ],
      }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    await wait(50);
    const remove = el.querySelectorAll('[data-test="remove-ingredient"]')[2] as HTMLElement;
    remove.click();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledWith('7', {
      ingredients: [
        { name: 'Mushrooms', quantity: 200, unit: 'g' },
        { name: 'Bread', quantity: 2, unit: 'cup' },
      ],
    });
    expect(document.activeElement).toBe(
      el.querySelectorAll('[data-test="ingredient-touch-actions"]')[1],
    );

    (el.querySelectorAll('[data-test="remove-ingredient"]')[1] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      (el.querySelector('[data-test="remove-ingredient"]') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('moves ingredients up and down with immediate full-array PATCHes and boundary disables', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const ups = el.querySelectorAll('[data-test="ingredient-move-up"]');
    const downs = el.querySelectorAll('[data-test="ingredient-move-down"]');
    expect((ups[0] as HTMLButtonElement).disabled).toBe(true);
    expect((downs[1] as HTMLButtonElement).disabled).toBe(true);

    (ups[1] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenNthCalledWith(1, '7', {
      ingredients: [
        { name: 'Bread', quantity: 2, unit: 'cup' },
        { name: 'Mushrooms', quantity: 200, unit: 'g' },
      ],
    });
    (el.querySelectorAll('[data-test="ingredient-move-down"]')[0] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(2);
    expect(plainIngredients(api.updateRecipe.mock.calls[1][1])).toEqual([
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
    ]);
  });

  for (const invalid of [
    { label: 'empty name', ingredient: { name: '' } },
    { label: 'non-finite quantity', ingredient: { quantity: Number.NaN } },
    { label: 'zero quantity', ingredient: { quantity: 0 } },
    { label: 'negative quantity', ingredient: { quantity: -1 } },
    { label: 'invalid unit', ingredient: { unit: 'pinch' as Unit } },
  ]) {
    it(`keeps an ${invalid.label} draft open and never PATCHes`, async () => {
      const harness = await render();
      const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
      await component.startEditingIngredient(0);
      component.editModel.update((model) => ({
        ...model,
        ingredients: model.ingredients.map((ingredient, index) =>
          index === 0 ? { ...ingredient, ...invalid.ingredient } : ingredient,
        ),
      }));
      component.onIngredientInput();
      await wait(900);
      await harness.fixture.whenStable();
      harness.fixture.detectChanges();
      const field =
        'name' in invalid.ingredient
          ? '[data-test="ingredient-name"]'
          : 'unit' in invalid.ingredient
            ? '[data-test="ingredient-unit"]'
            : '[data-test="ingredient-qty"]';
      expect(api.updateRecipe).not.toHaveBeenCalled();
      expect(component.editingIngredientIndex()).toBe(0);
      expect(harness.fixture.nativeElement.querySelector(field)?.getAttribute('aria-invalid')).toBe(
        'true',
      );
    });
  }

  it('disables ingredient structural controls while the save is in flight', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="ingredient-move-up"]')[1] as HTMLElement).click();
    await wait(50);
    fixture.detectChanges();
    expect(
      Array.from(el.querySelectorAll('[data-test="ingredient-move-up"]')).every(
        (button) => (button as HTMLButtonElement).disabled,
      ),
    ).toBe(true);
    expect(
      Array.from(el.querySelectorAll('[data-test="ingredient-move-down"]')).every(
        (button) => (button as HTMLButtonElement).disabled,
      ),
    ).toBe(true);
    expect(
      Array.from(el.querySelectorAll('[data-test="remove-ingredient"]')).every(
        (button) => (button as HTMLButtonElement).disabled,
      ),
    ).toBe(true);
    resolveSave(
      baseRecipe({
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      }),
    );
    await wait(50);
    await fixture.whenStable();
  });

  it('serializes structural saves and uses the latest confirmed collection', async () => {
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({
        ingredients: [
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Oil', quantity: 1, unit: 'tbsp' },
        ],
      }),
    );
    let resolveFirst!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveFirst = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const first = component.onIngredientRemove(2);
    await wait(50);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    await component.onIngredientRemove(1);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    resolveFirst(
      baseRecipe({
        ingredients: [
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
          { name: 'Bread', quantity: 2, unit: 'cup' },
        ],
      }),
    );
    await first;
    await wait(50);
    await harness.fixture.whenStable();
    await component.onIngredientRemove(1);
    await wait(50);
    expect(api.updateRecipe).toHaveBeenCalledTimes(2);
    expect(plainIngredients(api.updateRecipe.mock.calls[1][1])).toEqual([
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
    ]);
  });

  it('recovers a later ingredient action from server state after a rejected structural save', async () => {
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({
        ingredients: [
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Oil', quantity: 1, unit: 'tbsp' },
        ],
      }),
    );
    let rejectFirst!: (error: unknown) => void;
    let resolveSecond!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((_resolve, reject) => (rejectFirst = reject)),
    );
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSecond = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const first = component.onIngredientRemove(2);
    await wait(50);
    rejectFirst(new Error('first save failed'));
    await first;
    await wait(50);
    expect(component.backendErrorPart()).toBe('ingredients');
    const second = component.onIngredientRemove(1);
    await wait(50);
    expect(api.updateRecipe).toHaveBeenCalledTimes(2);
    expect(component.backendErrorPart()).toBe('ingredients');
    expect(plainIngredients(api.updateRecipe.mock.calls[1][1])).toEqual([
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
      { name: 'Oil', quantity: 1, unit: 'tbsp' },
    ]);
    resolveSecond(
      baseRecipe({
        ingredients: [
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
          { name: 'Oil', quantity: 1, unit: 'tbsp' },
        ],
      }),
    );
    await second;
    expect(component.backendError()).toBeNull();
    expect(component.backendErrorPart()).toBeNull();
  });

  it('keeps a 400 ingredient draft open, scopes its banner, and clears it after success', async () => {
    api.updateRecipe.mockRejectedValueOnce(
      new ApiErrorResponse(400, { error: 'ingredient quantity is invalid' }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Porcini';
    name.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-test="ingredient-row"]')).not.toBeNull();
    expect(name.value).toBe('Porcini');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'ingredient quantity is invalid',
    );
    expect(el.querySelectorAll('[role="alert"]')).toHaveLength(1);

    (el.querySelector('[role="alert"] [aria-label="Dismiss error"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeNull();

    name.value = 'Porcini Again';
    name.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('preserves a draft and shows scoped Save failed state for a generic ingredient error', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('network down'));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Never Saved';
    name.dispatchEvent(new Event('input'));
    await wait(900);
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-test="ingredient-row"]')).not.toBeNull();
    expect((el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement).value).toBe(
      'Never Saved',
    );
    expect(el.textContent).toContain('Save failed');
    expect(el.querySelector('aside app-save-indicator')).not.toBeNull();
  });

  it('navigates away after a 404 ingredient PATCH', async () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    api.updateRecipe.mockRejectedValueOnce(
      new ApiErrorResponse(404, { error: 'Recipe with id "7" not found' }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="remove-ingredient"]') as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('This recipe no longer exists');
    expect(navigateSpy).toHaveBeenCalledWith(['/recipes']);
  });

  for (const [label, response, expected] of [
    ['empty response', { status: 'ACTIVE' }, ['Mushrooms']],
    ['unrelated response', { title: 'Updated elsewhere', status: 'ACTIVE' }, ['Mushrooms']],
    ['undefined ingredients response', { ingredients: undefined, status: 'ACTIVE' }, ['Mushrooms']],
    ['explicit empty ingredients response', { ingredients: [], status: 'ACTIVE' }, []],
  ] as const) {
    it(`preserves remove state with a partial ${label}`, async () => {
      api.updateRecipe.mockResolvedValueOnce(response as unknown as Recipe);
      const { fixture } = await render();
      const el = fixture.nativeElement as HTMLElement;
      (el.querySelectorAll('[data-test="remove-ingredient"]')[1] as HTMLElement).click();
      await wait(50);
      await fixture.whenStable();
      fixture.detectChanges();

      const names = Array.from(el.querySelectorAll('[data-test="edit-ingredient"]')).map((button) =>
        button.querySelector('span')?.textContent?.trim(),
      );
      expect(names).toEqual(expected);
    });
  }

  for (const [label, response, expected] of [
    ['empty response', { status: 'ACTIVE' }, ['Bread', 'Mushrooms']],
    [
      'unrelated response',
      { title: 'Updated elsewhere', status: 'ACTIVE' },
      ['Bread', 'Mushrooms'],
    ],
    [
      'undefined ingredients response',
      { ingredients: undefined, status: 'ACTIVE' },
      ['Bread', 'Mushrooms'],
    ],
    ['explicit empty ingredients response', { ingredients: [], status: 'ACTIVE' }, []],
  ] as const) {
    it(`merges ingredient PATCH responses with ${label} precedence`, async () => {
      api.updateRecipe.mockResolvedValueOnce(response as unknown as Recipe);
      const { fixture } = await render();
      const el = fixture.nativeElement as HTMLElement;
      (el.querySelectorAll('[data-test="ingredient-move-up"]')[1] as HTMLElement).click();
      await wait(50);
      await fixture.whenStable();
      fixture.detectChanges();

      const names = Array.from(el.querySelectorAll('[data-test="edit-ingredient"]')).map((button) =>
        button.querySelector('span')?.textContent?.trim(),
      );
      expect(names).toEqual(expected);
    });
  }

  it('rejects direct ingredient structural handlers while a save is in flight', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="ingredient-move-up"]')[1] as HTMLElement).click();
    await wait(50);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);

    await component.onIngredientMoveDown(0);
    await component.onIngredientRemove(1);
    await component.onIngredientAdd();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(component.editingIngredientIndex()).toBeNull();

    resolveSave(
      baseRecipe({
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      }),
    );
    await wait(50);
    await harness.fixture.whenStable();
  });

  it('rejects direct ingredient structural handlers during a title save', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditing('title');
    component.editModel.update((model) => ({ ...model, title: 'Saving title' }));
    component.finishEditing('title');
    await wait(50);

    expect(component.savingPart()).toBe('title');
    await component.onIngredientMoveDown(0);
    await component.onIngredientRemove(1);
    await component.onIngredientAdd();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(component.editingIngredientIndex()).toBeNull();

    resolveSave(baseRecipe({ title: 'Saving title' }));
    await wait(50);
    await harness.fixture.whenStable();
  });

  it('rejects direct ingredient structural handlers during a steps save', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.startEditingStep(0);
    component.editModel.update((model) => ({
      ...model,
      steps: ['Saving step.', ...model.steps.slice(1)],
    }));
    component.finishEditingStep();
    await wait(50);

    expect(component.savingPart()).toBe('steps');
    await component.onIngredientMoveDown(0);
    await component.onIngredientRemove(1);
    await component.onIngredientAdd();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(component.editingIngredientIndex()).toBeNull();

    resolveSave(baseRecipe({ steps: ['Saving step.', 'Add mushrooms.'] }));
    await wait(50);
    await harness.fixture.whenStable();
  });

  it('keeps an invalid draft from deleting a row until its X control is used', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    await component.startEditingIngredient(0);
    component.editModel.update((model) => ({
      ...model,
      ingredients: model.ingredients.map((ingredient, index) =>
        index === 0 ? { ...ingredient, name: '' } : ingredient,
      ),
    }));
    component.onIngredientInput();
    component.cancelEditingIngredient();
    await wait(50);
    await harness.fixture.whenStable();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(el.querySelectorAll('[data-test="edit-ingredient"]')).toHaveLength(2);

    (el.querySelectorAll('[data-test="remove-ingredient"]')[1] as HTMLElement).click();
    await wait(50);
    await harness.fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(plainIngredients(api.updateRecipe.mock.calls[0][1])).toEqual([
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
    ]);
  });

  it('disables the add-ingredient control while an ingredient save is in flight', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="ingredient-move-up"]')[1] as HTMLElement).click();
    await wait(50);
    const add = el.querySelector('[data-test="add-ingredient"]') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    add.click();
    await component.onIngredientAdd();
    expect(component.editingIngredientIndex()).toBeNull();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);

    resolveSave(
      baseRecipe({
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      }),
    );
    await wait(50);
    await harness.fixture.whenStable();
  });

  it('flushes an ingredient draft before opening the steps editor', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Flushed ingredient';
    name.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(plainIngredients(api.updateRecipe.mock.calls[0][1])).toEqual([
      { name: 'Flushed ingredient', quantity: 200, unit: 'g' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
    ]);
    expect(el.querySelector('[data-test="ingredient-row"]')).toBeNull();
    expect(el.querySelector('[data-test="step-content"]')).not.toBeNull();
  });

  it('flushes a step draft before opening an ingredient editor', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const step = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    step.value = 'Flushed step.';
    step.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledWith('7', {
      steps: ['Flushed step.', 'Add mushrooms.'],
    });
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(el.querySelector('[data-test="ingredient-row"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-test="step-content"]')).toHaveLength(0);
  });

  it('does not switch editors when an ingredient flush fails', async () => {
    api.updateRecipe.mockRejectedValueOnce(new ApiErrorResponse(400, { error: 'bad ingredient' }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Bad ingredient';
    name.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-test="ingredient-row"]')).not.toBeNull();
    expect(el.querySelector('[data-test="step-content"]')).toBeNull();
    expect(el.textContent).toContain('bad ingredient');
  });

  it('does not switch to an ingredient editor when a step flush fails', async () => {
    api.updateRecipe.mockRejectedValueOnce(new ApiErrorResponse(400, { error: 'bad step' }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-step"]')[0] as HTMLElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    await wait(50);
    const step = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    step.value = 'Bad step';
    step.dispatchEvent(new Event('input'));
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await wait(50);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-test="step-content"]')).not.toBeNull();
    expect(el.querySelector('[data-test="ingredient-row"]')).toBeNull();
    expect(el.textContent).toContain('bad step');
  });

  it('drops a pending ingredient debounce when the route changes', async () => {
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Stale ingredient';
    name.dispatchEvent(new Event('input'));
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    await wait(1100);
    expect(api.updateRecipe).not.toHaveBeenCalled();
    expect(harness.fixture.nativeElement.querySelector('[data-test="ingredient-row"]')).toBeNull();
  });

  it('ignores a stale in-flight ingredient response after same-component navigation', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Stale response';
    name.dispatchEvent(new Event('input'));
    await wait(900);
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    resolveSave(
      baseRecipe({ ingredients: [{ name: 'Stale response', quantity: 200, unit: 'g' }] }),
    );
    await wait(50);
    await harness.fixture.whenStable();

    expect(harness.fixture.nativeElement.textContent).toContain("isn't in the pantry");
    expect(harness.fixture.nativeElement.textContent).not.toContain('Stale response');
    expect(harness.fixture.nativeElement.querySelector('app-save-indicator')).toBeNull();
  });

  it('ignores a stale rejected ingredient save and isolates the new route state', async () => {
    let rejectSave!: (error: unknown) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((_resolve, reject) => (rejectSave = reject)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="edit-ingredient"]')[0] as HTMLElement).click();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    await wait(50);
    const name = el.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Stale rejected draft';
    name.dispatchEvent(new Event('input'));
    await wait(900);
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    rejectSave(new Error('stale failure'));
    await wait(50);
    await harness.fixture.whenStable();

    expect(component.editingPart()).toBeNull();
    expect(component.editingIngredientIndex()).toBeNull();
    expect(component.editingStepIndex()).toBeNull();
    expect(component.savingPart()).toBeNull();
    expect(component.backendError()).toBeNull();
    expect(harness.fixture.nativeElement.textContent).toContain("isn't in the pantry");
    expect(harness.fixture.nativeElement.textContent).not.toContain('Stale rejected draft');
  });

  it('clears ingredient editing state when ownership is lost', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    await component.startEditingIngredient(0);
    component.editModel.update((model) => ({
      ...model,
      ingredients: model.ingredients.map((ingredient, index) =>
        index === 0 ? { ...ingredient, name: 'Private draft' } : ingredient,
      ),
    }));
    userId.set(OTHER_ID);
    await harness.fixture.whenStable();
    expect(component.editingIngredientIndex()).toBeNull();
    expect(el.querySelector('[data-test="ingredient-row"]')).toBeNull();
    expect(el.querySelector('[data-test="edit-ingredient"]')).toBeNull();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('keeps ingredient card order and responsive placement independent of CSS', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const servings = el.querySelector('[data-test="edit-portion"]') as HTMLElement;
    const aside = el.querySelector('aside') as HTMLElement;
    const ingredientHeading = el.querySelector('#ingredients-heading') as HTMLElement;
    const stepsHeading = Array.from(el.querySelectorAll('h2')).find((heading) =>
      heading.textContent?.includes('Steps'),
    ) as HTMLElement;
    expect(servings.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(aside.compareDocumentPosition(stepsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
      0,
    );
    expect(aside).toBe(ingredientHeading.closest('aside'));
    expect(aside.classList).toContain('md:col-start-4');
    expect(aside.classList).toContain('md:col-span-2');
    expect(aside.classList).toContain('md:sticky');
    expect(aside.classList).toContain('md:top-24');
    const stepsSection = stepsHeading.closest('section') as HTMLElement;
    expect(stepsSection.classList).toContain('md:col-span-3');
    expect(stepsSection.classList).toContain('md:col-start-1');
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
    api.updateRecipe.mockResolvedValueOnce({ portion_number: 6, status: 'ACTIVE' } as Recipe);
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

  it('renders the saved title when the PATCH response omits the title', async () => {
    api.updateRecipe.mockResolvedValueOnce({ status: 'ACTIVE' } as Recipe);
    const harness = await render();
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-title"]') as HTMLElement).click();
    harness.fixture.detectChanges();
    const titleInput = document.getElementById('recipe-title') as HTMLInputElement;
    titleInput.value = 'Sourdough Forest Toast';
    titleInput.dispatchEvent(new Event('input'));
    await wait(900);
    await harness.fixture.whenStable();

    expect(el.textContent).toContain('Sourdough Forest Toast');
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    expect(component.recipeResource.value()?.title).toBe('Sourdough Forest Toast');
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
    // The servings trigger is the UPPER meta — it must precede the Ingredients card.
    const servings = el.querySelector('[data-test="edit-portion"]') as HTMLElement | null;
    const headings = Array.from(el.querySelectorAll('h2'));
    const ingredientHeading = headings.find((heading) =>
      heading.textContent?.includes('Ingredients'),
    ) as HTMLElement | undefined;
    const stepsHeading = headings.find((heading) => heading.textContent?.includes('Steps')) as
      HTMLElement | undefined;
    expect(servings).not.toBeNull();
    expect(servings?.textContent).toContain('2 servings');
    expect(ingredientHeading?.textContent).toContain('Ingredients');
    expect(stepsHeading?.textContent).toContain('Steps');
    const servingsTrigger = servings as HTMLElement;
    expect(
      servingsTrigger.compareDocumentPosition(ingredientHeading as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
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
      (stepsHeading as HTMLElement).compareDocumentPosition(counts as HTMLElement) &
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
    // The pencil follows the title/servings icon language on fine pointers and
    // stays hidden on coarse touch pointers, where it would look like a sticky hover.
    // jsdom returns an SVGAnimatedString object for SVG className (not a plain
    // string), so read the class attribute directly — the assertion is about the
    // classes the template assigns, not the DOM object shape.
    const iconClass = icon?.getAttribute('class') ?? '';
    expect(iconClass).toContain('recipe-edit-pencil');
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
    expect(document.activeElement).toBe(editor);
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
    const interimTriggers = el.querySelectorAll('[data-test="step-touch-actions"]');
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
    const triggers = el.querySelectorAll('[data-test="step-touch-actions"]');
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
    expect(document.activeElement).toBe(el.querySelectorAll('[data-test="step-touch-actions"]')[1]);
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

  it('keeps disclosure ownership and action access scoped to each row', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const ingredientRows = el.querySelectorAll('ul > li');
    const stepRows = el.querySelectorAll('[data-test="step-row"]');

    expect(el.querySelectorAll('[data-test="ingredient-touch-actions"]')).toHaveLength(2);
    expect(el.querySelectorAll('[data-test="step-touch-actions"]')).toHaveLength(2);
    for (const row of [...ingredientRows, ...stepRows]) {
      expect(row.querySelectorAll('[data-test$="touch-actions"]')).toHaveLength(1);
      expect(row.querySelectorAll('[data-test$="touch-panel"]')).toHaveLength(1);
    }

    userId.set(OTHER_ID);
    await fixture.whenStable();
    expect(el.querySelectorAll('[data-test="ingredient-touch-actions"]')).toHaveLength(0);
    expect(el.querySelectorAll('[data-test="step-touch-actions"]')).toHaveLength(0);
    expect(el.querySelectorAll('[data-test="ingredient-move-up"]')).toHaveLength(0);
    expect(el.querySelectorAll('[data-test="step-move-up"]')).toHaveLength(0);
    expect(el.querySelectorAll('[data-test="remove-ingredient"]')).toHaveLength(0);
    expect(el.querySelectorAll('[data-test="remove-step"]')).toHaveLength(0);
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  for (const kind of ['ingredient', 'step'] as const) {
    it(`opens, switches, toggles, and closes every ${kind} disclosure accessibly`, async () => {
      const { fixture } = await render();
      const el = fixture.nativeElement as HTMLElement;
      const triggerSelector = `[data-test="${kind}-touch-actions"]`;
      const panelSelector = `[data-test="${kind}-touch-panel"]`;
      const triggers = el.querySelectorAll(triggerSelector);
      const panels = el.querySelectorAll(panelSelector);

      expect(triggers).toHaveLength(2);
      expect(panels).toHaveLength(2);
      triggers.forEach((trigger, index) => {
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(trigger.getAttribute('aria-controls')).toBe(`${kind}-touch-panel-${index}`);
        expect(el.querySelector(`#${kind}-touch-panel-${index}`)).toBe(panels[index]);
      });

      (triggers[0] as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(triggers[0].getAttribute('aria-expanded')).toBe('true');
      expect(panels[0].hasAttribute('hidden')).toBe(false);
      expect(panels[0].hasAttribute('inert')).toBe(false);
      expect(panels[1].hasAttribute('hidden')).toBe(true);
      expect(panels[1].hasAttribute('inert')).toBe(true);

      (triggers[1] as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(triggers[0].getAttribute('aria-expanded')).toBe('false');
      expect(triggers[1].getAttribute('aria-expanded')).toBe('true');
      expect([...panels].filter((panel) => !panel.hasAttribute('hidden'))).toHaveLength(1);

      (triggers[1] as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(triggers[1].getAttribute('aria-expanded')).toBe('false');
      panels.forEach((panel) => {
        expect(panel.hasAttribute('hidden')).toBe(true);
        expect(panel.hasAttribute('inert')).toBe(true);
      });
    });
  }

  it('dismisses an open disclosure on Escape and restores the originating focus', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;
    const panel = el.querySelector('[data-test="ingredient-touch-panel"]') as HTMLElement;
    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    panel.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    await settleDisclosureFocus();

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(el.querySelectorAll('[data-test="ingredient-touch-panel"]')).toHaveLength(2);
    el.querySelectorAll('[data-test="ingredient-touch-panel"]').forEach((closed) => {
      expect(closed.hasAttribute('hidden')).toBe(true);
      expect(closed.hasAttribute('inert')).toBe(true);
    });
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('dismisses an open disclosure on outside activation and restores focus without saving', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="step-touch-actions"]') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await fixture.whenStable();
    await settleDisclosureFocus();

    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(api.updateRecipe).not.toHaveBeenCalled();
    outside.remove();
  });

  it('dismisses on scroll without stealing focus from the current page target', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    const sentinel = document.createElement('button');
    document.body.append(sentinel);
    sentinel.focus();

    const trigger = el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;
    trigger.click();
    await harness.fixture.whenStable();
    component.onTouchActionsScroll();
    await harness.fixture.whenStable();
    await wait(50);

    expect(component.touchActionsTarget()).toBeNull();
    expect(document.activeElement).toBe(sentinel);
    expectAllDisclosuresClosed(el);
    sentinel.remove();
  });

  it('invalidates disclosures when editing, routing, ownership, or a structural save begins', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const el = harness.fixture.nativeElement as HTMLElement;
    const trigger = () =>
      el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;

    trigger().click();
    await harness.fixture.whenStable();
    await component.startEditingStep(0);
    await harness.fixture.whenStable();
    expect(component.touchActionsTarget()).toBeNull();
    expectAllDisclosuresClosed(el);

    const stepEditor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    stepEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await harness.fixture.whenStable();
    trigger().click();
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    expect(component.touchActionsTarget()).toBeNull();
    expectAllDisclosuresClosed(el);

    await harness.navigateByUrl('/recipes/7', RecipeDetail);
    await harness.fixture.whenStable();
    trigger().click();
    userId.set(OTHER_ID);
    await harness.fixture.whenStable();
    expect(component.touchActionsTarget()).toBeNull();
    expectAllDisclosuresClosed(el);

    userId.set(OWNER_ID);
    await harness.fixture.whenStable();
    trigger().click();
    (
      el
        .querySelectorAll('[data-test="ingredient-touch-panel"]')[0]
        .querySelector('button[aria-label*="down"]') as HTMLButtonElement
    ).click();
    await harness.fixture.whenStable();
    expect(component.touchActionsTarget()).toBeNull();
    expectAllDisclosuresClosed(el);
  });

  for (const action of [
    {
      kind: 'ingredient' as const,
      row: 1,
      label: 'Move ingredient 2 up',
      method: 'onIngredientMoveUp' as const,
      payload: {
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      },
    },
    {
      kind: 'ingredient' as const,
      row: 0,
      label: 'Move ingredient 1 down',
      method: 'onIngredientMoveDown' as const,
      payload: {
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      },
    },
    {
      kind: 'ingredient' as const,
      row: 1,
      label: 'Remove ingredient 2',
      method: 'onIngredientRemove' as const,
      payload: { ingredients: [{ name: 'Mushrooms', quantity: 200, unit: 'g' }] },
    },
    {
      kind: 'step' as const,
      row: 1,
      label: 'Move step 2 up',
      method: 'onStepMoveUp' as const,
      payload: { steps: ['Add mushrooms.', 'Toast the bread.'] },
    },
    {
      kind: 'step' as const,
      row: 0,
      label: 'Move step 1 down',
      method: 'onStepMoveDown' as const,
      payload: { steps: ['Add mushrooms.', 'Toast the bread.'] },
    },
    {
      kind: 'step' as const,
      row: 1,
      label: 'Remove step 2',
      method: 'onStepRemove' as const,
      payload: { steps: ['Toast the bread.'] },
    },
  ]) {
    it(`invokes the touch ${action.label} handler once with the exact PATCH`, async () => {
      const harness = await render();
      const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
      const handler = vi.spyOn(component, action.method);
      const { fixture } = harness;
      const el = fixture.nativeElement as HTMLElement;
      const rowSelector = action.kind === 'ingredient' ? 'ul > li' : '[data-test="step-row"]';
      const row = el.querySelectorAll(rowSelector)[action.row] as HTMLElement;
      (
        row.querySelector(`[data-test="${action.kind}-touch-actions"]`) as HTMLButtonElement
      ).click();
      await fixture.whenStable();
      const button = el.querySelector(
        `[data-test="${action.kind}-touch-panel"] button[aria-label="${action.label}"]`,
      ) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      button.click();
      await wait(50);
      await fixture.whenStable();
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(action.row);
      expect(api.updateRecipe).toHaveBeenCalledTimes(1);
      expect(api.updateRecipe).toHaveBeenCalledWith('7', action.payload);
    });
  }

  it('does not invoke disabled touch actions or create duplicate PATCHes', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;
    trigger.click();
    await fixture.whenStable();
    const disabled = el.querySelector(
      '[data-test="ingredient-touch-panel"] button[aria-label="Move ingredient 1 up"]',
    ) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    disabled.click();
    await fixture.whenStable();
    expect(api.updateRecipe).not.toHaveBeenCalled();

    const stepTrigger = el.querySelector('[data-test="step-touch-actions"]') as HTMLButtonElement;
    stepTrigger.click();
    await fixture.whenStable();
    const stepDisabled = el.querySelector(
      '[data-test="step-touch-panel"] button[aria-label="Move step 1 up"]',
    ) as HTMLButtonElement;
    stepDisabled.click();
    await fixture.whenStable();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('preserves the desktop rail capability contract and 44px action targets', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    for (const row of [
      ...el.querySelectorAll('ul > li'),
      ...el.querySelectorAll('[data-test="step-row"]'),
    ]) {
      const desktop = row.querySelector('.recipe-desktop-actions') as HTMLElement;
      const touch = row.querySelector('.recipe-touch-actions-trigger') as HTMLElement;
      expect(desktop.className).toContain('recipe-desktop-actions');
      expect(touch.className).toContain('recipe-touch-actions-trigger');
      expect(desktop.className).not.toContain('pointer-coarse');
      expect(touch.className).not.toContain('pointer-coarse');
      desktop.querySelectorAll('button').forEach((button) => {
        expect(button.className).toContain('min-h-11');
        expect(button.className).toContain('min-w-11');
      });
      const panel = row.querySelector('.recipe-touch-actions-panel') as HTMLElement;
      panel.querySelectorAll('button').forEach((button) => {
        expect(button.className).toContain('min-h-11');
        expect(button.className).toContain('min-w-11');
      });
    }
    expect(el.querySelector('ul > li .recipe-desktop-actions')?.className).toContain(
      'lg:col-start-2',
    );
    expect(el.querySelector('[data-test="step-row"] .recipe-desktop-actions')?.className).toContain(
      'sm:col-start-3',
    );
  });

  function expectAllDisclosuresClosed(el: HTMLElement): void {
    el.querySelectorAll(
      '[data-test="ingredient-touch-actions"], [data-test="step-touch-actions"]',
    ).forEach((trigger) => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
    el.querySelectorAll(
      '[data-test="ingredient-touch-panel"], [data-test="step-touch-panel"]',
    ).forEach((panel) => {
      expect(panel.hasAttribute('hidden')).toBe(true);
      expect(panel.hasAttribute('inert')).toBe(true);
      expect(panel.contains(document.activeElement)).toBe(false);
    });
    expect(document.activeElement?.closest('[data-test$="touch-panel"]')).toBeNull();
  }

  for (const action of [
    {
      kind: 'ingredient' as const,
      row: 1,
      label: 'Move ingredient 2 up',
      focusIndex: 1,
      payload: {
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      },
    },
    {
      kind: 'ingredient' as const,
      row: 1,
      label: 'Remove ingredient 2',
      focusIndex: 0,
      payload: { ingredients: [{ name: 'Mushrooms', quantity: 200, unit: 'g' }] },
    },
    {
      kind: 'step' as const,
      row: 1,
      label: 'Move step 2 up',
      focusIndex: 1,
      payload: { steps: ['Add mushrooms.', 'Toast the bread.'] },
    },
    {
      kind: 'step' as const,
      row: 1,
      label: 'Remove step 2',
      focusIndex: 0,
      payload: { steps: ['Toast the bread.'] },
    },
  ]) {
    it(`focuses the correct surviving ${action.kind} trigger after touch ${action.label}`, async () => {
      const { fixture } = await render();
      const el = fixture.nativeElement as HTMLElement;
      const rows = el.querySelectorAll(
        action.kind === 'ingredient' ? 'ul > li' : '[data-test="step-row"]',
      );
      const row = rows[action.row] as HTMLElement;
      const trigger = row.querySelector(
        `[data-test="${action.kind}-touch-actions"]`,
      ) as HTMLButtonElement;
      trigger.focus();
      trigger.click();
      await fixture.whenStable();
      const actionButton = row.querySelector(
        `[data-test="${action.kind}-touch-panel"] button[aria-label="${action.label}"]`,
      ) as HTMLButtonElement;
      actionButton.click();
      await wait(50);
      await fixture.whenStable();
      await settleDisclosureFocus();

      expect(api.updateRecipe).toHaveBeenCalledTimes(1);
      expect(api.updateRecipe).toHaveBeenCalledWith('7', action.payload);
      const triggers = el.querySelectorAll(`[data-test="${action.kind}-touch-actions"]`);
      expect(document.activeElement).toBe(
        triggers[action.focusIndex] ?? triggers[triggers.length - 1],
      );
      expectAllDisclosuresClosed(el);
    });
  }

  it('focuses the same-index ingredient trigger after a touch add is saved', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="add-ingredient"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    const row = el.querySelector('[data-test="ingredient-row"]') as HTMLElement;
    const name = row.querySelector('[data-test="ingredient-name"]') as HTMLInputElement;
    name.value = 'Porcini';
    name.dispatchEvent(new Event('input'));
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(50);
    await fixture.whenStable();
    await settleDisclosureFocus();

    expect(plainIngredients(api.updateRecipe.mock.calls[0][1])).toEqual([
      { name: 'Mushrooms', quantity: 200, unit: 'g' },
      { name: 'Bread', quantity: 2, unit: 'cup' },
      { name: 'Porcini', quantity: 1, unit: 'g' },
    ]);
    expect(document.activeElement).toBe(
      el.querySelectorAll('[data-test="ingredient-touch-actions"]')[2],
    );
    expectAllDisclosuresClosed(el);
  });

  it('focuses the Add button when a saved step removal leaves no trigger', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: ['Only step.'] }));
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="edit-step"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await wait(50);
    await fixture.whenStable();
    const editor = el.querySelector('[data-test="step-content"]') as HTMLTextAreaElement;
    editor.value = '';
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
    await wait(50);
    await settleDisclosureFocus();
    expect(api.updateRecipe).toHaveBeenCalledWith('7', { steps: [] });
    expect(document.activeElement).toBe(el.querySelector('[data-test="add-step"]'));
    expectAllDisclosuresClosed(el);
  });

  it('observes a rejected touch remove and restores focus while preserving the failure state', async () => {
    api.updateRecipe.mockRejectedValueOnce(new Error('touch remove failed'));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const removeSpy = vi.spyOn(component, 'onIngredientRemove');
    const el = harness.fixture.nativeElement as HTMLElement;
    const row = el.querySelectorAll('ul > li')[1] as HTMLElement;
    const trigger = row.querySelector(
      '[data-test="ingredient-touch-actions"]',
    ) as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await harness.fixture.whenStable();
    (
      row.querySelector(
        '[data-test="ingredient-touch-panel"] button[aria-label="Remove ingredient 2"]',
      ) as HTMLButtonElement
    ).click();
    await wait(50);
    await harness.fixture.whenStable();
    await settleDisclosureFocus();

    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith(1);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    expect(component.backendErrorPart()).toBe('ingredients');
    expect(el.textContent).toContain('Save failed');
    expect(document.activeElement).toBe(
      el.querySelectorAll('[data-test="ingredient-touch-actions"]')[0],
    );
    expectAllDisclosuresClosed(el);
  });

  it('proves Escape and outside dismissal never invoke touch mutation handlers', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const moveUpSpy = vi.spyOn(component, 'onIngredientMoveUp');
    const removeSpy = vi.spyOn(component, 'onIngredientRemove');
    const el = harness.fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await harness.fixture.whenStable();
    (el.querySelector('[data-test="ingredient-touch-panel"]') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await harness.fixture.whenStable();
    await settleDisclosureFocus();
    expect(moveUpSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();

    trigger.click();
    await harness.fixture.whenStable();
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await harness.fixture.whenStable();
    await settleDisclosureFocus();
    expect(moveUpSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
    expect(api.updateRecipe).not.toHaveBeenCalled();
    outside.remove();
  });

  for (const order of [
    ['ingredient-touch-actions', 'step-touch-actions'],
    ['step-touch-actions', 'ingredient-touch-actions'],
  ] as const) {
    it(`keeps ingredient and step disclosures mutually exclusive (${order[0]} then ${order[1]})`, async () => {
      const { fixture } = await render();
      const el = fixture.nativeElement as HTMLElement;
      const first = el.querySelector(`[data-test="${order[0]}"]`) as HTMLButtonElement;
      const second = el.querySelector(`[data-test="${order[1]}"]`) as HTMLButtonElement;
      first.click();
      await fixture.whenStable();
      second.click();
      await fixture.whenStable();
      expect(second.getAttribute('aria-expanded')).toBe('true');
      const openPanel = el.querySelector(
        `[data-test="${order[1].replace('actions', 'panel')}"]`,
      ) as HTMLElement;
      expect(openPanel.hasAttribute('hidden')).toBe(false);
      expect(openPanel.hasAttribute('inert')).toBe(false);
      expect(first.getAttribute('aria-expanded')).toBe('false');
      const closedPanel = el.querySelector(
        `[data-test="${order[0].replace('actions', 'panel')}"]`,
      ) as HTMLElement;
      expect(closedPanel.hasAttribute('hidden')).toBe(true);
      expect(closedPanel.hasAttribute('inert')).toBe(true);
      second.click();
      await fixture.whenStable();
      expectAllDisclosuresClosed(el);
    });
  }

  it('blocks boundary touch remove and move actions without handler calls or PATCHes', async () => {
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({ ingredients: [{ name: 'Only', quantity: 1, unit: 'g' }] }),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const moveUpSpy = vi.spyOn(component, 'onIngredientMoveUp');
    const moveDownSpy = vi.spyOn(component, 'onIngredientMoveDown');
    const removeSpy = vi.spyOn(component, 'onIngredientRemove');
    const el = harness.fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="ingredient-touch-actions"]') as HTMLButtonElement;
    trigger.click();
    await harness.fixture.whenStable();
    const panel = el.querySelector('[data-test="ingredient-touch-panel"]') as HTMLElement;
    panel.querySelectorAll('button').forEach((button) => (button as HTMLButtonElement).click());
    await harness.fixture.whenStable();
    expect(moveUpSpy).toHaveBeenCalledTimes(0);
    expect(moveDownSpy).toHaveBeenCalledTimes(0);
    expect(removeSpy).toHaveBeenCalledTimes(0);
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('blocks step boundary touch remove and move actions without handler calls or PATCHes', async () => {
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ steps: ['Only step.'] }));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const moveUpSpy = vi.spyOn(component, 'onStepMoveUp');
    const moveDownSpy = vi.spyOn(component, 'onStepMoveDown');
    const removeSpy = vi.spyOn(component, 'onStepRemove');
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-test="step-touch-actions"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const panel = el.querySelector('[data-test="step-touch-panel"]') as HTMLElement;
    panel.querySelectorAll('button').forEach((button) => (button as HTMLButtonElement).click());
    await harness.fixture.whenStable();
    expect(moveUpSpy).not.toHaveBeenCalled();
    expect(moveDownSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('blocks duplicate desktop and touch clicks while a structural save is in flight', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const moveDownSpy = vi.spyOn(component, 'onIngredientMoveDown');
    const removeSpy = vi.spyOn(component, 'onIngredientRemove');
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="ingredient-move-up"]')[1] as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    const down = el.querySelectorAll('[data-test="ingredient-move-down"]')[0] as HTMLButtonElement;
    const remove = el.querySelectorAll('[data-test="remove-ingredient"]')[1] as HTMLButtonElement;
    expect(down.disabled).toBe(true);
    expect(remove.disabled).toBe(true);
    down.click();
    down.click();
    remove.click();
    remove.click();
    await harness.fixture.whenStable();
    expect(moveDownSpy).toHaveBeenCalledTimes(0);
    expect(removeSpy).toHaveBeenCalledTimes(0);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    const touchTrigger = el.querySelector(
      '[data-test="ingredient-touch-actions"]',
    ) as HTMLButtonElement;
    touchTrigger.click();
    await harness.fixture.whenStable();
    const touchPanel = el.querySelector('[data-test="ingredient-touch-panel"]') as HTMLElement;
    touchPanel.querySelectorAll('button').forEach((button) => {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await harness.fixture.whenStable();
    expect(moveDownSpy).toHaveBeenCalledTimes(0);
    expect(removeSpy).toHaveBeenCalledTimes(0);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    resolveSave(
      baseRecipe({
        ingredients: [
          { name: 'Bread', quantity: 2, unit: 'cup' },
          { name: 'Mushrooms', quantity: 200, unit: 'g' },
        ],
      }),
    );
    await wait(50);
    await harness.fixture.whenStable();
  });

  it('disables every step touch-panel action during an in-flight structural save', async () => {
    let resolveSave!: (recipe: Recipe) => void;
    api.updateRecipe.mockImplementationOnce(
      () => new Promise<Recipe>((resolve) => (resolveSave = resolve)),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const moveUpSpy = vi.spyOn(component, 'onStepMoveUp');
    const moveDownSpy = vi.spyOn(component, 'onStepMoveDown');
    const removeSpy = vi.spyOn(component, 'onStepRemove');
    const el = harness.fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('[data-test="step-move-up"]')[1] as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(moveUpSpy).toHaveBeenCalledTimes(1);
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    (el.querySelector('[data-test="step-touch-actions"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const panel = el.querySelector('[data-test="step-touch-panel"]') as HTMLElement;
    panel.querySelectorAll('button').forEach((button) => {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await harness.fixture.whenStable();
    expect(moveUpSpy).toHaveBeenCalledTimes(1);
    expect(moveDownSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
    expect(api.updateRecipe).toHaveBeenCalledTimes(1);
    resolveSave(baseRecipe({ steps: ['Add mushrooms.', 'Toast the bread.'] }));
    await wait(50);
    await harness.fixture.whenStable();
  });

  it('pins desktop rail hover and focus-within selectors for both row kinds', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    for (const selector of [
      'ul > li .recipe-desktop-actions',
      '[data-test="step-row"] .recipe-desktop-actions',
    ]) {
      const rail = el.querySelector(selector) as HTMLElement;
      expect(rail).not.toBeNull();
      expect(rail.className).toContain('recipe-desktop-actions');
    }
    const styles = readFileSync('src/styles.css', 'utf8');
    expect(styles).toContain('.group:hover .recipe-desktop-actions');
    expect(styles).toContain('.group:focus-within .recipe-desktop-actions');
  });

  it('renders embedded active books, omits pending books, and links badges to the catalog', async () => {
    const first = baseBook();
    const second = baseBook({ id: 'book-2', bookName: 'Baking', normalizedBookName: 'baking' });
    api.getRecipeById.mockResolvedValueOnce(
      baseRecipe({ books: [first, second, baseBook({ id: 'pending', status: 'PENDING_DELETE' })] }),
    );
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-test="book-badge"]')).toHaveLength(2);
    expect(el.querySelector('[data-test="book-badge"]')?.getAttribute('href')).toContain(
      'bookId=book-1',
    );
    expect(bookApi.getRecipeBooks).not.toHaveBeenCalled();
  });

  it('does not render an empty attached-books section and keeps picker actions owner-only', async () => {
    const { fixture } = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="recipe-actions-trigger"]')).not.toBeNull();
    expect(el.querySelector('[data-test="attached-books-region"]')).toBeNull();
    expect(el.querySelector('[data-test="attached-books"]')).toBeNull();
    userId.set(OTHER_ID);
    await fixture.whenStable();
    expect(el.querySelector('[data-test="recipe-actions-trigger"]')).toBeNull();
    expect(el.querySelector('[data-test="attached-books-region"]')).toBeNull();
    expect(el.querySelector('[data-test="attached-books"]')).toBeNull();
  });

  it('serializes opposite attachment intents and suppresses duplicate clicks', async () => {
    let resolveAttach!: () => void;
    bookApi.attachBook.mockImplementationOnce(
      () => new Promise((resolve) => (resolveAttach = () => resolve(undefined))),
    );
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    component.onBookAttach('book-1');
    component.onBookAttach('book-1');
    component.onBookDetach('book-1');
    await wait(20);
    expect(bookApi.attachBook).toHaveBeenCalledTimes(1);
    expect(bookApi.detachBook).not.toHaveBeenCalled();
    resolveAttach();
    await wait(20);
    expect(bookApi.detachBook).toHaveBeenCalledWith('7', 'book-1', expect.any(AbortSignal));
  });

  it('keeps pending state until attach and detach refreshes confirm embedded books', async () => {
    const attached = baseBook();
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    let resolveAttachRefresh!: (recipe: RecipeDetailModel) => void;
    api.getRecipeById.mockImplementationOnce(
      () => new Promise((resolve) => (resolveAttachRefresh = resolve)),
    );

    const attach = component.onBookAttach(attached.id);
    await vi.waitFor(() =>
      expect(bookApi.attachBook).toHaveBeenCalledWith('7', attached.id, expect.any(AbortSignal)),
    );
    expect(component.pendingBookIds()).toContain(attached.id);
    expect(component.attachedBookIds()).not.toContain(attached.id);

    resolveAttachRefresh(baseRecipe({ books: [attached] }));
    await attach;
    await harness.fixture.whenStable();
    expect(component.pendingBookIds()).not.toContain(attached.id);
    expect(component.attachedBookIds()).toContain(attached.id);

    let resolveDetachRefresh!: (recipe: RecipeDetailModel) => void;
    api.getRecipeById.mockImplementationOnce(
      () => new Promise((resolve) => (resolveDetachRefresh = resolve)),
    );
    const detach = component.onBookDetach(attached.id);
    await vi.waitFor(() =>
      expect(bookApi.detachBook).toHaveBeenCalledWith('7', attached.id, expect.any(AbortSignal)),
    );
    expect(component.pendingBookIds()).toContain(attached.id);
    resolveDetachRefresh(baseRecipe({ books: [] }));
    await detach;
    await harness.fixture.whenStable();
    expect(component.pendingBookIds()).not.toContain(attached.id);
    expect(component.attachedBookIds()).not.toContain(attached.id);
  });

  it('settles pending state and reports an error when the post-attach refresh fails', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById.mockRejectedValueOnce(new Error('refresh failed'));

    await component.onBookAttach('book-1');

    expect(component.pendingBookIds()).not.toContain('book-1');
    expect(component.relationshipErrors()['book-1']).toBe("Couldn't update this book attachment.");
    expect(component.attachedBookIds()).not.toContain('book-1');
  });

  it('runs a queued opposite intent after the first relationship refresh fails', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById
      .mockRejectedValueOnce(new Error('first refresh failed'))
      .mockResolvedValueOnce(baseRecipe({ books: [] }));

    const attach = component.onBookAttach('book-1');
    const detach = component.onBookDetach('book-1');
    await attach;
    expect(component.relationshipErrors()['book-1']).toContain("Couldn't update");
    await detach;

    expect(bookApi.attachBook).toHaveBeenCalledOnce();
    expect(bookApi.detachBook).toHaveBeenCalledWith('7', 'book-1', expect.any(AbortSignal));
    expect(component.pendingBookIds()).not.toContain('book-1');
    expect(component.relationshipErrors()['book-1']).toBeUndefined();
    expect(component.attachedBookIds()).not.toContain('book-1');
    await harness.fixture.whenStable();
  });

  it.for([404, 409] as const)('shows inline relationship errors for %s', async (status) => {
    bookApi.attachBook.mockRejectedValueOnce(new ApiErrorResponse(status, { error: 'failure' }));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    component.onBookAttach('book-1');
    await wait(20);
    expect(component.relationshipErrors()['book-1']).toContain(
      status === 404 ? 'no longer available' : 'changed',
    );
  });

  it('creates a book and attaches it automatically', async () => {
    const created = baseBook({ id: 'book-new', bookName: 'New shelf' });
    bookApi.createBook.mockResolvedValueOnce(created);
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ books: [created] }));
    component.onBookCreateIntent();
    await component.createBook({ bookName: 'New shelf', icon: 'Soup', color: '#3F5C45' });
    expect(bookApi.createBook).toHaveBeenCalledOnce();
    expect(bookApi.attachBook).toHaveBeenCalledWith('7', 'book-new', expect.any(AbortSignal));
    expect(api.getRecipeById).toHaveBeenCalledWith('7', expect.any(AbortSignal));
    expect(component.attachedBookIds()).toContain('book-new');
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    expect(harness.fixture.nativeElement.querySelectorAll('[data-test="book-badge"]')).toHaveLength(
      1,
    );
    expect(component.bookModalOpen()).toBe(false);
  });

  it('does not issue a recipe PATCH from the books disclosure', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    component.onBookAttach('book-1');
    await wait(20);
    expect(api.updateRecipe).not.toHaveBeenCalled();
  });

  it('renders embedded books for an authenticated non-owner recipe view', async () => {
    userId.set(OTHER_ID);
    api.getRecipeById.mockResolvedValueOnce(baseRecipe({ books: [baseBook()] }));
    const { fixture } = await render();

    expect(fixture.nativeElement.querySelectorAll('[data-test="book-badge"]')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('[data-test="recipe-actions-trigger"]')).toBeNull();
    expect(bookApi.getRecipeBooks).not.toHaveBeenCalled();
  });

  it('discards a stale relationship refresh after same-instance route replacement', async () => {
    let resolveStale!: (recipe: RecipeDetailModel) => void;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/7', RecipeDetail);
    await wait(50);
    await harness.fixture.whenStable();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById.mockImplementationOnce(
      () => new Promise((resolve) => (resolveStale = resolve)),
    );
    bookApi.attachBook.mockResolvedValueOnce({ userId: OWNER_ID, recipeId: '7', bookId: 'book-1' });
    component.onBookAttach('book-1');
    await vi.waitFor(() => expect(api.getRecipeById).toHaveBeenCalledTimes(2));
    await harness.navigateByUrl('/recipes/8', RecipeDetail);
    resolveStale(baseRecipe({ id: '7', books: [baseBook()] }));
    await wait(50);
    expect(
      harness.fixture.nativeElement.querySelector(
        '[data-test="recipe-detail"] [data-test="book-badge"]',
      ),
    ).toBeNull();
  });

  it('ignores a late relationship refresh after logout', async () => {
    let resolvePage!: (recipe: RecipeDetailModel) => void;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/7', RecipeDetail);
    await wait(50);
    await harness.fixture.whenStable();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById.mockImplementationOnce(
      () => new Promise((resolve) => (resolvePage = resolve)),
    );
    component.onBookAttach('book-1');
    await vi.waitFor(() => expect(api.getRecipeById).toHaveBeenCalledTimes(2));
    const auth = TestBed.inject(AuthService);
    (auth.isAuthenticated as ReturnType<typeof signal>).set(false);
    userId.set(null);
    sessionGeneration.set(2);
    expect(harness.fixture.nativeElement.querySelector('[data-test="book-badge"]')).toBeNull();
    resolvePage(baseRecipe({ books: [baseBook()] }));
    await wait(50);
    expect(
      harness.fixture.nativeElement.querySelector(
        '[data-test="recipe-detail"] [data-test="book-badge"]',
      ),
    ).toBeNull();
  });

  it('ignores a late relationship refresh after ownership changes', async () => {
    let resolvePage!: (recipe: RecipeDetailModel) => void;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/7', RecipeDetail);
    await wait(50);
    await harness.fixture.whenStable();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById.mockImplementationOnce(
      () => new Promise((resolve) => (resolvePage = resolve)),
    );
    component.onBookAttach('book-1');
    await vi.waitFor(() => expect(api.getRecipeById).toHaveBeenCalledTimes(2));
    userId.set(OTHER_ID);
    expect(harness.fixture.nativeElement.querySelector('[data-test="book-badge"]')).toBeNull();
    resolvePage(baseRecipe({ books: [baseBook()] }));
    await wait(50);
    expect(
      harness.fixture.nativeElement.querySelector(
        '[data-test="recipe-detail"] [data-test="book-badge"]',
      ),
    ).toBeNull();
  });

  it('discards a late relationship refresh after the detail instance is destroyed', async () => {
    let resolvePage!: (recipe: RecipeDetailModel) => void;
    let refreshSignal!: AbortSignal;
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/7', RecipeDetail);
    await wait(50);
    await harness.fixture.whenStable();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    api.getRecipeById.mockImplementationOnce((_id: string, signal?: AbortSignal) => {
      refreshSignal = signal!;
      return new Promise((resolve) => (resolvePage = resolve));
    });
    component.onBookAttach('book-1');
    await vi.waitFor(() => expect(api.getRecipeById).toHaveBeenCalledTimes(2));
    await harness.navigateByUrl('/recipes', RecipeList);
    expect(refreshSignal.aborted).toBe(true);
    resolvePage(baseRecipe({ books: [baseBook()] }));
    await wait(50);
    expect(
      harness.fixture.nativeElement.querySelector(
        '[data-test="recipe-detail"] [data-test="book-badge"]',
      ),
    ).toBeNull();
  });

  it('waits for an attachment before DELETE and never refreshes after deletion starts', async () => {
    let resolveAttach!: () => void;
    const order: string[] = [];
    bookApi.attachBook.mockImplementationOnce(async () => {
      order.push('ATTACH');
      await new Promise<void>((resolve) => (resolveAttach = resolve));
    });
    api.deleteRecipe.mockImplementationOnce(async () => {
      order.push('DELETE');
      return baseRecipe({ status: 'PENDING_DELETE' });
    });
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    component.onBookAttach('book-1');
    await wait(10);
    expect(bookApi.attachBook).toHaveBeenCalledOnce();
    const deletion = component.deleteRecipe();
    await wait(20);
    expect(api.deleteRecipe).not.toHaveBeenCalled();
    resolveAttach();
    await deletion;
    expect(order).toEqual(['ATTACH', 'DELETE']);
    expect(api.getRecipeById).toHaveBeenCalledTimes(1);
  });

  it('keeps a created book and shows its relationship error when automatic attach fails', async () => {
    const created = baseBook({ id: 'book-created', bookName: 'Created shelf' });
    bookApi.createBook.mockResolvedValueOnce(created);
    bookApi.attachBook.mockRejectedValueOnce(new ApiErrorResponse(409, { error: 'conflict' }));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    await component.createBook({ bookName: 'Created shelf', icon: 'Soup', color: '#3F5C45' });

    expect(component.bookCatalog.getCachedBookById('book-created')).toEqual(created);
    expect(component.relationshipErrors()['book-created']).toContain('changed');
    expect(component.bookModalOpen()).toBe(false);
  });

  it('keeps the modal open and reports a create failure', async () => {
    bookApi.createBook.mockRejectedValueOnce(new Error('offline'));
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    component.onBookCreateIntent();
    await component.createBook({ bookName: 'Unavailable', icon: 'Soup', color: '#3F5C45' });

    expect(component.bookModalOpen()).toBe(true);
    expect(component.bookModalError()).toBe("Couldn't create the book.");
  });

  it('shows the normal recipe error without an attached-books retry or second relationship GET', async () => {
    api.getRecipeById.mockRejectedValueOnce(new Error('offline'));
    const harness = await renderResourceError('/recipes/7');
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain("Couldn't load this recipe.");
    expect(el.querySelector('[data-test="retry-attached-books"]')).toBeNull();
    expect(bookApi.getRecipeBooks).not.toHaveBeenCalled();
  });

  it('restores focus after closing the recipe actions disclosure', async () => {
    const harness = await render();
    const component = harness.routeDebugElement?.componentInstance as RecipeDetail;
    const trigger = harness.fixture.nativeElement.querySelector(
      '[data-test="recipe-actions-trigger"]',
    ) as HTMLButtonElement;
    trigger.focus();
    component.toggleRecipeActions(trigger);
    component.closeRecipeActions();
    await wait(20);
    expect(document.activeElement).toBe(trigger);
    expect(trigger.classList).toContain('min-h-11');
  });
});
