import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { vi } from 'vitest';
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
            userEmail: signal<string | null>(null),
            login: vi.fn(),
            logout: vi.fn(),
            getCachedToken: () => null,
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Header);
    fixture.detectChanges();
  });

  it('renders brand', () => {
    expect(fixture.nativeElement.textContent).toContain('Oak Recipe');
    expect(fixture.nativeElement.textContent).not.toContain('LeafOak');
  });

  it('only exposes the brand link and account controls', () => {
    isAuthenticated.set(true);
    fixture.detectChanges();
    const links = (fixture.nativeElement as HTMLElement).querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toContain('Oak Recipe');
    expect(fixture.nativeElement.textContent).not.toContain('Recipes');
    expect(fixture.nativeElement.textContent).not.toContain('New recipe');
    expect(fixture.nativeElement.textContent).not.toContain('abc12345');
  });
});
