import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecipeCard } from './recipe-card';
import { Recipe } from '@app/core/models/recipe';

const sample: Recipe = {
  id: 'abc-123',
  userId: 'user-1',
  title: 'Test Stew',
  portion_number: 4,
  ingredients: [
    { name: 'Potato', quantity: 3, unit: 'cup' },
    { name: 'Onion', quantity: 1, unit: 'cup' },
  ],
  steps: ['Boil potatoes.', 'Add onions.'],
};

describe('RecipeCard', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecipeCard],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders title, ingredients count, servings, and links to detail', async () => {
    const fixture = TestBed.createComponent(RecipeCard);
    fixture.componentRef.setInput('recipe', sample);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Test Stew');
    expect(el.textContent).toContain('2 ingredients');
    expect(el.textContent).toContain('4 servings');

    const link = el.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/recipes/abc-123');
  });
});
