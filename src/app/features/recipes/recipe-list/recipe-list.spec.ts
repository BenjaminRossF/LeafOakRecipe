import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeList from './recipe-list';

const recipes: Recipe[] = [
  {
    id: '1',
    userId: 'u1',
    title: 'Alpha Soup',
    portion_number: 2,
    ingredients: [{ name: 'Water', quantity: 1, unit: 'cup' }],
    steps: ['Boil water.'],
  },
  {
    id: '2',
    userId: 'u2',
    title: 'Beta Bread',
    portion_number: 4,
    ingredients: [{ name: 'Flour', quantity: 2, unit: 'cup' }],
    steps: ['Knead dough.'],
  },
];

describe('RecipeList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes', component: RecipeList }]),
        {
          provide: RECIPE_API,
          useValue: {
            getRecipes: async () => ({ recipes, cursor: undefined }),
            getRecipeById: async () => undefined,
            createRecipe: async () => ({
              id: 'new',
              userId: 'u',
              title: '',
              portion_number: 1,
              ingredients: [],
              steps: [],
            }),
            updateRecipe: async () => ({
              id: '1',
              userId: 'u',
              title: '',
              portion_number: 1,
              ingredients: [],
              steps: [],
            }),
          },
        },
      ],
    }).compileComponents();
  });

  it('renders recipe cards after load', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Alpha Soup');
    expect(el.textContent).toContain('Beta Bread');
    expect(el.querySelectorAll('app-recipe-card').length).toBe(2);
  });

  it('filters by search query', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();

    component.search.set('bread');
    await harness.fixture.whenStable();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Beta Bread');
    expect(el.textContent).not.toContain('Alpha Soup');
  });
});
