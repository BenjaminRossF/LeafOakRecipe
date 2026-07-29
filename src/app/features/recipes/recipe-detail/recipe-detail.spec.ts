import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Recipe } from '@app/core/models/recipe';
import RecipeDetail from './recipe-detail';

const recipe: Recipe = {
  id: '7',
  userId: 'u1',
  title: 'Forest Toast',
  portion_number: 2,
  ingredients: [
    { name: 'Mushrooms', quantity: 200, unit: 'g' },
    { name: 'Bread', quantity: 2, unit: 'cup' },
  ],
  steps: ['Toast the bread.', 'Add mushrooms.'],
};

describe('RecipeDetail', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'recipes/:id', component: RecipeDetail }],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        {
          provide: RECIPE_API,
          useValue: {
            getRecipes: async () => ({ recipes: [recipe], cursor: undefined }),
            getRecipeById: async (id: string) => (id === '7' ? recipe : undefined),
            createRecipe: async () => ({ id: 'new', userId: 'u', title: '', portion_number: 1, ingredients: [], steps: [] }),
            updateRecipe: async () => ({ id: '7', userId: 'u', title: '', portion_number: 1, ingredients: [], steps: [] }),
          },
        },
        { provide: USER_API, useValue: { createUser: async () => ({ id: 'u', name: '', email: '' }), getUserById: async () => undefined } },
        { provide: AuthService, useValue: { isAuthenticated: signal(false), isLoading: signal(false), userId: signal('u1'), login: () => Promise.resolve(), logout: () => Promise.resolve(), getCachedToken: () => null } },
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
    expect(el.textContent).toContain("isn't in the pantry");
  });
});
