import { signal } from '@angular/core';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Recipe } from '@app/core/models/recipe';
import RecipeList from './recipe-list';

const recipes: Recipe[] = [
  { id: '1', userId: 'u1', title: 'Alpha Soup', portion_number: 2, ingredients: [], steps: [] },
  { id: '2', userId: 'u2', title: 'Beta Bread', portion_number: 4, ingredients: [], steps: [] },
];

@Component({ template: '' })
class Away {}

describe('RecipeList', () => {
  let auth: ReturnType<typeof createAuthMock>;
  let getRecipes: ReturnType<typeof vi.fn>;

  function createAuthMock() {
    return {
      isLoading: signal(false),
      isAuthenticated: signal(true),
      userEmail: signal<string | null>('cook@example.com'),
      login: vi.fn(),
      logout: vi.fn(),
      waitForReady: vi.fn().mockResolvedValue(undefined),
    };
  }

  async function setup(result: unknown = { recipes, cursor: undefined }) {
    auth = createAuthMock();
    getRecipes = vi.fn().mockResolvedValue(result);
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes', component: RecipeList }]),
        { provide: AuthService, useValue: auth },
        { provide: RECIPE_API, useValue: { getRecipes } },
      ],
    }).compileComponents();
  }

  it('keeps anonymous content private and does not call the API', async () => {
    await setup();
    auth.isAuthenticated.set(false);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(getRecipes).not.toHaveBeenCalled();
    expect(el.querySelector('input')).toBeNull();
    expect(el.querySelector('app-recipe-card')).toBeNull();
    expect(el.textContent).toContain('Your private recipe shelf');
    expect(el.querySelector('button[aria-label="Log in"] svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('waits for readiness before loading authenticated recipes', async () => {
    let ready!: () => void;
    await setup();
    auth.isLoading.set(true);
    auth.waitForReady.mockReturnValue(new Promise<void>((resolve) => (ready = resolve)));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    expect(getRecipes).not.toHaveBeenCalled();
    ready();
    auth.isLoading.set(false);
    await harness.fixture.whenStable();
    expect(getRecipes).toHaveBeenCalledTimes(1);
  });

  it('renders success, filters, and clears search accessibly', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.querySelector('input[placeholder="Search recipes"]')).not.toBeNull();
    expect(el.querySelector('label.sr-only')?.textContent).toContain('Search recipes');
    const newRecipe = el.querySelector('a[title="New recipe"]');
    expect(newRecipe?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(newRecipe?.className).toContain('w-11');
    expect(newRecipe?.className).toContain('hover:w-[8.5rem]');
    component.search.set('bread');
    await harness.fixture.whenStable();
    expect(el.textContent).toContain('Beta Bread');
    expect(el.textContent).not.toContain('Alpha Soup');
    expect(el.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    expect(el.querySelector('[aria-live="polite"]')?.classList.contains('min-h-40')).toBe(true);

    component.search.set('missing');
    await harness.fixture.whenStable();
    const noMatchButton = el.querySelector('button.mt-4[aria-label="Clear search"]');
    expect(noMatchButton?.getAttribute('title')).toBe('Clear search');
    expect(noMatchButton?.textContent).toContain('Clear search');
    expect(noMatchButton?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    (el.querySelector('button[aria-label="Clear search"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(component.search()).toBe('');
  });

  it('renders an authenticated empty shelf', async () => {
    await setup({ recipes: [], cursor: undefined });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    expect((harness.fixture.nativeElement as HTMLElement).textContent).toContain(
      'No recipes on the shelf yet.',
    );
  });

  it('shows initial errors and retries once', async () => {
    await setup();
    getRecipes
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ recipes, cursor: undefined });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain("Couldn't load more recipes.");
    (el.querySelector('button[title="Retry"], button:not([title])') as HTMLButtonElement)?.click();
    await harness.fixture.whenStable();
    expect(getRecipes).toHaveBeenCalledTimes(2);
  });

  it('prevents duplicate loads and loads the next cursor', async () => {
    await setup({ recipes, cursor: 'next' });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    getRecipes.mockResolvedValueOnce({ recipes: [recipes[0]], cursor: undefined });
    component.loadMore();
    component.loadMore();
    await harness.fixture.whenStable();
    expect(getRecipes).toHaveBeenCalledTimes(2);
    expect(getRecipes).toHaveBeenLastCalledWith(20, 'next');
  });

  it('shows a named icon in both load-more states', async () => {
    let resolveNext!: (value: { recipes: Recipe[]; cursor?: string }) => void;
    await setup({ recipes, cursor: 'next' });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    getRecipes.mockImplementationOnce(() => new Promise((resolve) => (resolveNext = resolve)));
    component.loadMore();
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const button = el.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toContain('Loading...');
    expect(button.querySelector('svg[lucideLoaderCircle][aria-hidden="true"]')).not.toBeNull();

    resolveNext({ recipes: [], cursor: 'next' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await harness.fixture.whenStable();
    expect(button.textContent).toContain('Load more recipes');
    expect(button.querySelector('svg[lucideRotateCcw][aria-hidden="true"]')).not.toBeNull();
    expect(button.querySelector('svg[lucideLoaderCircle]')).toBeNull();
  });

  it('discards an in-flight result after logout', async () => {
    let resolve!: (value: { recipes: Recipe[]; cursor?: string }) => void;
    await setup(new Promise((r) => (resolve = r)));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    auth.isAuthenticated.set(false);
    resolve({ recipes, cursor: undefined });
    await harness.fixture.whenStable();
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelector('app-recipe-card'),
    ).toBeNull();
  });

  it('clears data on logout and loads exactly once after a full-page-style re-entry', async () => {
    await TestBed.resetTestingModule();
    auth = createAuthMock();
    getRecipes = vi.fn().mockResolvedValue({ recipes, cursor: undefined });
    await TestBed.configureTestingModule({
      imports: [Away],
      providers: [
        provideRouter([
          { path: 'recipes', component: RecipeList },
          { path: 'away', component: Away },
        ]),
        { provide: AuthService, useValue: auth },
        { provide: RECIPE_API, useValue: { getRecipes } },
      ],
    }).compileComponents();

    const harness = await RouterTestingHarness.create();
    const first = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    expect(getRecipes).toHaveBeenCalledTimes(1);
    expect(first.allRecipes()).toHaveLength(2);

    auth.isAuthenticated.set(false);
    await harness.fixture.whenStable();
    expect(first.allRecipes()).toEqual([]);
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelector('app-recipe-card'),
    ).toBeNull();

    await harness.navigateByUrl('/away', Away);
    auth.isAuthenticated.set(true);
    auth.waitForReady.mockClear();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    expect(auth.waitForReady).toHaveBeenCalledTimes(1);
    expect(getRecipes).toHaveBeenCalledTimes(2);
  });
});
