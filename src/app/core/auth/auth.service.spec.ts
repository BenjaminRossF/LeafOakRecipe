import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';

const store: Record<string, string> = {};
const sessionStore: Record<string, string> = {};

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
    clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
  },
  writable: true,
});
Object.defineProperty(globalThis, 'sessionStorage', {
  value: {
    getItem: (k: string) => sessionStore[k] ?? null,
    setItem: (k: string, v: string) => { sessionStore[k] = v; },
    removeItem: (k: string) => { delete sessionStore[k]; },
    clear: () => { Object.keys(sessionStore).forEach((k) => delete sessionStore[k]); },
  },
  writable: true,
});
vi.stubGlobal('crypto', {
  subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer) },
  getRandomValues: (arr: Uint8Array) => { for (let i = 0; i < arr.length; i++) arr[i] = i % 256; return arr; },
  randomUUID: () => '00000000-0000-0000-0000-000000000000',
});
vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));

describe('AuthService', () => {
  beforeAll(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it('sets isLoading(false) when no cognito config (local dev)', () => {
    const service = TestBed.inject(AuthService);
    expect(service.isLoading()).toBe(false);
  });

  it('getCachedToken returns null when no cache', () => {
    expect(TestBed.inject(AuthService).getCachedToken()).toBeNull();
  });

  it('logout clears state', async () => {
    const service = TestBed.inject(AuthService);
    await service.logout();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
  });
});

describe('AuthService getCachedToken boundaries', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('returns token when expiresAt is 5min 1sec in the future', () => {
    const service = TestBed.inject(AuthService);
    (service as any).tokenCache = { token: 't', expiresAt: Date.now() + 5 * 60 * 1000 + 1000 };
    expect(service.getCachedToken()).toBe('t');
  });

  it('returns null when expiresAt is exactly 5min in future (buffer boundary)', () => {
    const service = TestBed.inject(AuthService);
    (service as any).tokenCache = { token: 't', expiresAt: Date.now() + 5 * 60 * 1000 };
    expect(service.getCachedToken()).toBeNull();
  });

  it('returns null when expiresAt is in the past', () => {
    const service = TestBed.inject(AuthService);
    (service as any).tokenCache = { token: 't', expiresAt: Date.now() - 1000 };
    expect(service.getCachedToken()).toBeNull();
  });
});
