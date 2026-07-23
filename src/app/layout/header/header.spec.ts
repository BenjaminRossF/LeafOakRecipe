import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Header } from './header';

describe('Header', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders brand and recipes nav link', async () => {
    const fixture = TestBed.createComponent(Header);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('LeafOak');
    const link = el.querySelector('nav a[href="/recipes"]');
    expect(link).toBeTruthy();
    expect(link?.textContent?.trim()).toContain('Recipes');
  });
});
