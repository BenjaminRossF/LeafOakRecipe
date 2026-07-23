import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeList from './recipe-list';

const recipes: Recipe[] = [
  {
    id: 1,
    name: 'Alpha Soup',
    description: 'First',
    price: 5,
    ingredients: [{ name: 'Water', quantity: 1 }],
  },
  {
    id: 2,
    name: 'Beta Bread',
    description: 'Second',
    price: 4,
    ingredients: [{ name: 'Flour', quantity: 2 }],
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
            getAll: async () => recipes,
            getById: async () => undefined,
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
