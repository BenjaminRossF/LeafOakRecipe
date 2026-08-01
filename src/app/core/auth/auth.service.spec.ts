import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { environment } from '@environments/environment';

const store: Record<string, string> = {};
const sessionStore: Record<string, string> = {};

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
  },
  writable: true,
});
Object.defineProperty(globalThis, 'sessionStorage', {
  value: {
    getItem: (k: string) => sessionStore[k] ?? null,
    setItem: (k: string, v: string) => {
      sessionStore[k] = v;
    },
    removeItem: (k: string) => {
      delete sessionStore[k];
    },
    clear: () => {
      Object.keys(sessionStore).forEach((k) => delete sessionStore[k]);
    },
  },
  writable: true,
});
vi.stubGlobal('crypto', {
  subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer) },
  getRandomValues: (arr: Uint8Array) => {
    for (let i = 0; i < arr.length; i++) arr[i] = i % 256;
    return arr;
  },
  randomUUID: () => '00000000-0000-0000-0000-000000000000',
});
vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));

const checkAuthResult = (overrides = {}) => ({
  isAuthenticated: true,
  userData: { sub: 'user-123' },
  accessToken: 'access-token',
  idToken: 'id-token',
  ...overrides,
});

const createOidcMock = (overrides = {}) => ({
  checkAuth: vi.fn(() => of(checkAuthResult())),
  authorize: vi.fn(),
  logoff: vi.fn(() => of(null)),
  forceRefreshSession: vi.fn(() => of({ isAuthenticated: true })),
  ...overrides,
});

const createRouterMock = () => ({
  url: '/recipes/42',
  navigateByUrl: vi.fn().mockResolvedValue(true),
});

describe('AuthService', () => {
  let oidcMock: ReturnType<typeof createOidcMock>;
  let routerMock: ReturnType<typeof createRouterMock>;

  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  const configure = (oidcOverrides = {}) => {
    oidcMock = createOidcMock(oidcOverrides);
    routerMock = createRouterMock();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: routerMock },
        { provide: OidcSecurityService, useValue: oidcMock },
      ],
    });
  };

  it('sets authenticated state from checkAuth result', () => {
    configure();
    const service = TestBed.inject(AuthService);
    expect(oidcMock.checkAuth).toHaveBeenCalledOnce();
    expect(service.isAuthenticated()).toBe(true);
    expect(service.userId()).toBe('user-123');
    expect(service.isLoading()).toBe(false);
    expect(service.getCachedToken()).toBe('id-token');
  });

  it('clears state when checkAuth reports unauthenticated', () => {
    configure({
      checkAuth: vi.fn(() =>
        of(
          checkAuthResult({
            isAuthenticated: false,
            userData: null,
            accessToken: null,
            idToken: null,
          }),
        ),
      ),
    });
    const service = TestBed.inject(AuthService);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
    expect(service.isLoading()).toBe(false);
    expect(service.getCachedToken()).toBeNull();
  });

  it('clears state and stops loading when checkAuth fails', () => {
    configure({ checkAuth: vi.fn(() => throwError(() => new Error('token exchange failed'))) });
    const service = TestBed.inject(AuthService);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
    expect(service.isLoading()).toBe(false);
  });

  it('navigates to the stored return path after successful auth', () => {
    sessionStorage.setItem('authReturnPath', '/recipes/7');
    configure();
    TestBed.inject(AuthService);
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/recipes/7');
    expect(sessionStorage.getItem('authReturnPath')).toBeNull();
  });

  it('login stores the current URL as return path and calls authorize', () => {
    configure();
    const service = TestBed.inject(AuthService);
    service.login();
    expect(sessionStorage.getItem('authReturnPath')).toBe('/recipes/42');
    expect(oidcMock.authorize).toHaveBeenCalledOnce();
  });

  it('login does not overwrite an existing return path', () => {
    sessionStorage.setItem('authReturnPath', '/recipes/7');
    configure({
      checkAuth: vi.fn(() =>
        of(
          checkAuthResult({
            isAuthenticated: false,
            userData: null,
            accessToken: null,
            idToken: null,
          }),
        ),
      ),
    });
    const service = TestBed.inject(AuthService);
    service.login();
    expect(sessionStorage.getItem('authReturnPath')).toBe('/recipes/7');
    expect(oidcMock.authorize).toHaveBeenCalledOnce();
  });

  it('logout clears state and calls logoff', () => {
    configure();
    const service = TestBed.inject(AuthService);
    expect(service.isAuthenticated()).toBe(true);
    service.logout();
    expect(oidcMock.logoff).toHaveBeenCalledOnce();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
    expect(service.getCachedToken()).toBeNull();
  });

  it('logout clears the stored return path', () => {
    configure();
    const service = TestBed.inject(AuthService);
    sessionStorage.setItem('authReturnPath', '/recipes/7');
    service.logout();
    expect(sessionStorage.getItem('authReturnPath')).toBeNull();
  });

  it('refreshToken resolves true when the session refreshes', async () => {
    configure();
    const service = TestBed.inject(AuthService);
    await expect(service.refreshToken()).resolves.toBe(true);
  });

  it('refreshToken resolves false when the refresh fails', async () => {
    configure({ forceRefreshSession: vi.fn(() => throwError(() => new Error('refresh failed'))) });
    const service = TestBed.inject(AuthService);
    await expect(service.refreshToken()).resolves.toBe(false);
  });

  it('getCachedToken returns null before any token is cached', () => {
    configure({
      checkAuth: vi.fn(() =>
        of(
          checkAuthResult({
            isAuthenticated: false,
            userData: null,
            accessToken: null,
            idToken: null,
          }),
        ),
      ),
    });
    expect(TestBed.inject(AuthService).getCachedToken()).toBeNull();
  });

  it('skips OIDC entirely when cognito is not configured (local dev)', () => {
    const originalCognito = environment.cognito;
    (environment as { cognito?: unknown }).cognito = undefined;
    try {
      configure();
      const service = TestBed.inject(AuthService);
      expect(oidcMock.checkAuth).not.toHaveBeenCalled();
      expect(service.isLoading()).toBe(false);
      expect(service.isAuthenticated()).toBe(false);
    } finally {
      (environment as { cognito?: unknown }).cognito = originalCognito;
    }
  });
});
