import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Header } from './header';
import { AuthService } from '@app/core/auth/auth.service';

describe('Header', () => {
  let fixture: ComponentFixture<Header>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: signal(false), isLoading: signal(false), userId: signal(null), login: () => Promise.resolve(), logout: () => Promise.resolve(), getCachedToken: () => null } },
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
});
