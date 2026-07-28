import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API, NewRecipe } from '@app/core/api/recipe-api';
import { Recipe } from '@app/core/models/recipe';
import RecipeForm from './recipe-form';

describe('RecipeForm', () => {
  let lastSubmitted: NewRecipe | undefined;
  let createdId = 0;

  beforeEach(async () => {
    lastSubmitted = undefined;
    createdId = 42;
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'recipes/new', component: RecipeForm },
            {
              path: 'recipes/:id',
              loadComponent: () => import('../recipe-detail/recipe-detail'),
            },
          ],
          withComponentInputBinding(),
        ),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => [],
            getById: async (id: number) =>
              lastSubmitted ? ({ id, ...lastSubmitted } as Recipe) : undefined,
            create: async (draft: NewRecipe) => {
              lastSubmitted = draft;
              return { id: createdId, ...draft };
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('renders the form with name, description, and one empty ingredient (with price)', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('input#recipe-name')).not.toBeNull();
    expect(el.querySelector('textarea#recipe-description')).not.toBeNull();
    expect(el.querySelectorAll('[data-test="ingredient-row"]').length).toBe(1);
    // Ingredient row should contain a price input
    expect(el.querySelector('input[id^="ingredient-price-"]')).not.toBeNull();
  });

  it('blocks submit and surfaces an error summary when required fields are empty', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    const submit = harness.routeNativeElement!.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    submit.click();
    await harness.fixture.whenStable();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Please fix the following errors');
    expect(lastSubmitted).toBeUndefined();
  });

  it('submits a valid form, computes price from ingredients, and navigates to the new recipe', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    component.model.set({
      name: 'New Soup',
      description: 'A test soup',
      ingredients: [
        { name: 'Water', quantity: 2, price: 3.0 },
        { name: 'Salt', quantity: 1, price: 4.5 },
      ],
    });
    await harness.fixture.whenStable();

    await component.onSubmit();
    await harness.fixture.whenStable();

    // Total price should be 3.0 + 4.5 = 7.5
    expect(lastSubmitted).toEqual({
      name: 'New Soup',
      description: 'A test soup',
      price: 7.5,
      ingredients: [
        { name: 'Water', quantity: 2 },
        { name: 'Salt', quantity: 1 },
      ],
    });

    // Detail page must render the created recipe (proves navigation + binding work).
    const detailEl = harness.routeNativeElement as HTMLElement;
    expect(detailEl.textContent).toContain('New Soup');
  });

  it('displays the computed total as a read-only value', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    component.model.set({
      name: 'Simple',
      description: 'Test',
      ingredients: [
        { name: 'A', quantity: 1, price: 2.5 },
        { name: 'B', quantity: 2, price: 3.25 },
      ],
    });
    await harness.fixture.whenStable();

    const el = harness.routeNativeElement as HTMLElement;
    // Should show the total $5.75 somewhere on the page
    expect(el.textContent).toContain('5.75');
  });
});

describe('RecipeForm (api error path)', () => {
  it('surfaces a user-friendly error when api.create rejects', async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'recipes/new', component: RecipeForm }],
          withComponentInputBinding(),
        ),
        {
          provide: RECIPE_API,
          useValue: {
            getAll: async () => [],
            getById: async () => undefined,
            create: async () => {
              throw new Error('boom');
            },
          },
        },
      ],
    }).compileComponents();

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    component.model.set({
      name: 'New Soup',
      description: 'A test soup',
      ingredients: [{ name: 'Water', quantity: 2, price: 5.0 }],
    });
    await harness.fixture.whenStable();

    await component.onSubmit();
    await harness.fixture.whenStable();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Could not save the recipe');
  });
});
