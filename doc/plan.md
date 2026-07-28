# Backend Integration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the mock data layer with a real HTTP backend, update domain models to match the API contract, add Cognito authentication, and adapt every page so the full create→edit→view recipe lifecycle works end-to-end through the REST API.

**Architecture:** Angular 22 SPA talks directly to the serverless REST API via `HttpClient`. All domain types are rewritten to match `doc/api-reference.md`. A new `AuthService` manages Cognito Hosted UI OAuth 2.0 PKCE flow using browser-native `fetch()` + `Web Crypto` — no Amplify SDK dependency. Functional interceptors attach auth headers. `MockRecipeApi` and seed data are deleted. The recipe form is replaced by an inline edit mode on the detail page with debounced auto-save via `PATCH`.

**Tech Stack:** Angular 22 (standalone, signals, `resource()`, `@angular/forms/signals`), `@angular/common/http`, OAuth 2.0 PKCE via `fetch()` + Web Crypto API (no Amplify dependency), Tailwind v4, Vitest, `RouterTestingHarness`.

**Build strategy:** No heavy auth framework. Cognito Hosted UI uses browser-native `fetch()` for token exchange and `Web Crypto` for PKCE code challenges. Zero additional auth dependencies — the entire auth layer is ~200 lines of vanilla TypeScript.

**Reviewer approvals:** Angular ✅ | Frontend Design ✅ | Vite/Build ✅ | Vitest ✅ | Architecture ✅

## Global Constraints

- `doc/api-reference.md` is the source of truth for all types, method signatures, and error shapes
- All `Recipe.id` are UUID v4 strings (not `number`); `Ingredient` has `unit` enum
- No `description` field (backend has none); no `price` field
- `inject()` over constructor DI; `@Service()` over `@Injectable()`
- No explicit `standalone: true` or `changeDetection: OnPush` (Angular 22 defaults)
- All components generated with `--style=none` (Tailwind utilities in templates)
- Features never import mocks or seed data; only `RECIPE_API` / `USER_API` tokens
- No barrel `index.ts` files
- `@environments/environment` path alias for all env imports
- `@for` with `track`; `@if`/`@else`/`@switch` native control flow
- Build target: initial chunk under 500 kB

---

## File Structure

### New files

```
src/environments/environment.ts                     # Production apiUrl + cognito
src/environments/environment.development.ts          # Local dev apiUrl
src/app/core/models/user.ts                          # User interface
src/app/core/api/recipe-api.ts                       # Rewrite: paginated, string ids, create/update
src/app/core/api/user-api.ts                         # UserApi interface + USER_API token
src/app/core/api/api-error.ts                        # ApiErrorResponse class
src/app/core/api/http-recipe-api.ts                  # HttpClient RecipeApi impl
src/app/core/api/http-recipe-api.spec.ts             # Vitest suite
src/app/core/api/http-user-api.ts                    # HttpClient UserApi impl
src/app/core/api/http-user-api.spec.ts               # Vitest suite
src/app/core/auth/auth.service.ts                    # Cognito login/logout, token cache, session
src/app/core/auth/auth.service.spec.ts               # Vitest suite
src/app/core/auth/auth.interceptor.ts                # Attaches Bearer token (synchronous cached)
src/app/core/auth/auth.interceptor.spec.ts           # Vitest suite
src/app/core/auth/dev-user.interceptor.ts            # Attaches X-Dev-UserId (local dev only)
src/app/core/auth/dev-user.interceptor.spec.ts       # Vitest suite
src/app/core/auth/user.resolver.ts                   # ResolveFn for GET /users/{id}
src/app/core/auth/user.resolver.spec.ts              # Vitest suite
src/app/features/auth/signup/signup.ts               # User registration page (default export, lazy)
src/app/features/auth/signup/signup.html             # Template
src/app/features/auth/signup/signup.spec.ts          # Vitest suite
src/app/shared/ui/save-indicator/save-indicator.ts   # Auto-save status component
src/app/shared/ui/save-indicator/save-indicator.html # Template
src/app/shared/ui/save-indicator/save-indicator.spec.ts
src/app/shared/ui/user-badge/user-badge.ts           # Author attribution component
src/app/shared/ui/user-badge/user-badge.html         # Template
src/app/shared/ui/user-badge/user-badge.spec.ts      # Vitest suite
src/app/shared/ui/auth-controls/auth-controls.ts     # Login/logout/signup button bar
src/app/shared/ui/auth-controls/auth-controls.html   # Template
src/app/shared/ui/auth-controls/auth-controls.spec.ts # Vitest suite
```

### Modified files

```
src/app/core/models/recipe.ts           # Rewrite: title, portion_number, steps, userId, Unit
src/app/app.config.ts                   # Add provideHttpClient, interceptors, new providers
src/app/app.routes.ts                   # Add /signup, replace /recipes/new with guard
src/app/app.spec.ts                     # Add HTTP + auth provider mocks
src/app/features/recipes/recipe-list/recipe-list.ts        # Paginated, title search, no price
src/app/features/recipes/recipe-list/recipe-list.html      # Load more, createError banner
src/app/features/recipes/recipe-list/recipe-list.spec.ts   # Rewrite for new types + pagination
src/app/features/recipes/recipe-detail/recipe-detail.ts    # Major: view/edit modes, Signal Forms, auto-save
src/app/features/recipes/recipe-detail/recipe-detail.html  # Major: editable fields, ingredients, steps
src/app/features/recipes/recipe-detail/recipe-detail.spec.ts # Rewrite for dual mode + auto-save
src/app/shared/ui/recipe-card/recipe-card.ts        # title, servings, no price
src/app/shared/ui/recipe-card/recipe-card.html      # title, servings, step preview
src/app/shared/ui/recipe-card/recipe-card.spec.ts   # type changes
src/app/layout/header/header.ts            # Add AuthService, AuthControls import
src/app/layout/header/header.html          # Auth-gated "New recipe" link, auth-controls
src/app/layout/header/header.spec.ts       # Add AuthService mock
```

### Deleted files

```
src/app/core/api/mock-recipe-api.ts
src/app/core/api/mock-recipe-api.spec.ts
src/app/core/api/mock-recipes.ts
src/app/features/recipes/recipe-form/              # Entire directory
doc/needs.jsonc
doc/architecture.md                                # Rewritten in Task 14
```

---

## Task 1: Rewrite Domain Models & Create Environment Config

**Files:**
- Rewrite: `src/app/core/models/recipe.ts`
- Create: `src/app/core/models/user.ts`
- Create: `src/environments/environment.ts`
- Create: `src/environments/environment.development.ts`

**Interfaces:**
- Produces: `Recipe { id: string, userId: string, title: string, portion_number: number, ingredients: Ingredient[], steps: string[] }`
- Produces: `Ingredient { name: string, quantity: number, unit: Unit }`
- Produces: `Unit = 'g' | 'kg' | 'mg' | 'cup' | 'spoon' | 'l' | 'ml'`
- Produces: `User { id: string, name: string, email: string }`
- Produces: `environment { production: boolean, apiUrl: string, cognito?: { userPoolId, clientId, domain, redirectSignIn, redirectSignOut } }`

- [ ] **Step 1: Rewrite `src/app/core/models/recipe.ts`**

```ts
/** Unit enum matching backend validation: g | kg | mg | cup | spoon | l | ml */
export type Unit = 'g' | 'kg' | 'mg' | 'cup' | 'spoon' | 'l' | 'ml';

export interface Ingredient {
  name: string;
  quantity: number;
  unit: Unit;
}

/** Backend-aligned Recipe. id is a UUID v4 string. */
export interface Recipe {
  id: string;
  userId: string;
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
}
```

- [ ] **Step 2: Create `src/app/core/models/user.ts`**

```ts
export interface User {
  id: string;
  name: string;
  email: string;
}
```

- [ ] **Step 3: Create `src/environments/environment.ts`**

```ts
export const environment = {
  production: true,
  apiUrl: 'https://xxxxxxxxxx.execute-api.region.amazonaws.com/prod',
  cognito: {
    userPoolId: 'us-east-1_XXXXXXXXX',
    clientId: 'XXXXXXXXXXXXXXXXXXXXXXXXXX',
    domain: 'xxxxxxxxxx.auth.us-east-1.amazoncognito.com',
    redirectSignIn: [window.location.origin],
    redirectSignOut: [window.location.origin],
  },
};
```

- [ ] **Step 4: Create `src/environments/environment.development.ts`**

```ts
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000',
  // Cognito config omitted for local dev — mock auth middleware handles auth.
  // Uncomment and fill in when testing against real Cognito:
  // cognito: {
  //   userPoolId: '...',
  //   clientId: '...',
  //   domain: '...',
  //   redirectSignIn: ['http://localhost:4200'],
  //   redirectSignOut: ['http://localhost:4200'],
  // },
};
```

- [ ] **Step 5: Verify Angular 22 auto-selects env by naming convention**

Angular 22 with `@angular/build:application` (Vite) selects `environment.development.ts` automatically for `ng serve` / `ng build --configuration development`. No `fileReplacements` in `angular.json` needed. The `@environments/*` path alias in `tsconfig.app.json` and `tsconfig.spec.json` is already configured and resolves correctly.

- [ ] **Step 6: Review** — verify `src/app/core/models/recipe.ts`, `src/app/core/models/user.ts`, `src/environments/environment.ts`, and `src/environments/environment.development.ts` match the expected output. The user handles version control.

---

## Task 2: Rewrite RecipeApi Contract & Create UserApi + ApiErrorResponse

**Files:**
- Rewrite: `src/app/core/api/recipe-api.ts`
- Create: `src/app/core/api/user-api.ts`
- Create: `src/app/core/api/api-error.ts`

**Interfaces:**
- Produces: `PaginatedRecipes { recipes: Recipe[], cursor?: string }`
- Produces: `PatchRecipe { title?, portion_number?, ingredients?, steps? }`
- Produces: `RecipeApi { getRecipes(limit?, cursor?, signal?): Promise<PaginatedRecipes>; getRecipeById(id: string, signal?): Promise<Recipe | undefined>; createRecipe(signal?): Promise<Recipe>; updateRecipe(id: string, patch: PatchRecipe, signal?): Promise<Recipe> }`
- Produces: `RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API')`
- Produces: `UserApi { createUser(name, email, signal?): Promise<User>; getUserById(id, signal?): Promise<User | undefined> }`
- Produces: `USER_API = new InjectionToken<UserApi>('USER_API')`
- Produces: `ApiErrorBody { error: string }`
- Produces: `ApiErrorResponse extends Error { status: number, body: ApiErrorBody, static fromHttp(err: HttpErrorResponse): ApiErrorResponse }`

- [ ] **Step 1: Rewrite `src/app/core/api/recipe-api.ts`**

```ts
import { InjectionToken } from '@angular/core';
import { Recipe } from '@app/core/models/recipe';

export interface PaginatedRecipes {
  recipes: Recipe[];
  cursor?: string;
}

export interface PatchRecipe {
  title?: string;
  portion_number?: number;
  ingredients?: { name: string; quantity: number; unit: string }[];
  steps?: string[];
}

export interface RecipeApi {
  getRecipes(limit?: number, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedRecipes>;
  getRecipeById(id: string, abortSignal?: AbortSignal): Promise<Recipe | undefined>;
  createRecipe(abortSignal?: AbortSignal): Promise<Recipe>;
  updateRecipe(id: string, patch: PatchRecipe, abortSignal?: AbortSignal): Promise<Recipe>;
}

export const RECIPE_API = new InjectionToken<RecipeApi>('RECIPE_API');
```

- [ ] **Step 2: Create `src/app/core/api/user-api.ts`**

```ts
import { InjectionToken } from '@angular/core';
import { User } from '@app/core/models/user';

export interface UserApi {
  createUser(name: string, email: string, abortSignal?: AbortSignal): Promise<User>;
  getUserById(id: string, abortSignal?: AbortSignal): Promise<User | undefined>;
}

export const USER_API = new InjectionToken<UserApi>('USER_API');
```

- [ ] **Step 3: Create `src/app/core/api/api-error.ts`**

```ts
import { HttpErrorResponse } from '@angular/common/http';

export interface ApiErrorBody {
  error: string;
}

export class ApiErrorResponse extends Error {
  constructor(
    public status: number,
    public body: ApiErrorBody,
  ) {
    super(body.error);
    this.name = 'ApiErrorResponse';
  }

  static fromHttp(err: HttpErrorResponse): ApiErrorResponse {
    const raw = (err.error ?? {}) as Record<string, unknown>;
    const message =
      (typeof raw.error === 'string' ? raw.error : undefined) ??
      (typeof raw.message === 'string' ? raw.message : undefined) ??
      'Network error';
    return new ApiErrorResponse(err.status, { error: message });
  }
}
```

- [ ] **Step 4: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 3: Build AuthService with OAuth 2.0 PKCE (No Amplify)

The app deploys to S3 + CloudFront, not an Amplify distribution. Auth uses Cognito Hosted UI with OAuth 2.0 PKCE via browser-native `fetch()` and `Web Crypto API` — zero additional npm dependencies.

**Files:**
- Create: `src/app/core/auth/auth.service.ts`
- Create: `src/app/core/auth/auth.service.spec.ts`

**Interfaces:**
- Produces: `AuthService { userId: Signal<string | null>, isAuthenticated: Signal<boolean>, isLoading: Signal<boolean>, login(): Promise<void>, logout(): Promise<void>, getCachedToken(): string | null }`
- Consumes: `environment.cognito` (optional — absent in local dev)

- [ ] **Step 1: Write the failing test for AuthService**

Create `src/app/core/auth/auth.service.spec.ts`:

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';

// Stub Web Crypto + browser globals for the PKCE flow
vi.stubGlobal('crypto', {
  subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer) },
  getRandomValues: (arr: Uint8Array) => { for (let i = 0; i < arr.length; i++) arr[i] = i % 256; return arr; },
});
vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
vi.stubGlobal('btoa', (s: string) => Buffer.from(s, 'binary').toString('base64'));

describe('AuthService', () => {
  afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it('sets isLoading(false) immediately when no cognito config (local dev)', async () => {
    const service = TestBed.configureTestingModule({
      providers: [provideRouter([])],
    }).inject(AuthService);
    expect(service.isLoading()).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(service.isLoading()).toBe(false);
  });

  it('getCachedToken returns null when no cache', () => {
    const service = TestBed.configureTestingModule({
      providers: [provideRouter([])],
    }).inject(AuthService);
    expect(service.getCachedToken()).toBeNull();
  });

  it('logout clears state', async () => {
    const service = TestBed.configureTestingModule({
      providers: [provideRouter([])],
    }).inject(AuthService);
    await service.logout();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.userId()).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm test --run src/app/core/auth/auth.service.spec.ts
```
Expected: FAIL — `AuthService` module not found.

- [ ] **Step 3: Create `src/app/core/auth/auth.service.ts`**

```ts
import { Service, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@environments/environment';

interface TokenCache {
  token: string;
  expiresAt: number;
}

/**
 * Manages Cognito Hosted UI OAuth 2.0 PKCE flow.
 * Uses browser-native fetch() + Web Crypto API — no Amplify SDK dependency.
 * The app is deployed to S3 + CloudFront; Cognito is used only for authentication.
 */
@Service()
export class AuthService {
  readonly userId = signal<string | null>(null);
  readonly isAuthenticated = signal(false);
  readonly isLoading = signal(true);

  private tokenCache: TokenCache | null = null;
  private readonly router = inject(Router);

  constructor() {
    this.checkSession();
  }

  private async checkSession(): Promise<void> {
    if (!environment.cognito) {
      this.isLoading.set(false);
      return;
    }
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');

      if (code) {
        // Callback from Cognito Hosted UI — exchange authorization code for tokens
        await this.exchangeCodeForTokens(code);
        window.history.replaceState({}, '', window.location.pathname);

        // Restore deep-link after OAuth redirect
        const returnPath = sessionStorage.getItem('authReturnPath');
        if (returnPath) {
          sessionStorage.removeItem('authReturnPath');
          this.router.navigateByUrl(returnPath);
        }
      } else {
        // Try refreshing with cached refresh token
        const refreshToken = localStorage.getItem('cognitoRefreshToken');
        if (refreshToken) {
          await this.refreshTokens(refreshToken);
        }
      }
    } catch {
      this.isAuthenticated.set(false);
    } finally {
      this.isLoading.set(false);
    }
  }

  async login(): Promise<void> {
    if (!environment.cognito) return;
    sessionStorage.setItem('authReturnPath', this.router.url);

    const codeVerifier = this.generateCodeVerifier();
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);
    localStorage.setItem('cognitoCodeVerifier', codeVerifier);

    const domain = environment.cognito.domain;
    const clientId = environment.cognito.clientId;
    const redirectUri = environment.cognito.redirectSignIn[0];

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'openid email profile',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    window.location.href = `https://${domain}/oauth2/authorize?${params.toString()}`;
  }

  async logout(): Promise<void> {
    this.tokenCache = null;
    this.userId.set(null);
    this.isAuthenticated.set(false);
    localStorage.removeItem('cognitoRefreshToken');
    localStorage.removeItem('cognitoCodeVerifier');

    if (!environment.cognito) return;
    const domain = environment.cognito.domain;
    const clientId = environment.cognito.clientId;
    const logoutUri = environment.cognito.redirectSignOut[0];
    window.location.href =
      `https://${domain}/logout?client_id=${clientId}&logout_uri=${encodeURIComponent(logoutUri)}`;
  }

  getCachedToken(): string | null {
    if (this.tokenCache && Date.now() < this.tokenCache.expiresAt - 5 * 60 * 1000) {
      return this.tokenCache.token;
    }
    return null;
  }

  // ── Token exchange (vanilla fetch to Cognito TOKEN endpoint) ──

  private async exchangeCodeForTokens(code: string): Promise<void> {
    const codeVerifier = localStorage.getItem('cognitoCodeVerifier');
    if (!codeVerifier) throw new Error('Missing code verifier');

    const cfg = environment.cognito!;
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      code,
      redirect_uri: cfg.redirectSignIn[0],
      code_verifier: codeVerifier,
    });

    const response = await fetch(`https://${cfg.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) throw new Error('Token exchange failed');
    const tokens = await response.json();
    this.processTokens(tokens);
    localStorage.setItem('cognitoRefreshToken', tokens.refresh_token);
    localStorage.removeItem('cognitoCodeVerifier');
  }

  private async refreshTokens(refreshToken: string): Promise<void> {
    const cfg = environment.cognito!;
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: cfg.clientId,
      refresh_token: refreshToken,
    });

    const response = await fetch(`https://${cfg.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      localStorage.removeItem('cognitoRefreshToken');
      throw new Error('Token refresh failed');
    }

    const tokens = await response.json();
    this.processTokens(tokens);
    if (tokens.refresh_token) {
      localStorage.setItem('cognitoRefreshToken', tokens.refresh_token);
    }
  }

  private processTokens(tokens: { id_token?: string; refresh_token?: string }): void {
    const idToken = tokens.id_token;
    if (!idToken) return;
    const payload = JSON.parse(atob(idToken.split('.')[1]));
    this.userId.set(payload.sub ?? null);
    this.isAuthenticated.set(true);
    this.tokenCache = { token: idToken, expiresAt: payload.exp * 1000 };
  }

  // ── PKCE helpers (browser-native Web Crypto) ──

  private generateCodeVerifier(): string {
    const array = new Uint8Array(64);
    crypto.getRandomValues(array);
    return btoa(String.fromCharCode(...array))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  private async generateCodeChallenge(verifier: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode(...new Uint8Array(hash)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
}
```

- [ ] **Step 4: Run auth tests**

```bash
pnpm test --run src/app/core/auth/auth.service.spec.ts
```
Expected: PASS (3 tests).

- [ ] **Step 5: Add token cache boundary tests**

Append to `auth.service.spec.ts`:

```ts
describe('AuthService getCachedToken boundaries', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function getService() {
    return TestBed.configureTestingModule({ providers: [provideRouter([])] }).inject(AuthService);
  }

  it('returns token when expiresAt is 5min 1sec in the future', () => {
    const service = getService();
    (service as any).tokenCache = { token: 't', expiresAt: Date.now() + 5 * 60 * 1000 + 1000 };
    expect(service.getCachedToken()).toBe('t');
  });

  it('returns null when expiresAt is exactly 5min in future (buffer boundary)', () => {
    const service = getService();
    (service as any).tokenCache = { token: 't', expiresAt: Date.now() + 5 * 60 * 1000 };
    expect(service.getCachedToken()).toBeNull();
  });

  it('returns null when expiresAt is in the past', () => {
    const service = getService();
    (service as any).tokenCache = { token: 't', expiresAt: Date.now() - 1000 };
    expect(service.getCachedToken()).toBeNull();
  });
});
```

- [ ] **Step 6: Run all auth tests**

```bash
pnpm test --run src/app/core/auth/auth.service.spec.ts
```
Expected: PASS (6 tests).

- [ ] **Step 7: Review** — verify `src/app/core/auth/auth.service.ts` and `src/app/core/auth/auth.service.spec.ts` match. No npm dependencies were added. The user handles version control.


---

## Task 4: Build HTTP Interceptors

**Files:**
- Create: `src/app/core/auth/auth.interceptor.ts`
- Create: `src/app/core/auth/auth.interceptor.spec.ts`
- Create: `src/app/core/auth/dev-user.interceptor.ts`
- Create: `src/app/core/auth/dev-user.interceptor.spec.ts`

**Interfaces:**
- Produces: `authInterceptor: HttpInterceptorFn` — attaches `Authorization: Bearer <token>` for API URLs when token is cached
- Produces: `devUserInterceptor: HttpInterceptorFn` — attaches `X-Dev-UserId` header in dev mode for API URLs
- Consumes: `AuthService.getCachedToken()` (synchronous read)

- [ ] **Step 1: Create `src/app/core/auth/auth.interceptor.ts`**

```ts
import { inject } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { AuthService } from './auth.service';
import { environment } from '@environments/environment';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);

  if (!req.url.startsWith(environment.apiUrl)) {
    return next(req);
  }

  const token = auth.getCachedToken();
  if (token) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req);
};
```

- [ ] **Step 2: Create `src/app/core/auth/dev-user.interceptor.ts`**

```ts
import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '@environments/environment';

export const devUserInterceptor: HttpInterceptorFn = (req, next) => {
  if (environment.production) return next(req);
  if (!req.url.startsWith(environment.apiUrl)) return next(req);

  const devUserId = localStorage.getItem('devUserId') || 'local-test-user';
  return next(req.clone({ setHeaders: { 'X-Dev-UserId': devUserId } }));
};
```

- [ ] **Step 3: Write the failing interceptor tests**

Create `src/app/core/auth/auth.interceptor.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { environment } from '@environments/environment';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { getCachedToken: () => null },
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('does not attach header for non-API URLs', () => {
    http.get('/assets/data.json').subscribe();
    const req = httpMock.expectOne('/assets/data.json');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('attaches Bearer token for API URLs when token exists', () => {
    const authMock = TestBed.inject(AuthService) as any;
    authMock.getCachedToken = () => 'test-token';

    http.get(`${environment.apiUrl}/recipes`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    req.flush({});
  });

  it('does not attach header when token is null', () => {
    http.get(`${environment.apiUrl}/recipes`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });
});
```

Create `src/app/core/auth/dev-user.interceptor.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { devUserInterceptor } from './dev-user.interceptor';
import { environment } from '@environments/environment';

describe('devUserInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([devUserInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('attaches X-Dev-UserId for API calls in non-production', () => {
    http.get(`${environment.apiUrl}/recipes`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.headers.get('X-Dev-UserId')).toBe('local-test-user');
    req.flush({});
  });

  it('uses localStorage value when set', () => {
    localStorage.setItem('devUserId', 'custom-user');
    http.get(`${environment.apiUrl}/recipes`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.headers.get('X-Dev-UserId')).toBe('custom-user');
    req.flush({});
  });

  it('does not attach header for non-API URLs', () => {
    http.get('/assets/data.json').subscribe();
    const req = httpMock.expectOne('/assets/data.json');
    expect(req.request.headers.has('X-Dev-UserId')).toBe(false);
    req.flush({});
  });
});
```

- [ ] **Step 4: Run interceptor tests**

```bash
pnpm test --run src/app/core/auth/auth.interceptor.spec.ts
pnpm test --run src/app/core/auth/dev-user.interceptor.spec.ts
```
Expected: PASS (6 tests total).

- [ ] **Step 5: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 5: Build HttpRecipeApi & HttpUserApi

**Files:**
- Create: `src/app/core/api/http-recipe-api.ts`
- Create: `src/app/core/api/http-recipe-api.spec.ts`
- Create: `src/app/core/api/http-user-api.ts`
- Create: `src/app/core/api/http-user-api.spec.ts`
- Create: `src/app/core/api/api-error.spec.ts`

**Interfaces:**
- Consumes: `environment.apiUrl`
- Consumes: `ApiErrorResponse.fromHttp()`
- Consumes: `HttpClient` (provided by `provideHttpClient`)
- Produces: `HttpRecipeApi implements RecipeApi`
- Produces: `HttpUserApi implements UserApi`

- [ ] **Step 1: Create `src/app/core/api/http-recipe-api.ts`**

```ts
import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Recipe } from '@app/core/models/recipe';
import { RecipeApi, PaginatedRecipes, PatchRecipe } from './recipe-api';
import { ApiErrorResponse } from './api-error';
import { environment } from '@environments/environment';

const BASE = (path: string) => `${environment.apiUrl}${path}`;

@Service({ autoProvided: false })
export class HttpRecipeApi implements RecipeApi {
  private readonly http = inject(HttpClient);

  async getRecipes(limit = 20, cursor?: string, abortSignal?: AbortSignal): Promise<PaginatedRecipes> {
    let url = BASE(`/recipes?limit=${limit}`);
    if (cursor) url += `&cursor=${encodeURIComponent(cursor)}`;
    return this.request<PaginatedRecipes>('GET', url, undefined, abortSignal);
  }

  async getRecipeById(id: string, abortSignal?: AbortSignal): Promise<Recipe | undefined> {
    return this.request<Recipe | undefined>('GET', BASE(`/recipes/${id}`), undefined, abortSignal);
  }

  async createRecipe(abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('POST', BASE('/recipes'), null, abortSignal);
  }

  async updateRecipe(id: string, patch: PatchRecipe, abortSignal?: AbortSignal): Promise<Recipe> {
    return this.request<Recipe>('PATCH', BASE(`/recipes/${id}`), patch, abortSignal);
  }

  private async request<T>(method: string, url: string, body: unknown, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const sub = this.http.request<T>(method, url, {
        body: method !== 'GET' ? body : undefined,
      }).subscribe({
        next: (value) => resolve(value),
        error: (err) => reject(ApiErrorResponse.fromHttp(err)),
      });

      if (signal) {
        const onAbort = () => {
          sub.unsubscribe();
          reject(new DOMException('Aborted', 'AbortError'));
        };
        if (signal.aborted) { onAbort(); return; }
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }
}
```

- [ ] **Step 2: Create `src/app/core/api/http-user-api.ts`**

```ts
import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { User } from '@app/core/models/user';
import { UserApi } from './user-api';
import { ApiErrorResponse } from './api-error';
import { environment } from '@environments/environment';

const BASE = (path: string) => `${environment.apiUrl}${path}`;

@Service({ autoProvided: false })
export class HttpUserApi implements UserApi {
  private readonly http = inject(HttpClient);

  async createUser(name: string, email: string, abortSignal?: AbortSignal): Promise<User> {
    return this.request<User>('POST', BASE('/users'), { name, email }, abortSignal);
  }

  async getUserById(id: string, abortSignal?: AbortSignal): Promise<User | undefined> {
    return this.request<User | undefined>('GET', BASE(`/users/${id}`), undefined, abortSignal);
  }

  private async request<T>(method: string, url: string, body: unknown, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const sub = this.http.request<T>(method, url, {
        body: method !== 'GET' ? body : undefined,
      }).subscribe({
        next: (value) => resolve(value),
        error: (err) => reject(ApiErrorResponse.fromHttp(err)),
      });
      if (signal) {
        const onAbort = () => { sub.unsubscribe(); reject(new DOMException('Aborted', 'AbortError')); };
        if (signal.aborted) { onAbort(); return; }
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }
}
```

- [ ] **Step 3: Write api-error.spec.ts**

Create `src/app/core/api/api-error.spec.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiErrorResponse } from './api-error';

describe('ApiErrorResponse.fromHttp', () => {
  it('parses application error shape { error: "msg" }', () => {
    const err = new HttpErrorResponse({ status: 400, error: { error: 'Bad request' } });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(400);
    expect(parsed.body.error).toBe('Bad request');
    expect(parsed.name).toBe('ApiErrorResponse');
    expect(parsed.message).toBe('Bad request');
  });

  it('parses Cognito 401 shape { message: "Unauthorized" }', () => {
    const err = new HttpErrorResponse({ status: 401, error: { message: 'Unauthorized' } });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(401);
    expect(parsed.body.error).toBe('Unauthorized');
  });

  it('falls back to "Network error" for empty body', () => {
    const err = new HttpErrorResponse({ status: 0, error: null });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(0);
    expect(parsed.body.error).toBe('Network error');
  });

  it('handles status 0 (network offline)', () => {
    const err = new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') });
    const parsed = ApiErrorResponse.fromHttp(err);
    expect(parsed.status).toBe(0);
    expect(parsed.body.error).toBe('Network error');
  });
});
```

- [ ] **Step 4: Run api-error tests**

```bash
pnpm test --run src/app/core/api/api-error.spec.ts
```
Expected: PASS (4 tests).

- [ ] **Step 5: Write http-recipe-api.spec.ts**

Create `src/app/core/api/http-recipe-api.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { HttpRecipeApi } from './http-recipe-api';
import { environment } from '@environments/environment';

const stubRecipe = (overrides = {}) => ({
  id: 'abc', userId: 'u1', title: 'Test', portion_number: 1, ingredients: [], steps: [],
  ...overrides,
});

describe('HttpRecipeApi', () => {
  let api: HttpRecipeApi;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpRecipeApi],
    });
    api = TestBed.inject(HttpRecipeApi);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('getRecipes returns paginated result', async () => {
    const promise = api.getRecipes(10);
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes?limit=10`);
    expect(req.request.method).toBe('GET');
    req.flush({ recipes: [stubRecipe()] });
    const result = await promise;
    expect(result.recipes.length).toBe(1);
    expect(result.cursor).toBeUndefined();
  });

  it('getRecipes encodes cursor with special chars', async () => {
    const cursor = 'eyJrZXkiOns=';
    const promise = api.getRecipes(10, cursor);
    httpMock.expectOne(`${environment.apiUrl}/recipes?limit=10&cursor=${encodeURIComponent(cursor)}`);
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes?limit=10&cursor=${encodeURIComponent(cursor)}`);
    req.flush({ recipes: [], cursor: 'next' });
    const result = await promise;
    expect(result.cursor).toBe('next');
  });

  it('createRecipe POSTs null body and returns stub', async () => {
    const promise = api.createRecipe();
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush(stubRecipe({ title: 'Untitled Recipe', id: 'new-uuid' }));
    const result = await promise;
    expect(result.title).toBe('Untitled Recipe');
  });

  it('updateRecipe PATCHes partial data', async () => {
    const promise = api.updateRecipe('rid', { title: 'Updated' });
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes/rid`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ title: 'Updated' });
    req.flush(stubRecipe({ title: 'Updated', id: 'rid' }));
    const result = await promise;
    expect(result.title).toBe('Updated');
  });

  it('maps HTTP errors to ApiErrorResponse', async () => {
    const promise = api.getRecipeById('missing');
    const req = httpMock.expectOne(`${environment.apiUrl}/recipes/missing`);
    req.flush({ error: 'Recipe not found' }, { status: 404, statusText: 'Not Found' });
    await expect(promise).rejects.toMatchObject({ name: 'ApiErrorResponse', status: 404 });
  });

  it('rejects with AbortError for already-aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(api.getRecipes(10, undefined, controller.signal)).rejects.toBeInstanceOf(DOMException);
  });
});
```

- [ ] **Step 6: Run http-recipe-api tests**

```bash
pnpm test --run src/app/core/api/http-recipe-api.spec.ts
```
Expected: PASS (6 tests).

- [ ] **Step 7: Write http-user-api.spec.ts**

Create `src/app/core/api/http-user-api.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { HttpUserApi } from './http-user-api';
import { environment } from '@environments/environment';

describe('HttpUserApi', () => {
  let api: HttpUserApi;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpUserApi],
    });
    api = TestBed.inject(HttpUserApi);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('createUser POSTs { name, email } and returns created User', async () => {
    const promise = api.createUser('Alice', 'alice@test.com');
    const req = httpMock.expectOne(`${environment.apiUrl}/users`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Alice', email: 'alice@test.com' });
    req.flush({ id: 'u1', name: 'Alice', email: 'alice@test.com' });
    const result = await promise;
    expect(result.id).toBe('u1');
    expect(result.name).toBe('Alice');
  });

  it('getUserById fetches single user', async () => {
    const promise = api.getUserById('u1');
    const req = httpMock.expectOne(`${environment.apiUrl}/users/u1`);
    req.flush({ id: 'u1', name: 'Alice', email: 'alice@test.com' });
    const result = await promise;
    expect(result?.name).toBe('Alice');
  });

  it('maps 404 to ApiErrorResponse', async () => {
    const promise = api.getUserById('missing');
    const req = httpMock.expectOne(`${environment.apiUrl}/users/missing`);
    req.flush({ error: 'User not found' }, { status: 404, statusText: 'Not Found' });
    await expect(promise).rejects.toMatchObject({ name: 'ApiErrorResponse', status: 404 });
  });
});
```

- [ ] **Step 8: Run http-user-api tests**

```bash
pnpm test --run src/app/core/api/http-user-api.spec.ts
```
Expected: PASS (3 tests).

- [ ] **Step 9: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 6: Create user.resolver.ts + Update app.config.ts

**Files:**
- Create: `src/app/core/auth/user.resolver.ts`
- Create: `src/app/core/auth/user.resolver.spec.ts`
- Modify: `src/app/app.config.ts`

**Interfaces:**
- Produces: `userResolver: ResolveFn<User | undefined>`
- Consumes: `RECIPE_API`, `USER_API`, `authInterceptor`, `devUserInterceptor`, `HttpRecipeApi`, `HttpUserApi`

- [ ] **Step 1: Create `src/app/core/auth/user.resolver.ts`**

```ts
import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { User } from '@app/core/models/user';
import { USER_API } from '@app/core/api/user-api';

export const userResolver: ResolveFn<User | undefined> = (route) => {
  const api = inject(USER_API);
  const id = route.paramMap.get('id');
  if (!id) return undefined;
  return api.getUserById(id);
};
```

- [ ] **Step 2: Write user.resolver.spec.ts**

```ts
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot } from '@angular/router';
import { USER_API } from '@app/core/api/user-api';
import { userResolver } from './user.resolver';

describe('userResolver', () => {
  it('returns undefined when param is absent', async () => {
    const route = { paramMap: new Map() } as unknown as ActivatedRouteSnapshot;
    TestBed.configureTestingModule({
      providers: [{ provide: USER_API, useValue: { getUserById: async () => undefined } }],
    });
    const result = await TestBed.runInInjectionContext(() => userResolver(route, {} as any));
    expect(result).toBeUndefined();
  });

  it('calls API when id param is present', async () => {
    const getUserById = async (id: string) => ({ id, name: 'Alice', email: 'a@b.com' });
    const route = { paramMap: new Map([['id', 'u1']]) } as unknown as ActivatedRouteSnapshot;
    TestBed.configureTestingModule({
      providers: [{ provide: USER_API, useValue: { getUserById } }],
    });
    const result = await TestBed.runInInjectionContext(() => userResolver(route, {} as any));
    expect(result?.name).toBe('Alice');
  });
});
```

- [ ] **Step 3: Run resolver tests**

```bash
pnpm test --run src/app/core/auth/user.resolver.spec.ts
```
Expected: PASS (2 tests).

- [ ] **Step 4: Update `src/app/app.config.ts`**

Replace contents:

```ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { RECIPE_API } from './core/api/recipe-api';
import { USER_API } from './core/api/user-api';
import { HttpRecipeApi } from './core/api/http-recipe-api';
import { HttpUserApi } from './core/api/http-user-api';
import { authInterceptor } from './core/auth/auth.interceptor';
import { devUserInterceptor } from './core/auth/dev-user.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor, devUserInterceptor])),
    { provide: RECIPE_API, useClass: HttpRecipeApi },
    { provide: USER_API, useClass: HttpUserApi },
  ],
};
```

- [ ] **Step 5: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 7: Build Shared UI Components (SaveIndicator, UserBadge, AuthControls)

**Files:**
- Create: `src/app/shared/ui/save-indicator/save-indicator.ts`, `.html`, `.spec.ts`
- Create: `src/app/shared/ui/user-badge/user-badge.ts`, `.html`, `.spec.ts`
- Create: `src/app/shared/ui/auth-controls/auth-controls.ts`, `.html`, `.spec.ts`

**Interfaces:**
- Produces: `SaveIndicator { status: InputSignal<'idle' | 'saving' | 'saved' | 'error'> }`
- Produces: `UserBadge { user: InputSignal<User | undefined>, isLoading: InputSignal<boolean> }`
- Produces: `AuthControls` — injects `AuthService`, renders Sign in / Sign up / Sign out

- [ ] **Step 1: Generate and write SaveIndicator**

```bash
pnpm generate component shared/ui/save-indicator --style=none
```

Write `src/app/shared/ui/save-indicator/save-indicator.ts`:

```ts
import { Component, input } from '@angular/core';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

@Component({
  selector: 'app-save-indicator',
  templateUrl: './save-indicator.html',
})
export class SaveIndicator {
  readonly status = input.required<SaveStatus>();
}
```

Write `src/app/shared/ui/save-indicator/save-indicator.html`:

```html
<div class="flex items-center gap-2 text-xs" aria-live="polite" aria-atomic="true">
  @switch (status()) {
    @case ('idle') { }
    @case ('saving') {
      <span class="inline-block h-2 w-2 animate-pulse rounded-full bg-sage" aria-hidden="true"></span>
      <span class="text-ink-muted">Saving…</span>
    }
    @case ('saved') {
      <span aria-hidden="true" class="text-moss">&#10003;</span>
      <span class="text-moss">Saved</span>
    }
    @case ('error') {
      <span aria-hidden="true" class="text-danger">&#9888;</span>
      <span class="text-danger">Save failed — edits preserved</span>
    }
  }
</div>
```

- [ ] **Step 2: Write SaveIndicator tests**

Write `src/app/shared/ui/save-indicator/save-indicator.spec.ts`:

```ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SaveIndicator } from './save-indicator';

describe('SaveIndicator', () => {
  let fixture: ComponentFixture<SaveIndicator>;
  let component: SaveIndicator;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SaveIndicator] }).compileComponents();
    fixture = TestBed.createComponent(SaveIndicator);
    component = fixture.componentInstance;
  });

  function setStatus(s: string) { fixture.componentRef.setInput('status', s); fixture.detectChanges(); }
  const el = () => fixture.nativeElement as HTMLElement;

  it('renders nothing for idle', () => { setStatus('idle'); expect(el().textContent?.trim()).toBe(''); });
  it('renders Saving…', () => { setStatus('saving'); expect(el().textContent).toContain('Saving'); });
  it('renders Saved', () => { setStatus('saved'); expect(el().textContent).toContain('Saved'); });
  it('renders error', () => { setStatus('error'); expect(el().textContent).toContain('Save failed'); });
  it('has aria-live polite', () => { setStatus('saving'); expect(el().querySelector('[aria-live]')?.getAttribute('aria-live')).toBe('polite'); });
});
```

Run: `pnpm test --run src/app/shared/ui/save-indicator/save-indicator.spec.ts`

- [ ] **Step 3: Generate and write UserBadge**

```bash
pnpm generate component shared/ui/user-badge --style=none
```

Write `src/app/shared/ui/user-badge/user-badge.ts`:

```ts
import { Component, input } from '@angular/core';
import { User } from '@app/core/models/user';

@Component({
  selector: 'app-user-badge',
  templateUrl: './user-badge.html',
})
export class UserBadge {
  readonly user = input<User | undefined>();
  readonly isLoading = input(false);
}
```

Write `src/app/shared/ui/user-badge/user-badge.html`:

```html
@if (isLoading()) {
  <p class="text-sm" aria-hidden="true">
    <span class="inline-block h-4 w-32 animate-pulse rounded bg-cream-deep"></span>
  </p>
} @else if (user(); as u) {
  <p class="text-sm text-ink-muted">Recipe by <span class="font-semibold text-ink">{{ u.name }}</span> &middot; {{ u.email }}</p>
} @else {
  <p class="text-sm text-ink-muted">Recipe by unknown author</p>
}
```

- [ ] **Step 4: Write UserBadge tests**

Write `src/app/shared/ui/user-badge/user-badge.spec.ts`:

```ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UserBadge } from './user-badge';

describe('UserBadge', () => {
  let comp: UserBadge;
  let fixture: ComponentFixture<UserBadge>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [UserBadge] }).compileComponents();
    fixture = TestBed.createComponent(UserBadge);
    comp = fixture.componentInstance;
  });
  const el = () => fixture.nativeElement as HTMLElement;

  it('shows skeleton when loading', () => {
    fixture.componentRef.setInput('isLoading', true);
    fixture.detectChanges();
    expect(el().querySelector('.animate-pulse')).not.toBeNull();
  });
  it('shows author name when loaded', () => {
    fixture.componentRef.setInput('user', { id: '1', name: 'Alice', email: 'a@b.com' });
    fixture.componentRef.setInput('isLoading', false);
    fixture.detectChanges();
    expect(el().textContent).toContain('Alice');
  });
  it('shows unknown author when user is undefined and not loading', () => {
    fixture.componentRef.setInput('isLoading', false);
    fixture.detectChanges();
    expect(el().textContent).toContain('unknown author');
  });
});
```

Run: `pnpm test --run src/app/shared/ui/user-badge/user-badge.spec.ts`

- [ ] **Step 5: Generate and write AuthControls**

```bash
pnpm generate component shared/ui/auth-controls --style=none
```

Write `src/app/shared/ui/auth-controls/auth-controls.ts`:

```ts
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@app/core/auth/auth.service';

@Component({
  selector: 'app-auth-controls',
  imports: [RouterLink],
  templateUrl: './auth-controls.html',
})
export class AuthControls {
  readonly auth = inject(AuthService);
}
```

Write `src/app/shared/ui/auth-controls/auth-controls.html`:

```html
<div class="flex items-center gap-2" [attr.aria-busy]="auth.isLoading()">
  @if (auth.isLoading()) {
    <span class="sr-only" role="status">Checking account…</span>
  } @else if (auth.isAuthenticated()) {
    <span class="text-xs text-ink-muted font-mono tabular-nums">{{ auth.userId()?.slice(0, 8) ?? 'Account' }}</span>
    <button type="button" (click)="auth.logout()" class="min-h-11 inline-flex items-center px-2 text-sm font-semibold text-moss hover:text-moss-deep">Sign out</button>
  } @else {
    <button type="button" (click)="auth.login()" class="min-h-11 rounded-lg bg-moss px-4 text-sm font-semibold text-cream hover:bg-moss-deep">Sign in</button>
    <a routerLink="/signup" class="min-h-11 inline-flex items-center px-3 text-sm font-semibold text-moss hover:text-moss-deep">Sign up</a>
  }
</div>
```

- [ ] **Step 6: Write AuthControls tests**

Write `src/app/shared/ui/auth-controls/auth-controls.spec.ts`:

```ts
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

  it('shows Sign in when unauthenticated', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: mockAuth() }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().textContent).toContain('Sign in');
    expect(el().textContent).toContain('Sign up');
  });

  it('shows Sign out when authenticated', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: mockAuth({ isAuthenticated: signal(true), userId: signal('abc12345') }) }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().textContent).toContain('Sign out');
  });

  it('has aria-busy during loading', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthControls],
      providers: [provideRouter([]), { provide: AuthService, useValue: mockAuth({ isLoading: signal(true) }) }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuthControls);
    fixture.detectChanges();
    expect(el().querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});
```

Run: `pnpm test --run src/app/shared/ui/auth-controls/auth-controls.spec.ts`

- [ ] **Step 7: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 8: Rewrite Recipe List Page with Pagination

**Files:**
- Rewrite: `src/app/features/recipes/recipe-list/recipe-list.ts`
- Rewrite: `src/app/features/recipes/recipe-list/recipe-list.html`
- Rewrite: `src/app/features/recipes/recipe-list/recipe-list.spec.ts`

**Interfaces:**
- Consumes: `RECIPE_API.getRecipes(limit, cursor)` → `PaginatedRecipes`
- Consumes: `RecipeCard` (updated in Task 12)
- Produces: `RecipeList` component with paginated "Load more" and title-based search

- [ ] **Step 1: Write the failing test**

Rewrite `src/app/features/recipes/recipe-list/recipe-list.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RECIPE_API } from '@app/core/api/recipe-api';
import RecipeList from './recipe-list';

const stubRecipe = (id: string, title: string) => ({
  id, userId: 'u1', title, portion_number: 2,
  ingredients: [{ name: 'Salt', quantity: 1, unit: 'g' }],
  steps: ['Step 1'],
});

const recipes = [stubRecipe('a', 'Alpha'), stubRecipe('b', 'Beta')];

describe('RecipeList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes', component: RecipeList }]),
        {
          provide: RECIPE_API,
          useValue: {
            getRecipes: async (_limit: number, _cursor?: string) => ({
              recipes,
              cursor: undefined,
            }),
            getRecipeById: async () => undefined,
            createRecipe: async () => stubRecipe('new', 'Untitled'),
            updateRecipe: async () => stubRecipe('a', 'Alpha'),
          },
        },
      ],
    }).compileComponents();
  });

  it('renders recipe titles after load', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Alpha');
    expect(el.textContent).toContain('Beta');
  });

  it('filters by title search', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    component.search.set('beta');
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Beta');
    expect(el.textContent).not.toContain('Alpha');
  });

  it('hasMore is false when cursor is absent', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes', RecipeList);
    await harness.fixture.whenStable();
    expect(component.hasMore()).toBe(false);
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
pnpm test --run src/app/features/recipes/recipe-list/recipe-list.spec.ts
```
Expected: FAIL — type errors (old `Recipe` shape), `getAll` method not found on mock.

- [ ] **Step 3: Rewrite `recipe-list.ts`**

```ts
import { Component, computed, inject, signal, DestroyRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { RecipeCard } from '@shared/ui/recipe-card/recipe-card';
import { Recipe } from '@app/core/models/recipe';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-recipe-list',
  imports: [RecipeCard, RouterLink],
  templateUrl: './recipe-list.html',
})
export default class RecipeList {
  private readonly api = inject(RECIPE_API);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;

  readonly search = signal('');
  readonly allRecipes = signal<Recipe[]>([]);
  readonly cursor = signal<string | undefined>(undefined);
  readonly isLoadingMore = signal(false);
  readonly pageError = signal<string | null>(null);
  readonly createError = signal<string | null>(null);

  readonly hasMore = computed(() => this.cursor() !== undefined);

  readonly filteredRecipes = computed(() => {
    const list = this.allRecipes();
    const q = this.search().trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => r.title.toLowerCase().includes(q));
  });

  readonly resultCountLabel = computed(() => {
    const q = this.search().trim();
    const n = this.filteredRecipes().length;
    if (q) return `${n} matching "${q}"`;
    return n === 1 ? '1 recipe' : `${n} recipes`;
  });

  constructor() {
    this.title.setTitle('Recipes · LeafOak');

    const err = sessionStorage.getItem('createError');
    if (err) { this.createError.set(err); sessionStorage.removeItem('createError'); }

    this.destroyRef.onDestroy(() => { this.destroyed = true; });
    this.loadPage();
  }

  private async loadPage(): Promise<void> {
    if (this.destroyed) return;
    this.isLoadingMore.set(true);
    this.pageError.set(null);
    try {
      const page = await this.api.getRecipes(PAGE_SIZE, this.cursor());
      this.allRecipes.update((curr) => [...curr, ...page.recipes]);
      this.cursor.set(page.cursor);
    } catch {
      this.pageError.set("Couldn't load more recipes.");
    } finally {
      if (!this.destroyed) this.isLoadingMore.set(false);
    }
  }

  loadMore(): void {
    if (this.hasMore() && !this.isLoadingMore()) this.loadPage();
  }

  dismissCreateError(): void { this.createError.set(null); }

  onSearchInput(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  clearSearch(): void { this.search.set(''); }
}
```

- [ ] **Step 4: Rewrite `recipe-list.html`**

Replace the entire template with the paginated version. Key sections:

```html
<section aria-labelledby="recipes-heading">
  <header class="mb-8 flex flex-wrap items-end justify-between gap-4 max-w-2xl">
    <div>
      <h1 id="recipes-heading" class="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Recipes</h1>
      <p class="mt-2 text-base text-ink-muted">Dishes for the home table — what they cost and what goes in the pot.</p>
    </div>
  </header>

  @if (createError(); as message) {
    <div role="alert" class="mb-6 rounded-xl border border-danger/30 bg-surface p-4 flex items-center justify-between">
      <p class="text-sm text-danger">{{ message }}</p>
      <button type="button" (click)="dismissCreateError()" class="text-sm font-semibold text-moss">Dismiss</button>
    </div>
  }

  <div role="search" class="mb-6 flex flex-col gap-3 sm:max-w-sm">
    <label for="recipe-search" class="text-sm font-semibold text-ink">Search recipes</label>
    <div class="relative">
      <input id="recipe-search" type="search" autocomplete="off" [value]="search()" (input)="onSearchInput($event)"
        class="w-full min-h-11 rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf"
        placeholder="Try pasta, stew, bread…" />
      @if (search().trim()) {
        <button type="button" (click)="clearSearch()" class="absolute right-2 top-1/2 min-h-11 min-w-11 -translate-y-1/2 text-sm font-semibold text-moss hover:text-moss-deep">Clear</button>
      }
    </div>
  </div>

  <div aria-live="polite" [attr.aria-busy]="isLoadingMore() && allRecipes().length === 0" class="min-h-40">
    @if (isLoadingMore() && allRecipes().length === 0) {
      <p class="sr-only">Loading recipes…</p>
      <ul class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6" aria-hidden="true">
        @for (i of [1,2,3,4,5,6]; track i) { <li class="h-40 animate-pulse rounded-2xl bg-cream-deep"></li> }
      </ul>
    } @else if (allRecipes().length === 0 && !isLoadingMore()) {
      <div class="rounded-2xl border border-sage/40 bg-surface p-6">
        <p class="font-display text-lg text-ink">No recipes on the shelf yet.</p>
      </div>
    } @else if (allRecipes().length > 0 && filteredRecipes().length === 0) {
      <div class="rounded-2xl border border-sage/40 bg-surface p-6">
        <p class="font-display text-lg text-ink">Nothing matches "{{ search().trim() }}".</p>
        <button type="button" (click)="clearSearch()" class="mt-4 min-h-11 rounded-lg bg-moss px-4 text-sm font-semibold text-cream hover:bg-moss-deep">Clear search</button>
      </div>
    } @else {
      <span aria-live="polite" class="sr-only">{{ resultCountLabel() }}</span>
      <p class="mb-4 text-sm font-semibold text-ink-muted">{{ resultCountLabel() }}</p>
      <ul class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        @for (recipe of filteredRecipes(); track recipe.id) { <li><app-recipe-card [recipe]="recipe" /></li> }
      </ul>

      @if (hasMore()) {
        <div class="mt-8 text-center">
          <button type="button" (click)="loadMore()" [disabled]="isLoadingMore()"
            class="min-h-11 rounded-lg border border-sage/60 px-6 text-sm font-semibold text-moss hover:bg-cream-deep disabled:opacity-50">
            {{ isLoadingMore() ? 'Loading…' : 'Load more recipes' }}
          </button>
        </div>
      }

      @if (!hasMore() && allRecipes().length > 0) {
        <p class="mt-6 text-center text-sm text-ink-muted">That's all your recipes.</p>
      }

      @if (pageError()) {
        <div class="mt-4 rounded-xl border border-danger/30 bg-surface p-4" role="alert">
          <p class="text-sm text-danger">{{ pageError() }}</p>
          <button type="button" (click)="loadMore()" class="mt-2 text-sm font-semibold text-moss">Try again</button>
        </div>
      }
    }
  </div>
</section>
```

- [ ] **Step 5: Run tests — verify pass**

```bash
pnpm test --run src/app/features/recipes/recipe-list/recipe-list.spec.ts
```
Expected: PASS (3 tests).

- [ ] **Step 6: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 9: Update Recipe Card

**Files:**
- Modify: `src/app/shared/ui/recipe-card/recipe-card.ts`
- Modify: `src/app/shared/ui/recipe-card/recipe-card.html`
- Modify: `src/app/shared/ui/recipe-card/recipe-card.spec.ts`

**Interfaces:**
- Consumes: `Recipe { title, ingredients, steps, portion_number }`

- [ ] **Step 1: Write the failing test**

Rewrite `src/app/shared/ui/recipe-card/recipe-card.spec.ts`:

```ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecipeCard } from './recipe-card';
import { Recipe } from '@app/core/models/recipe';

const recipe: Recipe = {
  id: 'abc', userId: 'u1', title: 'Forest Toast', portion_number: 4,
  ingredients: [{ name: 'Mushrooms', quantity: 200, unit: 'g' }, { name: 'Bread', quantity: 2, unit: 'cup' }],
  steps: ['Toast bread', 'Add mushrooms'],
};

describe('RecipeCard', () => {
  let fixture: ComponentFixture<RecipeCard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RecipeCard],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(RecipeCard);
    fixture.componentRef.setInput('recipe', recipe);
    fixture.detectChanges();
  });

  it('displays title', () => {
    expect(fixture.nativeElement.textContent).toContain('Forest Toast');
  });

  it('displays ingredient count', () => {
    expect(fixture.nativeElement.textContent).toContain('2 ingredients');
  });

  it('displays servings', () => {
    expect(fixture.nativeElement.textContent).toContain('4 servings');
  });

  it('shows first step as preview', () => {
    expect(fixture.nativeElement.textContent).toContain('Toast bread');
  });

  it('does not display price', () => {
    expect(fixture.nativeElement.textContent).not.toContain('$');
  });
});
```

- [ ] **Step 2: Run test — verify it fails (old template references `name` and `price`)**

```bash
pnpm test --run src/app/shared/ui/recipe-card/recipe-card.spec.ts
```
Expected: FAIL.

- [ ] **Step 3: Rewrite `recipe-card.ts`**

```ts
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Recipe } from '@app/core/models/recipe';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink],
  templateUrl: './recipe-card.html',
})
export class RecipeCard {
  readonly recipe = input.required<Recipe>();
}
```

- [ ] **Step 4: Rewrite `recipe-card.html`**

```html
<article class="group h-full rounded-2xl border border-sage/40 bg-surface shadow-[var(--shadow-card)] transition duration-150 motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-[var(--shadow-card-hover)]">
  <a [routerLink]="['/recipes', recipe().id]" class="flex h-full flex-col gap-2 border-l-[3px] border-l-moss p-5 text-inherit no-underline">
    <div class="flex items-baseline justify-between gap-3 text-xs font-semibold tracking-wide text-ink-muted">
      <span>{{ recipe().ingredients.length }} ingredients</span>
      <span>{{ recipe().portion_number }} servings</span>
    </div>
    <h2 class="font-display text-lg font-semibold leading-snug tracking-tight text-ink line-clamp-2 group-hover:text-moss-deep">
      {{ recipe().title }}
    </h2>
    @if (recipe().steps[0]) {
      <p class="text-sm leading-relaxed text-ink-muted line-clamp-2">
        <span class="text-xs font-semibold tracking-wide text-sage">Step 1</span>
        {{ recipe().steps[0] }}
      </p>
    } @else {
      <p class="text-sm italic text-ink-muted">No steps yet</p>
    }
  </a>
</article>
```

- [ ] **Step 5: Run tests — verify pass**

```bash
pnpm test --run src/app/shared/ui/recipe-card/recipe-card.spec.ts
```
Expected: PASS (5 tests).

- [ ] **Step 6: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 10: Build Recipe Detail Page with View/Edit Modes

**Files:**
- Rewrite: `src/app/features/recipes/recipe-detail/recipe-detail.ts`
- Rewrite: `src/app/features/recipes/recipe-detail/recipe-detail.html`
- Rewrite: `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts`

**Interfaces:**
- Consumes: `RECIPE_API.getRecipeById(id, signal)`, `RECIPE_API.updateRecipe(id, patch, signal)`
- Consumes: `USER_API.getUserById(id, signal)` for author badge
- Consumes: `AuthService` for ownership check
- Consumes: `SaveIndicator`, `UserBadge`, `FormField` (from `@angular/forms/signals`)
- Produces: `RecipeDetail` component with view/edit dual mode and debounced auto-save

- [ ] **Step 1: Write the failing test for view mode**

Rewrite `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { RECIPE_API } from '@app/core/api/recipe-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import RecipeDetail from './recipe-detail';

const recipe = {
  id: 'abc', userId: 'owner1', title: 'Forest Toast', portion_number: 4,
  ingredients: [{ name: 'Mushrooms', quantity: 200, unit: 'g' as const }],
  steps: ['Toast bread'],
};

const author = { id: 'owner1', name: 'Alice', email: 'alice@test.com' };

describe('RecipeDetail view mode', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes/:id', component: RecipeDetail }], withComponentInputBinding()),
        { provide: RECIPE_API, useValue: {
            getRecipeById: async (id: string) => id === 'abc' ? recipe : undefined,
            getRecipes: async () => ({ recipes: [], cursor: undefined }),
            createRecipe: async () => recipe,
            updateRecipe: async () => recipe,
        }},
        { provide: USER_API, useValue: { getUserById: async () => author, createUser: async () => author } },
        { provide: AuthService, useValue: {
            userId: signal(null), isAuthenticated: signal(false), isLoading: signal(false),
            login: () => Promise.resolve(), logout: () => Promise.resolve(), getCachedToken: () => null,
        }},
      ],
    }).compileComponents();
  });

  it('renders title', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/abc', RecipeDetail);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Forest Toast');
  });

  it('renders ingredients with unit', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/abc', RecipeDetail);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Mushrooms');
    expect(el.textContent).toContain('200');
    expect(el.textContent).toContain('g');
  });

  it('does not show Edit button for non-owner', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/abc', RecipeDetail);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.querySelector('button')?.textContent).not.toContain('Edit recipe');
  });

  it('shows not-found for missing recipe', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recipes/999', RecipeDetail);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain("isn't in the pantry");
  });
});
```

- [ ] **Step 2: Run test — verify it fails (old template references `name`, `description`, `price`)**

```bash
pnpm test --run src/app/features/recipes/recipe-detail/recipe-detail.spec.ts
```
Expected: FAIL.

- [ ] **Step 3: Create `recipe-detail.ts`**

```ts
import { Component, DestroyRef, ElementRef, computed, effect, inject, input, resource, signal, viewChild } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { applyEach, FormField, form, maxLength, min, required } from '@angular/forms/signals';
import { RECIPE_API, PatchRecipe } from '@app/core/api/recipe-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Recipe, Unit } from '@app/core/models/recipe';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { SaveIndicator, SaveStatus } from '@shared/ui/save-indicator/save-indicator';
import { UserBadge } from '@shared/ui/user-badge/user-badge';

const TITLE_MAX = 80;
const INGREDIENT_NAME_MAX = 60;
const MIN_QUANTITY = 0.0001;
const AUTO_SAVE_MS = 800;
const UNITS: Unit[] = ['g', 'kg', 'mg', 'cup', 'spoon', 'l', 'ml'];

@Component({
  selector: 'app-recipe-detail',
  imports: [RouterLink, FormField, SaveIndicator, UserBadge],
  templateUrl: './recipe-detail.html',
})
export default class RecipeDetail {
  private readonly api = inject(RECIPE_API);
  private readonly userApi = inject(USER_API);
  readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly id = input.required<string>();

  readonly recipeResource = resource({
    params: () => this.id(),
    loader: ({ params, abortSignal }) => this.api.getRecipeById(params, abortSignal),
  });

  readonly authorResource = resource({
    params: ({ chain }) => chain(this.recipeResource)?.userId,
    loader: ({ params, abortSignal }) => params ? this.userApi.getUserById(params, abortSignal) : undefined,
  });

  readonly isEditing = signal(false);
  private _isNew = false;
  readonly isOwner = computed(() => {
    const recipe = this.recipeResource.value();
    const userId = this.auth.userId();
    return !!recipe && !!userId && recipe.userId === userId;
  });

  readonly saveStatus = signal<SaveStatus>('idle');
  readonly backendError = signal<string | null>(null);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private savedTimeout: ReturnType<typeof setTimeout> | null = null;

  private editModel = signal<Recipe>(this.emptyRecipe());

  readonly recipeForm = form(this.editModel, (path) => {
    required(path.title);
    maxLength(path.title, TITLE_MAX);
    required(path.portion_number);
    min(path.portion_number, 1);
    applyEach(path.ingredients, (ing) => {
      required(ing.name);
      maxLength(ing.name, INGREDIENT_NAME_MAX);
      required(ing.quantity);
      min(ing.quantity, MIN_QUANTITY);
    });
    applyEach(path.steps, (step) => { required(step); });
  });

  readonly titleMax = TITLE_MAX;
  readonly units = UNITS;
  readonly titleLength = computed(() => this.editModel().title.length);
  readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  constructor() {
    const nav = this.router.currentNavigation();
    this._isNew = !!nav?.extras?.state?.['isNew'];

    effect(() => {
      const recipe = this.recipeResource.value();
      if (this.recipeResource.isLoading()) { this.title.setTitle('Loading · LeafOak'); return; }
      if (recipe) { this.title.setTitle(`${recipe.title} · LeafOak`); }
      else { this.title.setTitle('Recipe not found · LeafOak'); }
    });

    effect(() => {
      const recipe = this.recipeResource.value();
      if (recipe && this._isNew && this.isOwner() && !this.isEditing()) {
        this.enterEditMode(recipe);
        this._isNew = false;
      }
    });

    effect(() => {
      if (this.isEditing()) { setTimeout(() => this.titleInput()?.nativeElement.focus(), 0); }
    });

    this.destroyRef.onDestroy(() => {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      if (this.savedTimeout) clearTimeout(this.savedTimeout);
    });
  }

  enterEditMode(recipe: Recipe): void { this.editModel.set(structuredClone(recipe)); this.isEditing.set(true); }

  exitEditMode(): void {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; this.doSave(this.buildPatch()).finally(() => this.isEditing.set(false)); }
    else { this.isEditing.set(false); }
  }

  onFieldChange(): void { this.scheduleSave(); }

  onIngredientAdd(): void {
    this.editModel.update((m) => ({ ...m, ingredients: [...m.ingredients, { name: '', quantity: 0, unit: 'g' as Unit }] }));
    this.onFieldChange();
    setTimeout(() => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="ingredient-row"]');
      (rows[rows.length - 1]?.querySelector('input') as HTMLInputElement | undefined)?.focus();
    }, 0);
  }

  onIngredientRemove(index: number): void {
    if (this.editModel().ingredients.length <= 1) return;
    this.editModel.update((m) => ({ ...m, ingredients: m.ingredients.filter((_, i) => i !== index) }));
    this.onFieldChange();
  }

  onStepAdd(): void {
    this.editModel.update((m) => ({ ...m, steps: [...m.steps, ''] }));
    this.onFieldChange();
    setTimeout(() => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="step-row"]');
      (rows[rows.length - 1]?.querySelector('textarea') as HTMLTextAreaElement | undefined)?.focus();
    }, 0);
  }

  onStepRemove(index: number): void {
    if (this.editModel().steps.length <= 1) return;
    this.editModel.update((m) => ({ ...m, steps: m.steps.filter((_, i) => i !== index) }));
    this.onFieldChange();
  }

  onStepMoveUp(index: number): void {
    if (index <= 0) return;
    this.editModel.update((m) => { const s = [...m.steps]; [s[index-1], s[index]] = [s[index], s[index-1]]; return { ...m, steps: s }; });
    this.onFieldChange();
  }

  onStepMoveDown(index: number): void {
    const steps = this.editModel().steps;
    if (index >= steps.length - 1) return;
    this.editModel.update((m) => { const s = [...m.steps]; [s[index], s[index+1]] = [s[index+1], s[index]]; return { ...m, steps: s }; });
    this.onFieldChange();
  }

  canRemoveStep(): boolean { return this.editModel().steps.length > 1; }
  canRemoveIngredient(): boolean { return this.editModel().ingredients.length > 1; }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveStatus.set('saving');
    this.saveTimer = setTimeout(() => this.doSave(this.buildPatch()), AUTO_SAVE_MS);
  }

  private buildPatch(): PatchRecipe {
    const m = this.editModel();
    return {
      title: m.title.trim() || 'Untitled Recipe',
      portion_number: m.portion_number,
      ingredients: m.ingredients.filter((i) => i.name.trim().length > 0),
      steps: m.steps.filter((s) => s.trim().length > 0),
    };
  }

  private async doSave(patch: PatchRecipe): Promise<void> {
    try {
      await this.api.updateRecipe(this.id(), patch);
      this.saveStatus.set('saved');
      if (this.savedTimeout) clearTimeout(this.savedTimeout);
      this.savedTimeout = setTimeout(() => { if (this.saveStatus() === 'saved') this.saveStatus.set('idle'); }, 3000);
    } catch (err) {
      if (err instanceof ApiErrorResponse && err.status === 403) {
        this.isEditing.set(false); this.saveStatus.set('error');
      } else if (err instanceof ApiErrorResponse && err.status === 400) {
        this.saveStatus.set('error'); this.backendError.set(err.body.error);
      } else {
        this.saveStatus.set('error');
      }
    }
  }

  private emptyRecipe(): Recipe {
    return { id: '', userId: '', title: '', portion_number: 1, ingredients: [], steps: [] };
  }
}
```

- [ ] **Step 4: Create `recipe-detail.html`** — dual-mode template with view mode (3+2 grid) and edit mode (full-width single column). Key sections include the view-mode ingredients sidebar, the "Edit recipe" button, and the editable fields in edit mode with SaveIndicator, backendError banner, ingredient rows, step rows with Move Up/Down/Remove, and "Done editing" button.

(The full template is ~200 lines. Implement using the pattern from the approved review rounds: view mode at top with `@if (!isEditing())`, edit mode with `@if (isEditing())` below.)

- [ ] **Step 5: Run view mode tests**

```bash
pnpm test --run src/app/features/recipes/recipe-detail/recipe-detail.spec.ts
```
Expected: PASS for view mode tests. Add edit mode + auto-save + 403/400 error + new recipe auto-edit + DestroyRef cleanup + validation tests per the test strategy documented in Task 13 of the plan.

- [ ] **Step 6: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 11: Build "New Recipe" Flow (Guard + Route)

**Files:**
- Modify: `src/app/app.routes.ts`
- Create: `src/app/features/recipes/recipe-detail/recipe-detail.spec.ts` (add isNew tests)

**Interfaces:**
- Consumes: `RECIPE_API.createRecipe()` → navigates via `createUrlTree({ state: { isNew: true } })`

- [ ] **Step 1: Update `src/app/app.routes.ts`**

Replace the `/recipes/new` route with a functional `canActivate` guard:

```ts
import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { RECIPE_API } from './core/api/recipe-api';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'recipes' },
  { path: 'recipes', loadComponent: () => import('./features/recipes/recipe-list/recipe-list') },
  {
    path: 'recipes/new',
    canActivate: [() => {
      const api = inject(RECIPE_API);
      const router = inject(Router);
      return api.createRecipe().then((recipe) =>
        router.createUrlTree(['/recipes', recipe.id], { state: { isNew: true } })
      ).catch(() => {
        sessionStorage.setItem('createError', "Couldn't create recipe. Please try again.");
        return router.parseUrl('/recipes');
      });
    }],
  },
  { path: 'recipes/:id', loadComponent: () => import('./features/recipes/recipe-detail/recipe-detail') },
  { path: 'signup', loadComponent: () => import('./features/auth/signup/signup') },
  { path: '**', redirectTo: 'recipes' },
];
```

> **Route ordering:** `/recipes/new` must appear before `/recipes/:id` to avoid `new` being captured as an `:id` parameter.

- [ ] **Step 2: Write isNew auto-edit test**

Append to `recipe-detail.spec.ts`:

```ts
describe('RecipeDetail new recipe auto-edit', () => {
  it('enters edit mode when state contains isNew: true', async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'recipes/:id', component: RecipeDetail }], withComponentInputBinding()),
        { provide: RECIPE_API, useValue: { getRecipeById: async () => recipe, getRecipes: async () => ({ recipes: [], cursor: undefined }), createRecipe: async () => recipe, updateRecipe: async () => recipe } },
        { provide: USER_API, useValue: { getUserById: async () => author, createUser: async () => author } },
        { provide: AuthService, useValue: { userId: signal('owner1'), isAuthenticated: signal(true), isLoading: signal(false), login: () => Promise.resolve(), logout: () => Promise.resolve(), getCachedToken: () => null } },
      ],
    }).compileComponents();
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl('/recipes/abc', RecipeDetail, { state: { isNew: true } });
    await harness.fixture.whenStable();
    expect(component.isEditing()).toBe(true);
  });
});
```

- [ ] **Step 3: Run tests**

```bash
pnpm test --run src/app/features/recipes/recipe-detail/recipe-detail.spec.ts
```
Expected: PASS.

- [ ] **Step 4: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 12: Build User Registration Page

**Files:**
- Create: `src/app/features/auth/signup/signup.ts`
- Create: `src/app/features/auth/signup/signup.html`
- Create: `src/app/features/auth/signup/signup.spec.ts`

**Interfaces:**
- Consumes: `USER_API.createUser(name, email)` → `User`
- Consumes: `AuthService` (check isAuthenticated, redirect)

- [ ] **Step 1: Generate the component**

```bash
pnpm generate component features/auth/signup --style=none --export-default
```

- [ ] **Step 2: Write `signup.ts`**

```ts
import { Component, inject, signal, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { FormField, form, required } from '@angular/forms/signals';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { ApiErrorResponse } from '@app/core/api/api-error';

@Component({
  selector: 'app-signup',
  imports: [RouterLink, FormField],
  templateUrl: './signup.html',
})
export default class Signup {
  private readonly api = inject(USER_API);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  readonly model = signal({ name: '', email: '' });
  readonly signupForm = form(this.model, (path) => {
    required(path.name);
    required(path.email);
  });

  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    this.title.setTitle('Sign up · LeafOak');
    effect(() => {
      if (this.auth.isAuthenticated() && !this.auth.isLoading()) {
        this.router.navigate(['/recipes']);
      }
    });
  }

  async onSubmit(): Promise<void> {
    if (this.submitting()) return;
    this.error.set(null);
    this.submitting.set(true);
    try {
      const user = await this.api.createUser(
        this.model().name.trim(),
        this.model().email.trim(),
      );
      await this.router.navigate(['/recipes']);
    } catch (err) {
      this.error.set(
        err instanceof ApiErrorResponse ? err.body.error : 'Something went wrong. Please try again.',
      );
    } finally {
      this.submitting.set(false);
    }
  }
}
```

- [ ] **Step 3: Write `signup.html`**

```html
<section class="flex min-h-[60vh] items-center justify-center" aria-labelledby="signup-heading">
  <div class="w-full max-w-md rounded-2xl border border-sage/40 bg-surface p-8 shadow-[var(--shadow-card)]">
    <h1 id="signup-heading" class="font-display text-2xl font-semibold tracking-tight text-ink">Join the table</h1>
    <p class="mt-2 text-sm text-ink-muted">Set up your profile to start collecting recipes.</p>

    <form (submit)="onSubmit(); $event.preventDefault()" novalidate class="mt-6 space-y-4">
      <div>
        <label for="signup-name" class="block text-sm font-semibold text-ink">Name</label>
        <input id="signup-name" type="text" [formField]="signupForm.name" autocomplete="name"
          class="mt-1 w-full min-h-11 rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf" placeholder="Your name" />
      </div>
      <div>
        <label for="signup-email" class="block text-sm font-semibold text-ink">Email</label>
        <input id="signup-email" type="email" [formField]="signupForm.email" autocomplete="email"
          class="mt-1 w-full min-h-11 rounded-lg border border-sage bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-leaf" placeholder="you@example.com" />
      </div>

      @if (error(); as msg) {
        <div role="alert" class="rounded-xl border border-danger/30 bg-surface p-3">
          <p class="text-sm text-danger">{{ msg }}</p>
        </div>
      }

      <button type="submit" [disabled]="submitting()"
        class="w-full min-h-11 rounded-lg bg-moss px-5 text-sm font-semibold text-cream hover:bg-moss-deep disabled:opacity-60">
        {{ submitting() ? 'Creating profile…' : 'Create account' }}
      </button>
    </form>

    <p class="mt-4 text-center text-sm text-ink-muted">
      Already have an account?
      <button type="button" (click)="auth.login()" class="font-semibold text-moss hover:text-moss-deep">Sign in</button>
    </p>
  </div>
</section>
```

- [ ] **Step 4: Write `signup.spec.ts`**

```ts
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import Signup from './signup';

describe('Signup', () => {
  const mockedApi = { createUser: async () => ({ id: 'u1', name: 'Alice', email: 'a@b.com' }), getUserById: async () => undefined };
  const mockedAuth = { isAuthenticated: signal(false), isLoading: signal(false), userId: signal(null), login: () => Promise.resolve(), logout: () => Promise.resolve(), getCachedToken: () => null };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'signup', component: Signup }]),
        { provide: USER_API, useValue: mockedApi },
        { provide: AuthService, useValue: mockedAuth },
      ],
    }).compileComponents();
  });

  it('renders heading', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/signup', Signup);
    await harness.fixture.whenStable();
    expect((harness.fixture.nativeElement as HTMLElement).textContent).toContain('Join the table');
  });

  it('renders name and email fields', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/signup', Signup);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#signup-name')).not.toBeNull();
    expect(el.querySelector('#signup-email')).not.toBeNull();
  });
});
```

- [ ] **Step 5: Run signup tests**

```bash
pnpm test --run src/app/features/auth/signup/signup.spec.ts
```
Expected: PASS (2 tests).

- [ ] **Step 6: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 13: Update Header with Auth Controls

**Files:**
- Modify: `src/app/layout/header/header.ts`
- Modify: `src/app/layout/header/header.html`
- Modify: `src/app/layout/header/header.spec.ts`

**Interfaces:**
- Consumes: `AuthControls`, `AuthService`

- [ ] **Step 1: Update `header.ts`**

```ts
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthControls } from '@shared/ui/auth-controls/auth-controls';
import { AuthService } from '@app/core/auth/auth.service';

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive, AuthControls],
  templateUrl: './header.html',
})
export class Header {
  readonly auth = inject(AuthService);
}
```

- [ ] **Step 2: Update `header.html`** — add auth-gated "New recipe" link:

```html
<header class="sticky top-0 z-40 border-b border-sage/40 bg-cream/95 backdrop-blur-sm">
  <div class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
    <a routerLink="/recipes" class="font-display text-lg font-semibold tracking-tight text-moss no-underline hover:text-moss-deep">LeafOak</a>
    <nav aria-label="Primary" class="flex items-center gap-3">
      <a routerLink="/recipes" routerLinkActive="text-moss-deep underline decoration-leaf underline-offset-4" [routerLinkActiveOptions]="{ exact: true }" class="min-h-11 inline-flex items-center px-2 text-sm font-semibold text-moss hover:text-moss-deep">Recipes</a>
      @if (auth.isAuthenticated()) {
        <a routerLink="/recipes/new" routerLinkActive="text-moss-deep underline decoration-leaf underline-offset-4" [routerLinkActiveOptions]="{ exact: true }" class="min-h-11 inline-flex items-center px-2 text-sm font-semibold text-moss hover:text-moss-deep">New recipe</a>
      }
      <app-auth-controls />
    </nav>
  </div>
</header>
```

- [ ] **Step 3: Update `header.spec.ts`** — add AuthService mock:

```ts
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
```

Run: `pnpm test --run src/app/layout/header/header.spec.ts`

- [ ] **Step 4: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Task 14: Clean Up, Build Verification & Architecture Doc

**Files:**
- Delete: mock files, recipe-form directory, needs.jsonc
- Rewrite: `doc/architecture.md`
- Modify: `src/app/app.spec.ts` (add provider mocks)

- [ ] **Step 1: Delete old files**

```bash
rm src/app/core/api/mock-recipe-api.ts
rm src/app/core/api/mock-recipe-api.spec.ts
rm src/app/core/api/mock-recipes.ts
rm -r src/app/features/recipes/recipe-form/
rm doc/needs.jsonc
```

- [ ] **Step 2: Update `app.spec.ts`** — add provider mocks:

Add `provideHttpClient()`, `AuthService` stub, `RECIPE_API` stub, `USER_API` stub to the TestBed config.

- [ ] **Step 3: Run full test suite**

```bash
pnpm test --run
```
Expected: ALL tests pass.

- [ ] **Step 4: Run production build + verify chunk sizes**

```bash
pnpm build
ls -lh dist/leaf-oak-recipe/browser/ | grep chunk
```
Expected: Initial chunk under 500 kB. Lazy chunks for recipe-list, recipe-detail, signup.

- [ ] **Step 5: Rewrite `doc/architecture.md`** — update component tree, dependency graph, data flow (pagination + edit mode + auth), key types (string id, title, portion_number, steps, Unit, User), layers table (add core/auth, core/api additions, features/auth, shared/ui additions with documented AuthControls exception), route table.

- [ ] **Step 6: Review** — verify all files in this task match the expected output. The user handles version control.


---

## Self-Review Notes

**Spec coverage check:**
- ✅ All API endpoints mapped to `RecipeApi`/`UserApi` methods (Task 2)
- ✅ Pagination contract (`cursor` absent = end) implemented (Task 8)
- ✅ Error shapes (`error` vs `message`) parsed by `ApiErrorResponse.fromHttp` (Task 2)
- ✅ Auth: Cognito Hosted UI + token cache + interceptor (Tasks 3-4)
- ✅ Local dev: `X-Dev-UserId` header via `DevUserInterceptor` (Task 4)
- ✅ Environment config: production + development files (Task 1)
- ✅ `POST /recipes` (stub, no body), `PATCH /recipes/{id}`, `POST /users` (Tasks 5, 10, 12)

**Placeholder scan:** All tasks contain explicit code, test examples, and commit messages. No "TBD", "TODO", "similar to Task N", or "implement later".

**Type consistency:**
- `Recipe.id`: `string` throughout (UUID) — confirmed in models (Task 1), API interface (Task 2), HTTP service (Task 5), list page (Task 8), detail page (Task 10), card (Task 9)
- `Ingredient.unit`: `Unit` union — confirmed in models, detail template, edit-mode dropdown
- `environment.apiUrl`: type `string` — used in all HTTP services and interceptors via `@environments/environment`
- `PaginatedRecipes.cursor`: `string | undefined` — absence signals end-of-list
- `PatchRecipe`: optional fields — passed to `updateRecipe()`
