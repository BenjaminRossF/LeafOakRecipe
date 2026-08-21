import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { vi } from 'vitest';
import { AuthControls } from './auth-controls';
import { AuthService } from '@app/core/auth/auth.service';

const mockAuth = (overrides: Record<string, unknown> = {}) => ({
  isLoading: signal(false),
  isAuthenticated: signal(false),
  userId: signal<string | null>(null),
  userEmail: signal<string | null>(null),
  login: vi.fn(),
  logout: vi.fn(),
  ...overrides,
});

describe('AuthControls', () => {
  let fixture: ComponentFixture<AuthControls>;
  const el = () => fixture.nativeElement as HTMLElement;

  it('shows Log in when unauthenticated', async () => {
    const auth = mockAuth();
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().textContent).toContain('Log in');
    expect(el().textContent).not.toContain('Log out');
    expect(el().textContent).not.toContain('abc12345');
  });

  it('renders a closed account disclosure with the email and no subject ID', async () => {
    const auth = mockAuth({
      isAuthenticated: signal(true),
      userId: signal('abc12345'),
      userEmail: signal('cook@example.com'),
    });
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: auth,
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    const trigger = el().querySelector('button[aria-controls="account-disclosure-panel"]');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#account-disclosure-panel')).toBeNull();
    expect(el().textContent).not.toContain('cook@example.com');
    expect(el().textContent).not.toContain('abc12345');

    trigger?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(el().textContent).toContain('cook@example.com');
    expect(el().textContent).toContain('Email:');
    expect(el().textContent).toContain('Log out');
    expect(el().querySelector('svg[lucideuser]')).not.toBeNull();
  });

  it('logs out through the disclosure button', async () => {
    const auth = mockAuth({ isAuthenticated: signal(true) });
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();

    el()
      .querySelector('button[aria-controls="account-disclosure-panel"]')
      ?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    el().querySelector('button:not([aria-controls])')?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const auth = mockAuth({ isAuthenticated: signal(true) });
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    const trigger = el().querySelector(
      'button[aria-controls="account-disclosure-panel"]',
    ) as HTMLButtonElement;
    trigger.click();
    await fixture.whenStable();
    const panel = el().querySelector('#account-disclosure-panel') as HTMLDivElement;
    panel.focus();
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(el().querySelector('#account-disclosure-panel')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes when authentication becomes false', async () => {
    const isAuthenticated = signal(true);
    const auth = mockAuth({ isAuthenticated });
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    el()
      .querySelector('button[aria-controls="account-disclosure-panel"]')
      ?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    isAuthenticated.set(false);
    await fixture.whenStable();
    expect(el().querySelector('#account-disclosure-panel')).toBeNull();
    expect(el().textContent).toContain('Log in');
  });

  it('closes when clicking outside the disclosure', async () => {
    const auth = mockAuth({ isAuthenticated: signal(true) });
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();

    const trigger = el().querySelector(
      'button[aria-controls="account-disclosure-panel"]',
    ) as HTMLButtonElement;
    trigger.click();
    await fixture.whenStable();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await fixture.whenStable();

    expect(el().querySelector('#account-disclosure-panel')).toBeNull();
  });

  it('uses a safe fallback when no email is available', async () => {
    const auth = mockAuth({ isAuthenticated: signal(true) });
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    el()
      .querySelector('button[aria-controls="account-disclosure-panel"]')
      ?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();
    expect(el().textContent).toContain('Account email unavailable');
    expect(el().textContent).not.toContain('undefined');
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
