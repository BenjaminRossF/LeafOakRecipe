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

  it('renders the form with name, description, price, and one empty ingredient', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('input#recipe-name')).not.toBeNull();
    expect(el.querySelector('textarea#recipe-description')).not.toBeNull();
    expect(el.querySelector('input#recipe-price')).not.toBeNull();
    expect(el.querySelectorAll('[data-test="ingredient-row"]').length).toBe(1);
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

  it('submits a valid form, calls create, and navigates to the new recipe', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes/new', RecipeForm);
    await harness.fixture.whenStable();

    component.model.set({
      name: 'New Soup',
      description: 'A test soup',
      price: 6.5,
      ingredients: [{ name: 'Water', quantity: 2 }],
    });
    await harness.fixture.whenStable();

    await component.onSubmit();
    await harness.fixture.whenStable();

    expect(lastSubmitted).toEqual({
      name: 'New Soup',
      description: 'A test soup',
      price: 6.5,
      ingredients: [{ name: 'Water', quantity: 2 }],
    });

    // Detail page must render the created recipe (proves navigation + binding work).
    const detailEl = harness.routeNativeElement as HTMLElement;
    expect(detailEl.textContent).toContain('New Soup');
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
      price: 6.5,
      ingredients: [{ name: 'Water', quantity: 2 }],
    });
    await harness.fixture.whenStable();

    await component.onSubmit();
    await harness.fixture.whenStable();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Could not save the recipe');
  });
});
