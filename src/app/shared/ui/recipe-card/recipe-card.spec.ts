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
  status: 'ACTIVE',
};

describe('RecipeCard', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecipeCard],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders the rounded clipped card rail, content, detail link, and focus ring', async () => {
    const fixture = TestBed.createComponent(RecipeCard);
    fixture.componentRef.setInput('recipe', sample);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const article = el.querySelector('article');
    const link = el.querySelector('a');

    expect(article?.classList.contains('rounded-2xl')).toBe(true);
    expect(article?.classList.contains('overflow-hidden')).toBe(true);
    expect(link?.classList.contains('border-l-[3px]')).toBe(true);
    expect(link?.classList.contains('outline-2')).toBe(true);
    expect(link?.classList.contains('outline-offset-[-2px]')).toBe(true);
    expect(link?.classList.contains('focus-visible:outline-leaf/50')).toBe(true);
    expect(el.textContent).toContain('Test Stew');
    expect(el.textContent).toContain('2 ingredients');
    expect(el.textContent).toContain('4 servings');

    expect(link?.getAttribute('href')).toBe('/recipes/abc-123');
  });
});
