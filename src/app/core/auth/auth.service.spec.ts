import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, throwError, Subject } from 'rxjs';
import { OidcSecurityService, PublicEventsService, EventTypes } from 'angular-auth-oidc-client';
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
  userData: { sub: 'user-123', email: 'person@example.com' },
  accessToken: 'access-token',
  idToken: 'id-token',
  ...overrides,
});

const createOidcMock = (overrides = {}) => ({
  checkAuth: vi.fn(() => of(checkAuthResult())),
  authorize: vi.fn(),
  logoff: vi.fn(() => of(null)),
  forceRefreshSession: vi.fn(() => of({ isAuthenticated: true })),
  getAccessToken: vi.fn(() => of('access-token')),
  getIdToken: vi.fn(() => of('id-token')),
  ...overrides,
});

const createRouterMock = () => ({
  url: '/recipes/42',
  navigateByUrl: vi.fn().mockResolvedValue(true),
});

let publicEvents$: Subject<{ type: EventTypes; value?: unknown }>;
let publicEventsMock: ReturnType<typeof createPublicEventsMock>;

const createPublicEventsMock = () => {
  publicEvents$ = new Subject<{ type: EventTypes; value?: unknown }>();
  return {
    registerForEvents: vi.fn(() => publicEvents$),
  };
};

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
    publicEventsMock = createPublicEventsMock();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: routerMock },
        { provide: OidcSecurityService, useValue: oidcMock },
        { provide: PublicEventsService, useValue: publicEventsMock },
      ],
    });
  };

  it('sets authenticated state from checkAuth result', () => {
    configure();
    const service = TestBed.inject(AuthService);
    expect(oidcMock.checkAuth).toHaveBeenCalledOnce();
    expect(service.isAuthenticated()).toBe(true);
    expect(service.userId()).toBe('user-123');
    expect(service.userEmail()).toBe('person@example.com');
    expect(service.isLoading()).toBe(false);
    expect(service.getCachedToken()).toBe('id-token');
  });

  it('waits for the initial session check before allowing API requests', async () => {
    const checkAuth$ = new Subject<ReturnType<typeof checkAuthResult>>();
    configure({ checkAuth: vi.fn(() => checkAuth$) });

    const service = TestBed.inject(AuthService);
    let ready = false;
    const readyPromise = service.waitForReady().then(() => (ready = true));

    await Promise.resolve();
    expect(ready).toBe(false);

    checkAuth$.next(checkAuthResult());
    await readyPromise;
    expect(ready).toBe(true);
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
    expect(service.userEmail()).toBeNull();
    expect(service.isLoading()).toBe(false);
    expect(service.getCachedToken()).toBeNull();
  });

  it('does not mark the user authenticated when checkAuth reports authenticated without tokens', () => {
    const checkAuth$ = new Subject<ReturnType<typeof checkAuthResult>>();
    configure({
      checkAuth: vi.fn(() => checkAuth$),
    });
    const service = TestBed.inject(AuthService);
    checkAuth$.next(checkAuthResult());
    expect(service.userEmail()).toBe('person@example.com');
    checkAuth$.next(
      checkAuthResult({
        isAuthenticated: true,
        userData: { sub: 'user-123' },
        accessToken: null,
        idToken: null,
      }),
    );
    expect(service.isAuthenticated()).toBe(false);
    expect(service.getCachedToken()).toBeNull();
    expect(service.userId()).toBeNull(); // round-2: userId must not survive a token-less result
    expect(service.userEmail()).toBeNull();
  });

  it('clears state and stops loading when checkAuth fails', () => {
    const checkAuth$ = new Subject<ReturnType<typeof checkAuthResult>>();
    configure({
      checkAuth: vi.fn(() => checkAuth$),
    });
    const service = TestBed.inject(AuthService);
    checkAuth$.next(checkAuthResult());
    expect(service.userEmail()).toBe('person@example.com');
    checkAuth$.error(new Error('token exchange failed'));
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
    expect(service.userEmail()).toBeNull();
    expect(service.isLoading()).toBe(false);
    expect(console.error).toHaveBeenCalledWith('[AuthService] OIDC check failed');
  });

  it.each([undefined, null, '', '   ', 42, {}, ['person@example.com']])(
    'does not expose an invalid email claim (%s)',
    (email) => {
      configure({
        checkAuth: vi.fn(() => of(checkAuthResult({ userData: { sub: 'user-123', email } }))),
      });
      const service = TestBed.inject(AuthService);

      expect(service.userEmail()).toBeNull();
      expect(service.userId()).toBe('user-123');
    },
  );

  it('never falls back to an email claim for userId', () => {
    configure({
      checkAuth: vi.fn(() => of(checkAuthResult({ userData: { email: 'person@example.com' } }))),
    });
    const service = TestBed.inject(AuthService);

    expect(service.userEmail()).toBe('person@example.com');
    expect(service.userId()).toBeNull();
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
    expect(service.userEmail()).toBe('person@example.com');
    service.logout();
    expect(oidcMock.logoff).toHaveBeenCalledOnce();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
    expect(service.userEmail()).toBeNull();
    expect(service.getCachedToken()).toBeNull();
  });

  it('logout clears the stored return path', () => {
    configure();
    const service = TestBed.inject(AuthService);
    sessionStorage.setItem('authReturnPath', '/recipes/7');
    service.logout();
    expect(sessionStorage.getItem('authReturnPath')).toBeNull();
  });

  it('refreshToken resolves true and caches the refreshed token when the session refreshes', async () => {
    configure({
      forceRefreshSession: vi.fn(() =>
        of({ isAuthenticated: true, idToken: 'new-id-token', accessToken: 'new-access-token' }),
      ),
      getIdToken: vi.fn(() => of('new-id-token')),
    });
    const service = TestBed.inject(AuthService);
    await expect(service.refreshToken()).resolves.toBe(true);
    expect(service.getCachedToken()).toBe('new-id-token');
    expect(service.isAuthenticated()).toBe(true);
    expect(service.userId()).toBe('user-123'); // unchanged — the sub never changes on refresh
    expect(service.userEmail()).toBe('person@example.com');
    expect(oidcMock.forceRefreshSession).toHaveBeenCalledOnce();
  });

  it('refreshToken resolves false and clears auth state when the refresh fails', async () => {
    configure({ forceRefreshSession: vi.fn(() => throwError(() => new Error('refresh failed'))) });
    const service = TestBed.inject(AuthService);
    expect(service.getCachedToken()).toBe('id-token'); // primed by the default checkAuth mock
    expect(service.userEmail()).toBe('person@example.com');
    await expect(service.refreshToken()).resolves.toBe(false);
    expect(service.getCachedToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
    expect(service.userEmail()).toBeNull();
  });

  it('catches a renewed token that lands during the poll window', async () => {
    // forceRefreshSession short-circuits while the library's own renew is running
    // and re-reads the same storage ({ isAuthenticated: true } with no new token);
    // the renewed token lands ~250 ms later. Real timers per repo convention.
    configure({
      forceRefreshSession: vi.fn(() => of({ isAuthenticated: true })),
      getIdToken: vi.fn().mockReturnValueOnce(of('id-token')).mockReturnValue(of('new-id-token')),
    });
    const service = TestBed.inject(AuthService);
    await expect(service.refreshToken()).resolves.toBe(true);
    expect(service.getCachedToken()).toBe('new-id-token');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('does not cache a stale token when no refresh actually occurred', async () => {
    // The API rejected the token, but forceRefreshSession "succeeds" by re-reading
    // the same storage (silent-renew no-op), no new token ever arrives, and no
    // SilentRenewStarted event is visible. Poll window elapses (~1 s, real timers)
    // → the session is declared dead.
    configure({ forceRefreshSession: vi.fn(() => of({ isAuthenticated: true })) });
    const service = TestBed.inject(AuthService);
    await expect(service.refreshToken()).resolves.toBe(false);
    expect(service.getCachedToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
  });

  it('waits out an in-flight silent renew instead of declaring the session dead', async () => {
    // The periodic silent renew started BEFORE the API 401 (so the persistent
    // constructor subscription already saw SilentRenewStarted), and its token lands
    // AFTER the ~1 s poll window. The event-gated defer must extend the wait.
    let renewed = false;
    configure({
      forceRefreshSession: vi.fn(() => of({ isAuthenticated: true })),
      getIdToken: vi.fn(() => of(renewed ? 'new-id-token' : 'id-token')),
    });
    const service = TestBed.inject(AuthService);
    publicEvents$.next({ type: EventTypes.SilentRenewStarted });
    setTimeout(() => {
      renewed = true;
      publicEvents$.next({ type: EventTypes.NewAuthenticationResult });
    }, 1150);
    await expect(service.refreshToken()).resolves.toBe(true);
    expect(service.getCachedToken()).toBe('new-id-token');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('declares the session dead after an in-flight silent renew fails', async () => {
    configure({
      forceRefreshSession: vi.fn(() => of({ isAuthenticated: true })),
      getIdToken: vi.fn(() => of('id-token')),
    });
    const service = TestBed.inject(AuthService);
    publicEvents$.next({ type: EventTypes.SilentRenewStarted });
    setTimeout(() => publicEvents$.next({ type: EventTypes.SilentRenewFailed }), 1150);
    await expect(service.refreshToken()).resolves.toBe(false);
    expect(service.getCachedToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
  });

  it('defers the failure when forceRefreshSession throws during an in-flight silent renew', async () => {
    // Throw arm of the same contract (round-2 AWS finding: "throw/absent result"):
    // even an outright force-refresh failure must not clear state while the
    // library's own renew is still running.
    let renewed = false;
    configure({
      forceRefreshSession: vi.fn(() => throwError(() => new Error('refresh failed'))),
      getIdToken: vi.fn(() => of(renewed ? 'new-id-token' : 'id-token')),
    });
    const service = TestBed.inject(AuthService);
    publicEvents$.next({ type: EventTypes.SilentRenewStarted });
    setTimeout(() => {
      renewed = true;
      publicEvents$.next({ type: EventTypes.NewAuthenticationResult });
    }, 300);
    await expect(service.refreshToken()).resolves.toBe(true);
    expect(service.getCachedToken()).toBe('new-id-token');
  });

  it('resolves false without throwing when a token getter rejects', async () => {
    // readTokenFromLibrary() never-rejects (round-3 Angular hardening, regression
    // test added in round 4): a storage read failure yields null, so the poll and
    // defer loops continue instead of throwing, and refreshToken() keeps its
    // never-reject Promise<boolean> contract.
    configure({
      getIdToken: vi.fn(() => throwError(() => new Error('storage read failed'))),
    });
    const service = TestBed.inject(AuthService);
    await expect(service.refreshToken()).resolves.toBe(false);
    expect(service.getCachedToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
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
      expect(service.userEmail()).toBeNull();
    } finally {
      (environment as { cognito?: unknown }).cognito = originalCognito;
    }
  });
});
