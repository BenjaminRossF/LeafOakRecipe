import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeDetail from './recipe-detail';

const recipe: Recipe = {
  id: 7,
  name: 'Forest Toast',
  description: 'Mushrooms on bread.',
  price: 10,
  ingredients: [
    { name: 'Mushrooms', quantity: 200 },
    { name: 'Bread', quantity: 2 },
  ],
};

describe('RecipeDetail', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            {
              path: 'recipes/:id',
              component: RecipeDetail,
            },
          ],
          withComponentInputBinding(),
        ),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => [recipe],
            getById: async (id: number) => (id === 7 ? recipe : undefined),
          },
        },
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
