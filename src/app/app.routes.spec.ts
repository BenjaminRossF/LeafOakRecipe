import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { routes, createRecipeAndRedirect, requireAuthenticated } from './app.routes';
import RecipeList from './features/recipes/recipe-list/recipe-list';

@Component({ template: '' })
class RecipesStub {}

describe('recipe route guards', () => {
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
});

function createAuth(authenticated: boolean, loading: boolean) {
  return {
    isLoading: signal(loading),
    isAuthenticated: signal(authenticated),
    userEmail: signal<string | null>(null),
    login: vi.fn(),
    logout: vi.fn(),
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
    ],
  }).compileComponents();
}
