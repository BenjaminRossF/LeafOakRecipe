import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { BOOK_API } from '@app/core/api/book-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { ToastService } from '@app/core/toast/toast.service';
import { Recipe } from '@app/core/models/recipe';
import { afterEach } from 'vitest';
import { App } from './app';
import { routes, createRecipeAndRedirect, requireAuthenticated } from './app.routes';

@Component({ template: '' })
class RecipesStub {}

describe('recipe route guards', () => {
  afterEach(async () => {
    try {
      TestBed.inject(ToastService).dismiss();
    } catch {
      // No app-scoped toast service was created by guard-only tests.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('redirects anonymous navigation without touching the API', async () => {
    const auth = createAuth(false, false);
    const createRecipe = vi.fn();
    await configure(auth, createRecipe);

    const result = await TestBed.runInInjectionContext(() => requireAuthenticated());

    expect(result.toString()).toBe('/recipes');
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('waits for pending auth and still avoids the API when anonymous', async () => {
    let resolveReady!: () => void;
    const auth = createAuth(false, true);
    auth.waitForReady.mockReturnValue(new Promise<void>((resolve) => (resolveReady = resolve)));
    const createRecipe = vi.fn();
    await configure(auth, createRecipe);
    const resultPromise = TestBed.runInInjectionContext(() => requireAuthenticated());

    expect(createRecipe).not.toHaveBeenCalled();
    resolveReady();
    const result = await resultPromise;
    expect(result.toString()).toBe('/recipes');
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('allows authenticated navigation to preserve create and redirect behavior', async () => {
    const auth = createAuth(true, false);
    const recipe = { id: 'created' };
    const createRecipe = vi.fn().mockResolvedValue(recipe);
    await configure(auth, createRecipe);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const result = await TestBed.runInInjectionContext(() => createRecipeAndRedirect());

    expect(result).toBe(false);
    expect(createRecipe).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/recipes', 'created'], { state: { isNew: true } });
  });

  it('short-circuits anonymous navigation through the real lazy create route', async () => {
    const auth = createAuth(false, false);
    const createRecipe = vi.fn();
    await configureIntegration(auth, createRecipe, undefined, [
      routes.find((route) => route.path === 'recipes/new')!,
      { path: 'recipes', component: RecipesStub },
    ]);
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/recipes/new');

    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('short-circuits pending navigation before the real create guard runs', async () => {
    let resolveReady!: () => void;
    const auth = createAuth(false, true);
    auth.waitForReady.mockReturnValue(new Promise<void>((resolve) => (resolveReady = resolve)));
    const createRecipe = vi.fn();
    await configureIntegration(auth, createRecipe, undefined, [
      routes.find((route) => route.path === 'recipes/new')!,
      { path: 'recipes', component: RecipesStub },
    ]);
    const harness = await RouterTestingHarness.create();

    const navigation = harness.navigateByUrl('/recipes/new');
    expect(createRecipe).not.toHaveBeenCalled();
    resolveReady();
    await navigation;

    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('uses the real lazy create route for an authenticated session', async () => {
    const auth = createAuth(true, false);
    const created = {
      id: 'created',
      userId: 'u1',
      title: 'New',
      portion_number: 1,
      ingredients: [],
      steps: [],
      status: 'ACTIVE',
    };
    const createRecipe = vi.fn().mockResolvedValue(created);
    await configureIntegration(auth, createRecipe, created, [
      routes.find((route) => route.path === 'recipes/new')!,
      { path: 'recipes/:id', component: RecipesStub },
    ]);
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/recipes/new');
    await harness.fixture.whenStable();

    expect(createRecipe).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Router).url).toBe('/recipes/created');
    expect(harness.routeNativeElement).not.toBeNull();
  });

  it('keeps one eager Undo toast after detail destruction and reconciles the list', async () => {
    const recipe: Recipe = {
      id: 'recipe-7',
      userId: 'u1',
      title: 'Forest Toast',
      portion_number: 2,
      ingredients: [],
      steps: [],
      status: 'ACTIVE',
    };
    let status: Recipe['status'] = 'ACTIVE';
    const auth = createAuth(true, false);
    const api = {
      getRecipeById: vi.fn().mockImplementation(async () => ({ ...recipe, status, books: [] })),
      getRecipes: vi.fn().mockImplementation(async () => ({
        recipes: status === 'ACTIVE' ? [{ ...recipe, status }] : [],
        cursor: undefined,
      })),
      updateRecipe: vi.fn(),
      deleteRecipe: vi.fn().mockImplementation(async () => {
        status = 'PENDING_DELETE';
        return { ...recipe, status };
      }),
      undoDeleteRecipe: vi.fn().mockImplementation(async () => {
        status = 'ACTIVE';
        return { ...recipe, status };
      }),
    };
    await configureAppShell(auth, api);
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/recipes/recipe-7');
    await fixture.whenStable();

    (
      fixture.nativeElement.querySelector('[data-test="delete-recipe"]') as HTMLButtonElement
    ).click();
    await fixture.whenStable();

    expect(api.deleteRecipe).toHaveBeenCalledOnce();
    expect(router.url).toBe('/recipes');
    expect(fixture.nativeElement.querySelector('[data-test="recipe-detail"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-test="toast"]')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('[data-test="toast"]')?.textContent).toContain(
      '“Forest Toast” was deleted.',
    );

    (
      fixture.nativeElement.querySelector('[data-test="toast-action"]') as HTMLButtonElement
    ).click();
    await fixture.whenStable();

    expect(api.undoDeleteRecipe).toHaveBeenCalledOnce();
    expect(api.getRecipes).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('[data-test="recipe-list"]')?.textContent).toContain(
      'Forest Toast',
    );
  });
});

function createAuth(authenticated: boolean, loading: boolean) {
  return {
    isLoading: signal(loading),
    isAuthenticated: signal(authenticated),
    userEmail: signal<string | null>(null),
    login: vi.fn(),
    logout: vi.fn(),
    onLogout: vi.fn(() => () => undefined),
    waitForReady: vi.fn().mockResolvedValue(undefined),
  };
}

async function configure(
  auth: ReturnType<typeof createAuth>,
  createRecipe: ReturnType<typeof vi.fn>,
) {
  await TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: auth },
      { provide: RECIPE_API, useValue: { createRecipe } },
      { provide: BOOK_API, useValue: { getBooks: vi.fn().mockResolvedValue({ books: [] }) } },
    ],
  }).compileComponents();
}

async function configureIntegration(
  auth: ReturnType<typeof createAuth>,
  createRecipe: ReturnType<typeof vi.fn>,
  created = {
    id: 'created',
    userId: 'u1',
    title: 'New',
    portion_number: 1,
    ingredients: [],
    steps: [],
    status: 'ACTIVE',
  },
  integrationRoutes = routes,
) {
  await TestBed.configureTestingModule({
    providers: [
      provideRouter(integrationRoutes, withComponentInputBinding()),
      { provide: AuthService, useValue: { ...auth, userId: signal('u1') } },
      {
        provide: RECIPE_API,
        useValue: {
          createRecipe,
          getRecipes: vi.fn().mockResolvedValue({ recipes: [], cursor: undefined }),
          getRecipeById: vi.fn().mockResolvedValue(created),
          updateRecipe: vi.fn(),
        },
      },
      {
        provide: USER_API,
        useValue: { getUserById: vi.fn().mockResolvedValue({ id: 'u1', name: 'Cook' }) },
      },
      { provide: BOOK_API, useValue: { getBooks: vi.fn().mockResolvedValue({ books: [] }) } },
    ],
  }).compileComponents();
}

async function configureAppShell(
  auth: ReturnType<typeof createAuth>,
  api: {
    getRecipeById: ReturnType<typeof vi.fn>;
    getRecipes: ReturnType<typeof vi.fn>;
    updateRecipe: ReturnType<typeof vi.fn>;
    deleteRecipe: ReturnType<typeof vi.fn>;
    undoDeleteRecipe: ReturnType<typeof vi.fn>;
  },
) {
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      { provide: AuthService, useValue: { ...auth, userId: signal('u1') } },
      { provide: RECIPE_API, useValue: api },
      { provide: USER_API, useValue: { getUserById: vi.fn().mockResolvedValue(undefined) } },
      { provide: BOOK_API, useValue: { getBooks: vi.fn().mockResolvedValue({ books: [] }) } },
    ],
  }).compileComponents();
}
