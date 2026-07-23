import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecipeCard } from './recipe-card';
import { Recipe } from '@app/core/models/recipe';

const sample: Recipe = {
  id: 42,
  name: 'Test Stew',
  description: 'A hearty bowl for cold evenings.',
  price: 12.5,
  ingredients: [
    { name: 'Potato', quantity: 3 },
    { name: 'Onion', quantity: 1 },
  ],
};

describe('RecipeCard', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecipeCard],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders meta, title, description and links to detail', async () => {
    const fixture = TestBed.createComponent(RecipeCard);
    fixture.componentRef.setInput('recipe', sample);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Test Stew');
    expect(el.textContent).toContain('A hearty bowl');
    expect(el.textContent).toContain('2 ingredients');
    expect(el.textContent).toMatch(/\$12\.50/);

    const link = el.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/recipes/42');
  });
});
