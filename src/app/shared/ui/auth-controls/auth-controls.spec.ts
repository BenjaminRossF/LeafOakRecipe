import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { AuthControls } from './auth-controls';
import { AuthService } from '@app/core/auth/auth.service';

const mockAuth = (overrides = {}) => ({
  isLoading: signal(false),
  isAuthenticated: signal(false),
  userId: signal<string | null>(null),
  login: () => Promise.resolve(),
  logout: () => Promise.resolve(),
  ...overrides,
});

describe('AuthControls', () => {
  let fixture: ComponentFixture<AuthControls>;
  const el = () => fixture.nativeElement as HTMLElement;

  it('shows Log in when unauthenticated', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: mockAuth() }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().textContent).toContain('Log in');
  });

  it('shows Log out when authenticated', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: mockAuth({ isAuthenticated: signal(true), userId: signal('abc12345') }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().textContent).toContain('Log out');
  });

  it('has aria-busy during loading', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: mockAuth({ isLoading: signal(true) }) },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});
