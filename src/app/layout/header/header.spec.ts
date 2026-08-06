import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Header } from './header';
import { AuthService } from '@app/core/auth/auth.service';

describe('Header', () => {
  let fixture: ComponentFixture<Header>;
  let isAuthenticated: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    isAuthenticated = signal(false);
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated,
            isLoading: signal(false),
            userId: signal<string | null>(null),
            login: () => Promise.resolve(),
            logout: () => Promise.resolve(),
            getCachedToken: () => null,
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Header);
    fixture.detectChanges();
  });

  it('renders brand', () => {
    expect(fixture.nativeElement.textContent).toContain('LeafOak');
  });

  it('does not show New recipe when unauthenticated', () => {
    expect(fixture.nativeElement.textContent).not.toContain('New recipe');
  });

  it('shows New recipe linking to /recipes/new when authenticated', () => {
    isAuthenticated.set(true);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector(
      'a[href="/recipes/new"]',
    ) as HTMLAnchorElement | null;
    expect(link).not.toBeNull();
    expect(link?.textContent).toContain('New recipe');
  });
});
