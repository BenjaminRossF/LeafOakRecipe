import { signal } from '@angular/core';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { BOOK_API } from '@app/core/api/book-api';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { AuthService } from '@app/core/auth/auth.service';
import { Book } from '@app/core/models/book';
import { RecipeDeletionCoordinator } from '@app/core/recipes/recipe-deletion-coordinator';
import { Recipe } from '@app/core/models/recipe';
import { ToastService } from '@app/core/toast/toast.service';
import { afterEach } from 'vitest';
import RecipeList from './recipe-list';
import { RecipeListBookManagement } from './recipe-list-book-management';

const recipes: Recipe[] = [
  {
    id: '1',
    userId: 'u1',
    title: 'Alpha Soup',
    portion_number: 2,
    ingredients: [],
    steps: [],
    status: 'ACTIVE',
  },
  {
    id: '2',
    userId: 'u2',
    title: 'Beta Bread',
    portion_number: 4,
    ingredients: [],
    steps: [],
    status: 'ACTIVE',
  },
];

const book: Book = {
  id: 'book-1',
  userId: 'u1',
  bookName: 'Meals',
  normalizedBookName: 'meals',
  icon: 'Soup',
  color: '#3F5C45',
  status: 'ACTIVE',
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

@Component({ template: '' })
class Away {}

describe('RecipeList', () => {
  let auth: ReturnType<typeof createAuthMock>;
  let getRecipes: ReturnType<typeof vi.fn>;
  let getBooks: ReturnType<typeof vi.fn>;
  let getBookRecipes: ReturnType<typeof vi.fn>;
  let getBookById: ReturnType<typeof vi.fn>;
  let deleteRecipe: ReturnType<typeof vi.fn>;
  let undoDeleteRecipe: ReturnType<typeof vi.fn>;
  let deleteBook: ReturnType<typeof vi.fn>;
  let undoDeleteBook: ReturnType<typeof vi.fn>;

  afterEach(async () => {
    try {
      TestBed.inject(ToastService).dismiss();
    } catch {
      // The anonymous/list-only setup may not have instantiated the toast service.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function createAuthMock() {
    return {
      isLoading: signal(false),
      isAuthenticated: signal(true),
      userId: signal<string | null>('u1'),
      userEmail: signal<string | null>('cook@example.com'),
      login: vi.fn(),
      logout: vi.fn(),
      waitForReady: vi.fn().mockResolvedValue(undefined),
      onLogout: vi.fn(() => () => undefined),
    };
  }

  async function setup(result: unknown = { recipes, cursor: undefined }) {
    auth = createAuthMock();
    getRecipes = vi.fn().mockResolvedValue(result);
    getBooks = vi.fn().mockResolvedValue({ books: [book] });
    getBookRecipes = vi.fn().mockResolvedValue(result);
    getBookById = vi.fn().mockResolvedValue(book);
    deleteRecipe = vi.fn().mockResolvedValue({ ...recipes[0], status: 'PENDING_DELETE' });
    undoDeleteRecipe = vi.fn().mockResolvedValue({ ...recipes[0], status: 'ACTIVE' });
    deleteBook = vi.fn().mockResolvedValue({ ...book, status: 'PENDING_DELETE' });
    undoDeleteBook = vi.fn().mockResolvedValue({ ...book, status: 'ACTIVE' });
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes', component: RecipeList }]),
        { provide: AuthService, useValue: auth },
        { provide: RECIPE_API, useValue: { getRecipes, deleteRecipe, undoDeleteRecipe } },
        {
          provide: BOOK_API,
          useValue: {
            getBooks,
            getBookById,
            getBookRecipes,
            deleteBook,
            undoDeleteBook,
          },
        },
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

  it('wires book management filter clearing to query params and an unfiltered reload', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes?bookId=book-1', RecipeList);
    await harness.fixture.whenStable();
    const management = harness.fixture.debugElement.query(By.directive(RecipeListBookManagement))
      .componentInstance as RecipeListBookManagement;
    expect(component.bookId()).toBe('book-1');
    const callsBeforeReload = getRecipes.mock.calls.length;
    management.bookFilterCleared.emit();
    management.recipesReloadRequested.emit();
    await harness.fixture.whenStable();
    expect(component.bookId()).toBeNull();
    expect(getRecipes.mock.calls.length).toBeGreaterThan(callsBeforeReload);
  });

  it('clears a selected book only after the real book delete succeeds', async () => {
    let resolveDelete!: (deleted: Book) => void;
    await setup();
    deleteBook.mockReturnValue(new Promise<Book>((resolve) => (resolveDelete = resolve)));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes?bookId=book-1', RecipeList);
    await harness.fixture.whenStable();
    const management = harness.fixture.debugElement.query(By.directive(RecipeListBookManagement))
      .componentInstance as RecipeListBookManagement;
    management.catalog.reconcile(book);
    expect(management.catalog.books()).toContainEqual(book);
    const callsBeforeDelete = getRecipes.mock.calls.length;

    const pendingDelete = management.delete(book);
    await Promise.resolve();
    expect(component.bookId()).toBe('book-1');
    expect(getRecipes).toHaveBeenCalledTimes(callsBeforeDelete);

    resolveDelete({ ...book, status: 'PENDING_DELETE' });
    await pendingDelete;
    await harness.fixture.whenStable();
    expect(component.bookId()).toBeNull();
    expect(getRecipes.mock.calls.length).toBeGreaterThan(callsBeforeDelete);
    expect(management.catalog.books()).not.toContainEqual(book);
  });

  it('renders success, filters, and clears search accessibly', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await vi.waitFor(() =>
      expect(
        (harness.fixture.nativeElement as HTMLElement).querySelector(
          '[data-test="book-selector-trigger"]',
        ),
      ).not.toBeNull(),
    );
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.querySelector('input[placeholder="Search recipes"]')).not.toBeNull();
    expect(el.querySelector('label[for="recipe-search"]')?.textContent).toContain('Search recipes');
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
    (el.querySelector('button[title="Retry"]') as HTMLButtonElement)?.click();
    await harness.fixture.whenStable();
    expect(getRecipes).toHaveBeenCalledTimes(2);
  });

  it('selects a rendered book through the selector while preserving query, search, and focus', async () => {
    await setup({ recipes, cursor: 'next' });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes?search=bread&keep=yes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    component.search.set('bread');
    const trigger = el.querySelector('[data-test="book-selector-trigger"]') as HTMLButtonElement;
    trigger.click();
    await harness.fixture.whenStable();
    const bookOption = [...el.querySelectorAll('section[aria-label="Choose a book"] button')].find(
      (button) => button.getAttribute('aria-label') === book.bookName,
    ) as HTMLButtonElement;
    bookOption.click();
    await harness.fixture.whenStable();
    await vi.waitFor(() => expect(getBookRecipes).toHaveBeenCalled());
    await wait(20);
    expect(TestBed.inject(Router).url).toBe('/recipes?search=bread&keep=yes&bookId=book-1');
    expect(getBookRecipes).toHaveBeenLastCalledWith(
      'book-1',
      20,
      undefined,
      expect.any(AbortSignal),
    );
    expect(component.filteredRecipes().map((recipe) => recipe.id)).toEqual(['2']);
    expect(component.search()).toBe('bread');
    expect(document.activeElement).toBe(el.querySelector('[data-test="book-selector-trigger"]'));
  });

  it('routes selector creation and management actions to the mounted management component', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="book-selector-trigger"]') as HTMLButtonElement;

    trigger.click();
    await harness.fixture.whenStable();
    (el.querySelector('[aria-label="New book"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const management = harness.fixture.debugElement.query(By.directive(RecipeListBookManagement))
      .componentInstance as RecipeListBookManagement;
    expect(management.modalOpen()).toBe(true);
    expect(management.drawerOpen()).toBe(false);
    expect(el.querySelector('app-recipe-list-book-management')?.classList.contains('hidden')).toBe(
      false,
    );

    (el.querySelector('[data-test="book-modal-backdrop"]') as HTMLElement).dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    );
    await harness.fixture.whenStable();
    expect(management.modalOpen()).toBe(false);
    expect(management.drawerOpen()).toBe(false);
    trigger.click();
    await harness.fixture.whenStable();
    (el.querySelector('[aria-label="Manage books"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(management.announcement()).toBe('Book management opened.');
    expect(getBooks).toHaveBeenCalledTimes(1);
  });

  it('closes management on logout and keeps it closed after re-authentication', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector('[data-test="book-selector-trigger"]') as HTMLButtonElement;
    trigger.click();
    await harness.fixture.whenStable();
    (el.querySelector('[aria-label="Manage books"]') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(component.managementOpen()).toBe(true);

    auth.isAuthenticated.set(false);
    await harness.fixture.whenStable();
    expect(component.managementOpen()).toBe(false);
    auth.isAuthenticated.set(true);
    await harness.fixture.whenStable();
    expect(component.managementOpen()).toBe(false);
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
    expect(getRecipes).toHaveBeenLastCalledWith(20, 'next', expect.any(AbortSignal));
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
    const button = el.querySelector('button[disabled]') as HTMLButtonElement;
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

  it('announces and focuses the heading when restoration is hidden by search', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    component.search.set('missing');
    await component.deleteRecipe(recipes[0]);
    TestBed.inject(ToastService).runAction();
    await vi.waitFor(() => expect(component.restorationAnnouncement()).toContain('hidden'));
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(
      'Alpha Soup was restored but is hidden by the current search.',
    );
    expect(el.querySelector('[data-test="recipes-heading"]')).toBe(document.activeElement);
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
        { provide: BOOK_API, useValue: { getBooks: vi.fn().mockResolvedValue({ books: [] }) } },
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
    expect(auth.waitForReady).toHaveBeenCalledTimes(2);
    expect(getRecipes).toHaveBeenCalledTimes(2);
  });

  it('renders delete only for the authenticated owner as a sibling control', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    const ownerButton = el.querySelector('[data-test="delete-recipe-1"]');
    expect(ownerButton?.getAttribute('aria-label')).toBe('Delete “Alpha Soup”');
    expect(ownerButton?.querySelector('svg[lucideTrash2][aria-hidden="true"]')).not.toBeNull();
    expect(el.querySelector('[data-test="delete-recipe-2"]')).toBeNull();
    expect(ownerButton?.closest('li')?.querySelector('app-recipe-card a')).not.toBeNull();
  });

  it('filters inactive pages and deduplicates recipes', async () => {
    const inactive = { ...recipes[0], status: 'PENDING_DELETE' as const };
    await setup({ recipes: [recipes[0], inactive, recipes[1], recipes[1]], cursor: undefined });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['1', '2']);
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelectorAll('app-recipe-card'),
    ).toHaveLength(2);
  });

  it('removes a recipe only after confirmed deletion and ignores duplicate clicks', async () => {
    await setup();
    let resolveDelete!: (recipe: Recipe) => void;
    deleteRecipe.mockReturnValue(new Promise<Recipe>((resolve) => (resolveDelete = resolve)));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const button = (harness.fixture.nativeElement as HTMLElement).querySelector(
      '[data-test="delete-recipe-1"]',
    ) as HTMLButtonElement;
    button.click();
    button.click();
    await harness.fixture.whenStable();
    expect(deleteRecipe).toHaveBeenCalledOnce();
    expect(component.allRecipes()).toHaveLength(2);
    expect(button.disabled).toBe(true);
    resolveDelete({ ...recipes[0], status: 'PENDING_DELETE' });
    await vi.waitFor(() => expect(component.allRecipes()).toHaveLength(1));
    await harness.fixture.whenStable();
    expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['2']);
  });

  it('removes stale 404s without an undo toast and retains retryable failures', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    deleteRecipe.mockRejectedValueOnce(new ApiErrorResponse(404, { error: 'missing' }));
    await component.deleteRecipe(recipes[0]);
    await harness.fixture.whenStable();
    expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['2']);

    deleteRecipe.mockRejectedValueOnce(new Error('offline'));
    await component.deleteRecipe({ ...recipes[1], userId: 'u1' });
    await vi.waitFor(() =>
      expect(component.deleteError()).toBe("Couldn't delete the recipe. Try again."),
    );
    expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['2']);
  });

  it('reconciles a successful undo without duplicating an already-present recipe', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await component.deleteRecipe(recipes[0]);
    component.allRecipes.set([recipes[1], recipes[0]]);
    TestBed.inject(ToastService).runAction();
    await vi.waitFor(() =>
      expect(component.restorationAnnouncement()).toBe('Alpha Soup was restored.'),
    );
    expect(component.allRecipes().filter((recipe) => recipe.id === '1')).toHaveLength(1);
  });

  it('shows an undo failure without retrying automatically', async () => {
    await setup();
    undoDeleteRecipe.mockRejectedValueOnce(new Error('expired'));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await component.deleteRecipe(recipes[0]);
    TestBed.inject(ToastService).runAction();
    await vi.waitFor(() => expect(TestBed.inject(ToastService).state()?.kind).toBe('error'));
    expect(undoDeleteRecipe).toHaveBeenCalledOnce();
    await wait(20);
    expect(undoDeleteRecipe).toHaveBeenCalledOnce();
    expect(component.allRecipes().some((recipe) => recipe.id === '1')).toBe(false);
  });

  it('expires the undo action using the real timer and does not restore', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await component.deleteRecipe(recipes[0]);
    await wait(5100);
    expect(TestBed.inject(ToastService).state()).toBeNull();
    expect(component.allRecipes().some((recipe) => recipe.id === '1')).toBe(false);
    expect(undoDeleteRecipe).not.toHaveBeenCalled();
  }, 10000);

  it('focuses the logical successor and updates the filtered result count after deletion', async () => {
    const ownedRecipes = recipes.map((recipe) => ({ ...recipe, userId: 'u1' }));
    await setup({ recipes: ownedRecipes, cursor: undefined });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await component.deleteRecipe(ownedRecipes[0]);
    await harness.fixture.whenStable();
    expect(document.activeElement).toBe(
      (harness.fixture.nativeElement as HTMLElement).querySelector('app-recipe-card a'),
    );
    component.search.set('bread');
    await component.deleteRecipe(ownedRecipes[1]);
    await harness.fixture.whenStable();
    expect(component.resultCountLabel()).toBe('0 matching "bread"');
    expect(document.activeElement).toBe(
      (harness.fixture.nativeElement as HTMLElement).querySelector('[data-test="recipes-heading"]'),
    );
  });

  it('does not commit a stale pagination response after guarded restoration reload', async () => {
    let resolveInitial!: (page: { recipes: Recipe[]; cursor?: string }) => void;
    await setup();
    getRecipes.mockImplementationOnce(() => new Promise((resolve) => (resolveInitial = resolve)));
    getRecipes.mockResolvedValueOnce({ recipes: [recipes[0]], cursor: undefined });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await component.deleteRecipe(recipes[0]);
    TestBed.inject(ToastService).runAction();
    await vi.waitFor(() => expect(getRecipes).toHaveBeenCalledTimes(2));
    resolveInitial({ recipes: [recipes[1]], cursor: 'stale' });
    await vi.waitFor(() =>
      expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['1']),
    );
    expect(component.cursor()).toBeUndefined();
  });

  it('lets a refresh supersede an ordinary in-flight load-more response', async () => {
    let resolveLoadMore!: (page: { recipes: Recipe[]; cursor?: string }) => void;
    await setup({ recipes: [recipes[0]], cursor: 'next' });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    getRecipes.mockImplementationOnce(() => new Promise((resolve) => (resolveLoadMore = resolve)));
    getRecipes.mockResolvedValueOnce({ recipes: [recipes[1]], cursor: undefined });
    component.loadMore();
    component.refresh();
    await vi.waitFor(() => expect(getRecipes).toHaveBeenCalledTimes(3));
    resolveLoadMore({ recipes: [recipes[0]], cursor: 'stale' });
    await vi.waitFor(() =>
      expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['2']),
    );
    expect(component.cursor()).toBeUndefined();
  });

  it('discards a late page after the list is destroyed', async () => {
    let resolvePage!: (page: { recipes: Recipe[]; cursor?: string }) => void;
    await TestBed.resetTestingModule();
    auth = createAuthMock();
    getRecipes = vi.fn().mockReturnValue(new Promise((resolve) => (resolvePage = resolve)));
    await TestBed.configureTestingModule({
      imports: [Away],
      providers: [
        provideRouter([
          { path: 'recipes', component: RecipeList },
          { path: 'away', component: Away },
        ]),
        { provide: AuthService, useValue: auth },
        { provide: RECIPE_API, useValue: { getRecipes } },
        { provide: BOOK_API, useValue: { getBooks: vi.fn().mockResolvedValue({ books: [] }) } },
      ],
    }).compileComponents();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.navigateByUrl('/away', Away);
    resolvePage({ recipes, cursor: undefined });
    await harness.fixture.whenStable();
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelector('app-recipe-card'),
    ).toBeNull();
  });

  it('gates the initial book request and applies title search locally', async () => {
    let resolveBook!: (value: Book) => void;
    await setup();
    getBookById.mockReturnValue(new Promise<Book>((resolve) => (resolveBook = resolve)));
    const harness = await RouterTestingHarness.create();
    const componentPromise = harness.navigateByUrl('/recipes?bookId=book-1', RecipeList);
    await wait(10);
    expect(getRecipes).not.toHaveBeenCalled();
    expect(getBookRecipes).not.toHaveBeenCalled();
    resolveBook(book);
    const component = await componentPromise;
    await harness.fixture.whenStable();
    expect(getRecipes).not.toHaveBeenCalled();
    expect(getBookRecipes).toHaveBeenCalledOnce();
    component.search.set('bread');
    await harness.fixture.whenStable();
    expect(component.filteredRecipes().map((recipe) => recipe.id)).toEqual(['2']);
  });

  it('restores and changes the book query without recreating the component', async () => {
    await setup({ recipes: [recipes[1]], cursor: 'sparse-next' });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes?foo=bar&bookId=book-1', RecipeList);
    await harness.fixture.whenStable();
    expect(getBookRecipes).toHaveBeenCalledWith('book-1', 20, undefined, expect.any(AbortSignal));
    getBookRecipes.mockResolvedValueOnce({ recipes: [], cursor: undefined });
    await harness.navigateByUrl('/recipes?foo=bar');
    await harness.fixture.whenStable();
    expect(component.bookId()).toBeNull();
    expect(getRecipes).toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/recipes?foo=bar');
  });

  it('shows an unavailable direct book without calling relationship recipes', async () => {
    await setup();
    getBookById.mockRejectedValueOnce(new Error('foreign or missing'));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes?bookId=missing', RecipeList);
    await harness.fixture.whenStable();
    expect(getBookRecipes).not.toHaveBeenCalled();
    (
      harness.fixture.nativeElement.querySelector(
        '[data-test="book-selector-trigger"]',
      ) as HTMLButtonElement
    ).click();
    await harness.fixture.whenStable();
    expect((harness.fixture.nativeElement as HTMLElement).textContent).toContain(
      'This book is unavailable.',
    );
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelector(
        '[aria-label="Unavailable book. Open to clear the book filter."]',
      ),
    ).not.toBeNull();
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelector(
        '[aria-label="Choose a book"] [aria-pressed="true"]',
      ),
    ).toBeNull();
    expect(
      (harness.fixture.nativeElement as HTMLElement).querySelector(
        '[aria-label="Choose a book"] button:first-child [lucidecheck]',
      ),
    ).toBeNull();
    expect(TestBed.inject(Router).url).toContain('bookId=missing');
  });

  it('clears active and pending direct-book links while preserving other query params', async () => {
    await setup({ recipes: [], cursor: undefined });
    getBookById.mockResolvedValueOnce({ ...book, id: 'uncached-active' });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes?keep=yes&bookId=uncached-active', RecipeList);
    await harness.fixture.whenStable();
    (
      harness.fixture.nativeElement.querySelector(
        '[data-test="book-selector-trigger"]',
      ) as HTMLButtonElement
    ).click();
    await harness.fixture.whenStable();
    const allBooks = [...harness.fixture.nativeElement.querySelectorAll('section button')].find(
      (button: HTMLButtonElement) => button.textContent?.includes('All books'),
    ) as HTMLButtonElement;
    expect(allBooks).toBeDefined();
    allBooks.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/recipes?keep=yes');

    getBookById.mockResolvedValueOnce({
      ...book,
      id: 'uncached-pending',
      status: 'PENDING_DELETE',
      undoUntil: Math.floor(Date.now() / 1000) + 60,
    });
    await harness.navigateByUrl('/recipes?keep=yes&bookId=uncached-pending');
    await harness.fixture.whenStable();
    (
      harness.fixture.nativeElement.querySelector(
        '[data-test="book-selector-trigger"]',
      ) as HTMLButtonElement
    ).click();
    await harness.fixture.whenStable();
    const pendingClear = [...harness.fixture.nativeElement.querySelectorAll('button')].find(
      (button: HTMLButtonElement) => button.textContent?.includes('Clear book filter'),
    ) as HTMLButtonElement;
    expect(pendingClear).toBeDefined();
    pendingClear.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/recipes?keep=yes');
  });

  it('continues sparse book pages when the relationship returns a cursor', async () => {
    await setup({ recipes: [recipes[0]], cursor: 'next' });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes?bookId=book-1', RecipeList);
    await harness.fixture.whenStable();
    await wait(0);
    getBookRecipes.mockResolvedValueOnce({ recipes: [recipes[1]], cursor: undefined });
    component.loadMore();
    await harness.fixture.whenStable();
    expect(getBookRecipes).toHaveBeenLastCalledWith('book-1', 20, 'next', expect.any(AbortSignal));
    expect(component.allRecipes().map((recipe) => recipe.id)).toEqual(['1', '2']);
  });

  it('settles the initial gate once when the URL changes before book hydration finishes', async () => {
    const resolvers = new Map<string, (value: Book) => void>();
    await setup();
    getBookById.mockImplementation(
      (id: string) => new Promise<Book>((resolve) => resolvers.set(id, resolve)),
    );
    const harness = await RouterTestingHarness.create();
    const firstNavigation = harness.navigateByUrl('/recipes?bookId=first', RecipeList);
    await wait(10);
    const secondNavigation = harness.navigateByUrl('/recipes?bookId=second', RecipeList);
    await wait(0);
    resolvers.get('second')?.({ ...book, id: 'second' });
    const component = await secondNavigation;
    await harness.fixture.whenStable();
    expect(component.bookId()).toBe('second');
    expect(getBookRecipes).toHaveBeenCalledWith('second', 20, undefined, expect.any(AbortSignal));
    resolvers.get('first')?.({ ...book, id: 'first' });
    await firstNavigation;
  });

  it('does not release the initial gate from stale A readiness after navigating to B', async () => {
    let releaseReady!: () => void;
    const ready = new Promise<void>((resolve) => (releaseReady = resolve));
    const resolvers = new Map<string, Array<(value: Book) => void>>();
    await setup();
    auth.waitForReady.mockReturnValue(ready);
    getBookById.mockImplementation(
      (id: string) =>
        new Promise<Book>((resolve) => {
          const pending = resolvers.get(id) ?? [];
          pending.push(resolve);
          resolvers.set(id, pending);
        }),
    );
    const harness = await RouterTestingHarness.create();
    const initialNavigation = harness.navigateByUrl('/recipes?bookId=A', RecipeList);
    await wait(0);
    const currentNavigation = harness.navigateByUrl('/recipes?bookId=B', RecipeList);
    await wait(0);
    releaseReady();
    await vi.waitFor(() => expect(resolvers.get('B')).toHaveLength(1));
    expect(getBookRecipes).not.toHaveBeenCalled();

    resolvers.get('B')?.[0]({ ...book, id: 'B' });
    await currentNavigation;
    await harness.fixture.whenStable();
    expect(getBookRecipes).toHaveBeenCalledWith('B', 20, undefined, expect.any(AbortSignal));
    resolvers.get('A')?.[0]({ ...book, id: 'A' });
    await initialNavigation;
  });

  it('ignores stale A-to-B-to-A transition completions', async () => {
    const resolvers = new Map<string, Array<(value: Book) => void>>();
    await setup();
    getBookById.mockImplementation(
      (id: string) =>
        new Promise<Book>((resolve) => {
          const pending = resolvers.get(id) ?? [];
          pending.push(resolve);
          resolvers.set(id, pending);
        }),
    );
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await harness.navigateByUrl('/recipes?bookId=A', RecipeList);
    await wait(0);
    await harness.navigateByUrl('/recipes?bookId=B', RecipeList);
    await wait(0);
    await harness.navigateByUrl('/recipes?bookId=A', RecipeList);
    await vi.waitFor(() => expect(resolvers.get('A')).toHaveLength(2));

    resolvers.get('A')?.[1]({ ...book, id: 'A' });
    await harness.fixture.whenStable();
    expect(component.bookId()).toBe('A');
    await vi.waitFor(() => expect(getBookRecipes).toHaveBeenCalledOnce());

    resolvers.get('A')?.[0]({ ...book, id: 'A' });
    resolvers.get('B')?.[0]({ ...book, id: 'B' });
    await harness.fixture.whenStable();
    expect(getBookRecipes).toHaveBeenCalledOnce();
  });

  it('does not load recipes after logout during book hydration', async () => {
    let resolveBook!: (value: Book) => void;
    await setup();
    getBookById.mockReturnValue(new Promise<Book>((resolve) => (resolveBook = resolve)));
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/recipes?bookId=outside-catalog', RecipeList);
    await wait(0);
    auth.isAuthenticated.set(false);
    resolveBook({ ...book, id: 'outside-catalog' });
    await navigation;
    await harness.fixture.whenStable();
    expect(getBookRecipes).not.toHaveBeenCalled();
    expect(getRecipes).not.toHaveBeenCalled();
  });

  it('marks an expired pending book unavailable without clearing the URL', async () => {
    await setup();
    getBookById.mockResolvedValueOnce({
      ...book,
      id: 'expired',
      status: 'PENDING_DELETE',
      undoUntil: 1,
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes?bookId=expired', RecipeList);
    await harness.fixture.whenStable();
    expect(getBookRecipes).not.toHaveBeenCalled();
    (
      harness.fixture.nativeElement.querySelector(
        '[data-test="book-selector-trigger"]',
      ) as HTMLButtonElement
    ).click();
    await harness.fixture.whenStable();
    expect((harness.fixture.nativeElement as HTMLElement).textContent).toContain(
      'This book is unavailable.',
    );
    expect(TestBed.inject(Router).url).toContain('bookId=expired');
  });

  it('loads a pending-delete book and reconciles its undo restoration', async () => {
    await setup({ recipes: [], cursor: undefined });
    const pending = {
      ...book,
      status: 'PENDING_DELETE' as const,
      undoUntil: Math.floor(Date.now() / 1000) + 10,
    };
    getBookById.mockResolvedValueOnce({ ...pending, id: 'pending-id' });
    getBookRecipes.mockResolvedValueOnce({ recipes: [], cursor: undefined });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes?bookId=pending-id', RecipeList);
    await harness.fixture.whenStable();
    expect(component.bookFilterState()).toBe('pending');
    expect(getBookRecipes).toHaveBeenCalledWith(
      'pending-id',
      20,
      undefined,
      expect.any(AbortSignal),
    );
    const restored = { ...book, status: 'ACTIVE' as const };
    TestBed.inject(RecipeDeletionCoordinator).restoredResource.set({
      kind: 'book',
      id: book.id,
      operationId: 'book-restore',
      resource: restored,
    });
    await harness.fixture.whenStable();
    expect(component.bookCatalog.books()).toContainEqual(restored);
  });

  it('uses one unfiltered load when the selected book is deleted', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes?bookId=book-1', RecipeList);
    await harness.fixture.whenStable();
    const management = harness.fixture.debugElement.query(By.directive(RecipeListBookManagement))
      .componentInstance as RecipeListBookManagement;
    const before = getRecipes.mock.calls.length;
    await management.delete(book);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(getRecipes.mock.calls.length - before).toBe(1);
    expect(getBookRecipes.mock.calls.length).toBe(1);
  });

  it('restores focus to the selector trigger when selecting and clearing a book', async () => {
    await setup();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    await vi.waitFor(() =>
      expect(
        (harness.fixture.nativeElement as HTMLElement).querySelector(
          '[data-test="book-selector-trigger"]',
        ),
      ).not.toBeNull(),
    );
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    component.selectBook('book-1', true);
    await harness.fixture.whenStable();
    await wait(20);
    expect(focus).toHaveBeenCalled();
    expect(document.activeElement).toBe(
      (harness.fixture.nativeElement as HTMLElement).querySelector(
        '[data-test="book-selector-trigger"]',
      ),
    );
    expect(component.search()).toBe('');
    const callsAfterSelect = focus.mock.calls.length;
    component.clearBookFilter();
    await harness.fixture.whenStable();
    await wait(20);
    expect(focus.mock.calls.length).toBeGreaterThan(callsAfterSelect);
    expect(document.activeElement).toBe(
      (harness.fixture.nativeElement as HTMLElement).querySelector(
        '[data-test="book-selector-trigger"]',
      ),
    );
    focus.mockRestore();
  });
});
