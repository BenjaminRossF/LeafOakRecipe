# OakRecipe — Frontend API Reference

## 1. Overview & Architecture

### Architecture

The backend is a **serverless REST API** hosted on AWS. The frontend Angular application is a **purely static SPA** served from S3 via CloudFront — there is no backend proxy or SSR layer.

```
Browser ──► CloudFront ──► S3 (static assets: HTML, JS, CSS)
    │
    └───────► API Gateway ──► Lambda ──► DynamoDB
                  │               │
                  ▼               ▼
              Cognito        OakRecipe table
            (auth only)      (single-table)
```

| Service | Role |
|---|---|
| **S3 + CloudFront** | Hosts the static Angular app |
| **API Gateway** | REST API frontend; routes requests to Lambda; enforces Cognito auth |
| **Cognito** | User Pool authenticates users; API Gateway validates ID tokens before requests reach Lambda |
| **Lambda** | 6 dedicated functions, one per endpoint (Node.js 22, ARM64) |
| **DynamoDB** | Single-table design via ElectroDB v3; stores users and recipes |

Each API request follows the same path: API Gateway receives the HTTP call, validates the Authorization header (if the endpoint requires auth), then invokes the appropriate Lambda. The Lambda reads/writes DynamoDB and returns a JSON response. API Gateway proxies the response back with CORS headers.

An architecture diagram is available in the frontend repository at `doc/OakRecipe.json`.

### Prerequisites

Before the frontend can call the API, these must be configured:

- **AWS Account** with the backend stack deployed
- **Cognito User Pool** — User Pool ID and App Client ID (provided by the backend team)
- **API Gateway base URL** — provided after deployment (see [Base URL & CORS](#2-base-url--cors))

## 2. Base URL & CORS

### URLs

| Environment | Base URL |
|---|---|
| **Development** | `https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/dev` |
| **Production** | `https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod` |

The frontend calls the deployed API directly from the browser — there is no local proxy and no locally hosted backend. Both URLs are configured in `src/environments/` and injected via `environment.apiUrl` (see [Angular Environment Configuration](#angular-environment-configuration)).

### Angular Environment Configuration

```typescript
// src/environments/environment.development.ts
export const environment = {
  production: false,
  apiUrl: 'https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/dev',
  cognito: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_SXelFiaZM',
    clientId: '1p9kstkipn81attaf61dti366k',
    domain: 'oakrecipe.auth.us-east-1.amazoncognito.com',
    redirectSignIn: ['http://localhost:4200'],
    redirectSignOut: ['http://localhost:4200'],
  },
};

// src/environments/environment.ts
export const environment = {
  production: true,
  apiUrl: 'https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod',
  cognito: {
    userPoolId: 'us-east-1_SXelFiaZM',
    clientId: '1p9kstkipn81attaf61dti366k',
    region: 'us-east-1',
    domain: 'oakrecipe.auth.us-east-1.amazoncognito.com',
    redirectSignIn: [window.location.origin],
    redirectSignOut: [window.location.origin],
  },
};
```

Inject `environment.apiUrl` wherever you construct API call URLs. Angular swaps the file via `fileReplacements` in `angular.json` (`build.configurations.development` → `src/environments/environment.development.ts`); the production build always uses `environment.ts`.

### Angular Proxy (Local Development)

The app calls the API directly — no proxy needed. The dev server (`ng serve` on `http://localhost:4200`) compiles `environment.development.ts` thanks to the `fileReplacements` wiring, so development-only configuration (dev API URL, OIDC debug logging, `X-Dev-UserId`) is active in local builds.

> API Gateway sets `Access-Control-Allow-Origin` on responses, so browser CORS works without a proxy for the standard headers. `X-Dev-UserId` is currently **not** in the API Gateway allowlist — see [CORS](#cors).

### CORS

**CORS is fully handled server-side by API Gateway.** The frontend does not need any CORS proxy or custom configuration.

API Gateway is configured with `defaultCorsPreflightOptions` (all methods, standard headers) and Gateway Responses return CORS headers even on 4XX/5XX errors — so auth rejections and throttling responses won't cause opaque CORS errors in the browser.

Live preflight inspection (2026-07-31) shows the allowlist:

- `Access-Control-Allow-Headers`: `Content-Type`, `Authorization`, `X-Amz-Date`, `X-Api-Key`, `X-Amz-Security-Token`
- `Access-Control-Allow-Methods`: `GET`, `POST`, `PATCH`, `OPTIONS`
- `Access-Control-Allow-Origin`: `*`

> **Known gap:** `X-Dev-UserId` is **missing** from the allowlist, so development requests that carry the header currently fail the CORS preflight. The Lambda handlers already support the header (`TrunkOakRecipe/src/server/routes.ts`, `auth.ts`); the fix is to add it to `defaultCorsPreflightOptions.allowHeaders` in `TrunkOakRecipe/lib/backend-stack.ts` and redeploy the stack. Until then, `devUserInterceptor` requests from the browser will be blocked — see `doc/changes/2026-07-31-oidc-login-fix.md`.

### Always-Send Headers

Every API call must include:

| Header | Value | Required |
|---|---|---|
| `Content-Type` | `application/json` | Yes (for requests with a body) |
| `Authorization` | `Bearer <id_token>` | Only for authenticated endpoints |

### Angular HttpInterceptor

The app uses functional interceptors to attach the Authorization header globally:

```typescript
// src/app/core/auth/auth.interceptor.ts
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) {
    return next(req);
  }

  const auth = inject(AuthService);
  const token = auth.getCachedToken();
  if (token) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req);
};
```

Registered in `app.config.ts` via `provideHttpClient(withInterceptors([authInterceptor, devUserInterceptor]))`. The functional interceptor pattern (`HttpInterceptorFn`) is the Angular 22+ standard — no class-based `HttpInterceptor` required.

> **Why `inject(AuthService)` comes after the URL guard:** `AuthService`'s constructor calls `checkAuth()`, which exchanges the OIDC code via a `POST` to the Cognito token endpoint. That POST is a non-API request — the guard short-circuits it, so `AuthService` is never re-injected while it is still being constructed. Injecting `AuthService` before the guard caused an `NG0200` circular dependency that aborted the token exchange (fixed 2026-07-31, see `doc/changes/2026-07-31-oidc-login-fix.md`). Do not move the injection above the guard.

### X-Dev-UserId Header (Local Dev Only)

When running locally, the backend uses a **mock Cognito middleware**. Set the user identity via the `X-Dev-UserId` HTTP header, the `DEV_USER_ID` environment variable, or rely on the default (`local-test-user`). See [Authentication](#3-authentication) for full details.

## 3. Authentication

### Cognito Configuration

The backend uses **Cognito User Pools** as the sole authentication provider. The frontend configures OIDC via `angular-auth-oidc-client`:

```typescript
// src/environments/environment.development.ts
export const environment = {
  production: false,
  apiUrl: 'https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/dev',
  cognito: {
    userPoolId: 'us-east-1_SXelFiaZM',
    clientId: '1p9kstkipn81attaf61dti366k',
    region: 'us-east-1',
    domain: 'oakrecipe.auth.us-east-1.amazoncognito.com',
    redirectSignIn: ['http://localhost:4200'],
    redirectSignOut: ['http://localhost:4200'],
  },
};
```

The `provideAuth()` function from `angular-auth-oidc-client` configures the OIDC flow in `app.config.ts`:

```typescript
provideAuth({
  config: {
    authority: `https://cognito-idp.${environment.cognito.region}.amazonaws.com/${environment.cognito.userPoolId}`,
    redirectUrl: environment.cognito.redirectSignIn[0],
    postLogoutRedirectUri: environment.cognito.redirectSignOut[0],
    clientId: environment.cognito.clientId,
    scope: 'openid email profile',
    responseType: 'code',
    silentRenew: true,
    useRefreshToken: true,
  },
})
```

> **Local development note:** When running against `http://localhost:4200`, the OIDC flow redirects to Cognito Hosted UI and back. Ensure your Cognito App Client has `http://localhost:4200` registered as both a callback URL and a logout URL.

### Obtaining the ID Token

The `AuthService` wraps `angular-auth-oidc-client`'s `OidcSecurityService`. The flow is:

1. `AuthService.login()` calls `oidcSecurityService.authorize()` — redirects to Cognito Hosted UI
2. User authenticates in Cognito
3. Cognito redirects back to the app (any page)
4. The OIDC library intercepts the callback transparently (no custom `/callback` route needed)
5. `checkAuth()` fires on every page load: extracts `idToken`, `userData.sub` (user ID), updates signals

```typescript
// AuthService (simplified)
private readonly oidcSecurityService = inject(OidcSecurityService);

readonly userId = signal<string | null>(null);
readonly isAuthenticated = signal(false);
readonly isLoading = signal(true);

login(): void {
  if (!sessionStorage.getItem('authReturnPath')) {
    sessionStorage.setItem('authReturnPath', this.router.url);
  }
  this.oidcSecurityService.authorize();
}
```

The ID token is cached in memory and attached to API requests via an HTTP interceptor. The library handles silent token renewal (`silentRenew: true`) and refresh token usage (`useRefreshToken: true`).

> **No dedicated login page:** There is no `/login` or `/callback` route. The auth controls in the header trigger the OIDC redirect from any page. The library handles the callback transparently.

### ID Token vs Access Token

| Property | ID Token | Access Token |
|---|---|---|
| **`sub` format** | Cognito-generated unique identifier | Same format as ID token |
| **`token_use` claim** | `id` | `access` |
| **Used by backend** | **Yes** — the `sub` claim becomes the user's ID | No |
| **Sent to backend** | As `Authorization: Bearer <id_token>` | Not sent |

**Always send the ID token.** The backend extracts `event.requestContext.authorizer.claims.sub` from the ID token and uses that value as the user's internal `id`. Sending the access token will fail because API Gateway's Cognito authorizer validates the `token_use` claim — and only `id` tokens pass that check.

> **Important:** The `sub` format is a Cognito-specific opaque identifier. Do not strictly validate it as a UUID — AWS explicitly advises against this. It is a stable, unique string per user.

### Token Refresh & Session Management

Cognito ID tokens expire (default: 60 minutes). The `angular-auth-oidc-client` library handles token refresh automatically via `silentRenew: true` and `useRefreshToken: true`.

The `AuthService` exposes a `refreshToken()` method that delegates to the library:

```typescript
async refreshToken(): Promise<boolean> {
  try {
    const result = await firstValueFrom(this.oidcSecurityService.forceRefreshSession());
    return result.isAuthenticated;
  } catch {
    return false;
  }
}
```

The HTTP interceptor caches the ID token in a private field and attaches it as `Authorization: Bearer <token>` to API requests. On 401, the calling code can trigger `refreshToken()` to obtain a fresh token and retry.

### Which Endpoints Require Auth

| Auth Required | Endpoints |
|---|---|
| **Yes** | `POST /users`, `GET /recipes`, `POST /recipes`, `PATCH /recipes/{id}` |
| **Public** | `GET /users/{id}`, `GET /recipes/{id}` |

Unauthenticated requests to protected endpoints are rejected at the **API Gateway level** (before the Lambda runs). The response is a 401 with a Cognito-generated error body (e.g., `{"message": "Unauthorized"}`).

> **Privacy note:** `GET /users/{id}` and `GET /recipes/{id}` are intentionally public — any client can fetch any user or recipe by ID. Do not store sensitive information in user profiles or recipe data that should not be publicly accessible.

> **Two different 401 body shapes exist.** API Gateway's Cognito authorizer rejects invalid/missing tokens with `{"message": "Unauthorized"}` before the Lambda runs. The backend Lambda also throws application-level 401 errors with `{"error": "Missing or invalid Cognito claims"}`. The error handling code in [Section 7](#7-error-handling) accounts for both shapes.

### Local Development

In development, the frontend connects to the same Cognito User Pool as production. The app runs on `http://localhost:4200` and the OIDC flow redirects to Cognito Hosted UI for authentication.

The `devUserInterceptor` attaches an `X-Dev-UserId` header in development mode for the backend's dev middleware:

```typescript
// src/app/core/auth/dev-user.interceptor.ts
export const devUserInterceptor: HttpInterceptorFn = (req, next) => {
  if (environment.production) return next(req);
  if (!req.url.startsWith(environment.apiUrl)) return next(req);

  const devUserId = localStorage.getItem('devUserId') || 'local-test-user';
  return next(req.clone({ setHeaders: { 'X-Dev-UserId': devUserId } }));
};
```

The header is only sent by development builds (`environment.production === false`) and only to the dev API URL. Production builds never emit it. Note that the deployed API Gateway preflight allowlist currently omits `X-Dev-UserId`, so browser requests carrying the header are blocked until the backend allowlist is updated (see [CORS](#cors)).

## 4. Request/Response Patterns

### Response Envelope

Every API response follows the AWS API Gateway proxy format. The HTTP client (e.g., Angular's `HttpClient`) handles the HTTP-level properties and deserializes the `body` JSON automatically — the application sees the parsed resource directly.

```typescript
// Raw API Gateway response (handled by HttpClient internally):
interface ApiGatewayResponse {
  statusCode: number;
  headers: { 'Content-Type': 'application/json'; 'Access-Control-Allow-Origin': '*' };
  body: string; // JSON-stringified — HttpClient parses this for you
}

// What your Angular code receives (already parsed):
// this.http.get<User>('/users/abc') → Observable<User>
```

### Success Responses

Success responses return the resource **directly** — no envelope like `{"data": {...}}`.

```typescript
// GET /users/abc → 200
{
  "id": "abc",
  "name": "Alice",
  "email": "alice@example.com"
}
```

### Error Responses

All errors use the same shape, regardless of status code:

```typescript
interface ApiErrorBody {
  error: string; // Human-readable message
}

// Example: 404
{ "error": "User with id \"xyz\" not found" }
// Example: 400
{ "error": "Field \"name\" is required and must be a non-empty string" }
// Example: 403
{ "error": "You do not have permission to modify this recipe" }
// Example: 500
{ "error": "Internal server error" }
```

> **Important:** The `body` is always a JSON-stringified **object** — never a raw string, array, `null`, or number.

### Generic Angular API Service

A typed base service pattern for all API calls:

```typescript
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { catchError, map, throwError } from 'rxjs';

export type ApiError = { error: string };

export class ApiErrorResponse extends Error {
  constructor(
    public status: number,
    public body: ApiError,
  ) {
    super(body.error);
    this.name = 'ApiErrorResponse';
  }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  constructor(private http: HttpClient) {}

  get<T>(path: string) {
    return this.http.get<T>(`${environment.apiUrl}${path}`).pipe(
      catchError(this.handleError),
    );
  }

  post<T>(path: string, body: unknown) {
    return this.http.post<T>(`${environment.apiUrl}${path}`, body).pipe(
      catchError(this.handleError),
    );
  }

  patch<T>(path: string, body: unknown) {
    return this.http.patch<T>(`${environment.apiUrl}${path}`, body).pipe(
      catchError(this.handleError),
    );
  }

  private handleError(err: HttpErrorResponse) {
    const body: ApiError = err.error ?? { error: 'Network error' };
    return throwError(() => new ApiErrorResponse(err.status, body));
  }
}
```

## 5. API Endpoints

### Shared Types

Recipe IDs are **UUID v4** strings. User IDs are the Cognito `sub` claim — a stable, unique opaque identifier (not strictly a UUID).

```typescript
interface Ingredient {
  name: string;
  quantity: number;
  unit: 'g' | 'kg' | 'mg' | 'cup' | 'spoon' | 'l' | 'ml';
}

interface Recipe {
  id: string;
  userId: string;
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
}

interface User {
  id: string;
  name: string;
  email: string;
}
```

---

### POST /users — Create a User

Creates a user profile linked to the authenticated Cognito identity.

| Property | Detail |
|---|---|
| **Method** | `POST` |
| **Path** | `/users` |
| **Auth** | Required |
| **Returns** | 201 — the created `User` object |

**Request:**

```typescript
interface CreateUserRequest {
  name: string;  // required, non-empty
  email: string; // required, non-empty
}
```

```json
{
  "name": "Alice",
  "email": "alice@example.com"
}
```

**Response:**

```typescript
// 201 — User
{
  "id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "name": "Alice",
  "email": "alice@example.com"
}
```

| Status | Body |
|---|---|
| **201** | The created `User` object |
| **400** | `{"error": "Field \"name\" is required and must be a non-empty string"}` |
| **400** | `{"error": "Invalid JSON in request body"}` |
| **401** | `{"error": "Missing or invalid Cognito claims"}` |

> **Note:** The `id` is not provided in the request body — it is automatically set to the authenticated user's Cognito `sub` (a Cognito-generated unique identifier from the ID token). The frontend does not generate or choose the user ID.
>
> **Idempotency:** Calling `POST /users` for the same authenticated identity overwrites the existing user record. In practice, this means the frontend can call `POST /users` unconditionally on login — it will either create a new profile or update the existing one. If you need to pre-populate a form with existing data, decode the ID token to get the `sub` claim, then call `GET /users/{sub}` to check if a profile exists already.

---

### GET /users/{id} — Get a User

Fetches a user profile by ID.

| Property | Detail |
|---|---|
| **Method** | `GET` |
| **Path** | `/users/{id}` |
| **Auth** | **Public** — no authentication required |
| **Returns** | 200 — the `User` object |

**Response:**

```typescript
// 200 — User
{
  "id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "name": "Alice",
  "email": "alice@example.com"
}
```

| Status | Body |
|---|---|
| **200** | The `User` object |
| **404** | `{"error": "User with id \"...\" not found"}` |

---

### POST /recipes — Create a Recipe Stub

Creates a new recipe with defaults, owned by the authenticated user.

| Property | Detail |
|---|---|
| **Method** | `POST` |
| **Path** | `/recipes` |
| **Auth** | Required |
| **Returns** | 201 — the created `Recipe` object |

**Request:** No request body. The handler does not parse a body — send an empty `POST`. Angular's `HttpClient.post()` includes `Content-Type: application/json` by default, which the backend tolerates on this endpoint. You can omit it to avoid an unnecessary CORS preflight, but it won't cause errors either way.

**Response:**

```typescript
// 201 — Recipe (with defaults)
{
  "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "userId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "title": "Untitled Recipe",
  "portion_number": 1,
  "ingredients": [],
  "steps": []
}
```

| Status | Body |
|---|---|
| **201** | The created `Recipe` object with defaults |
| **401** | `{"error": "Missing or invalid Cognito claims"}` |

> **Note:** The recipe is created with default values. Call `PATCH /recipes/{id}` afterward to populate it with real data. Each `POST` call creates a new recipe with a new UUID — there is no deduplication. Calling `POST` five times creates five recipes.

---

### GET /recipes — List Recipes (Authenticated User)

Returns all recipes owned by the authenticated user, with cursor-based pagination.

| Property | Detail |
|---|---|
| **Method** | `GET` |
| **Path** | `/recipes` |
| **Auth** | Required |
| **Returns** | 200 — paginated list of `Recipe` objects |

**Query Parameters:**

| Param | Type | Required | Default | Constraints |
|---|---|---|---|---|
| `limit` | integer | No | 20 | 1–100 |
| `cursor` | string | No | — | Base64url-encoded page token |

**Response:**

```typescript
// 200
{
  "recipes": [
    { "id": "...", "userId": "...", "title": "Pasta", "portion_number": 2, "ingredients": [...], "steps": [...] },
    { "id": "...", "userId": "...", "title": "Salad", "portion_number": 1, "ingredients": [...], "steps": [...] }
  ],
  "cursor": "eyJrZXkiOiJ2YWx1ZSJ9" // present only if more pages exist
}
```

| Status | Body |
|---|---|
| **200** | `{"recipes": Recipe[], "cursor"?: string}` |
| **400** | `{"error": "Query parameter \"limit\" must be a positive integer"}` |
| **400** | `{"error": "Query parameter \"limit\" must not exceed 100"}` |
| **400** | `{"error": "Invalid cursor"}` |
| **401** | `{"error": "Missing or invalid Cognito claims"}` |

> See [Pagination](#6-pagination) for how to decode and use the cursor.

---

### GET /recipes/{id} — Get a Recipe

Fetches a single recipe by ID.

| Property | Detail |
|---|---|
| **Method** | `GET` |
| **Path** | `/recipes/{id}` |
| **Auth** | **Public** — no authentication required |
| **Returns** | 200 — the `Recipe` object |

**Response:**

```typescript
// 200 — Recipe
{
  "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "userId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "title": "Pasta Carbonara",
  "portion_number": 2,
  "ingredients": [
    { "name": "Pasta", "quantity": 200, "unit": "g" },
    { "name": "Eggs", "quantity": 2, "unit": "cup" }
  ],
  "steps": [
    "Boil water",
    "Cook pasta"
  ]
}
```

| Status | Body |
|---|---|
| **200** | The `Recipe` object |
| **404** | `{"error": "Recipe with id \"...\" not found"}` |

---

### PATCH /recipes/{id} — Update a Recipe

Partially updates a recipe. Ownership is enforced — only the recipe's creator can modify it.

| Property | Detail |
|---|---|
| **Method** | `PATCH` |
| **Path** | `/recipes/{id}` |
| **Auth** | Required |
| **Returns** | 200 — the fully updated `Recipe` object |

**Request:**

```typescript
interface PatchRecipeRequest {
  title?: string;            // non-empty string
  portion_number?: number;   // finite number
  ingredients?: Ingredient[];
  steps?: string[];
}
```

At least one field must be provided. The following fields are **protected** and silently stripped if included: `id`, `userId`, `__edb_e__`, `__edb_v__`.

```json
{
  "title": "Pasta Carbonara",
  "portion_number": 4,
  "ingredients": [
    { "name": "Pasta", "quantity": 400, "unit": "g" }
  ],
  "steps": ["Boil water", "Cook pasta"]
}
```

```json
{
  "title": "Updated Title Only"
}
```

**Response:**

```typescript
// 200 — the full updated Recipe
{
  "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "userId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "title": "Pasta Carbonara",
  "portion_number": 4,
  "ingredients": [
    { "name": "Pasta", "quantity": 400, "unit": "g" }
  ],
  "steps": ["Boil water", "Cook pasta"]
}
```

| Status | Body |
|---|---|
| **200** | The full updated `Recipe` object |
| **400** | `{"error": "Request body must contain at least one field to update"}` |
| **400** | `{"error": "Invalid JSON in request body"}` |
| **401** | `{"error": "Missing or invalid Cognito claims"}` |
| **403** | `{"error": "You do not have permission to modify this recipe"}` |
| **404** | `{"error": "Recipe with id \"...\" not found"}` |

> **Ownership behavior:** The backend fetches the existing recipe before applying the patch. If `existing.userId !== authenticatedSub`, the request is rejected with 403. If the recipe is deleted between the fetch and the write (TOCTOU edge case), the patch result is null and returns 404.
>
> **Frontend handling:** If you receive a 404 on PATCH for a recipe you had just loaded, the recipe was likely deleted by another client or session. Display a "This recipe no longer exists" message and navigate away — do not retry.

### Known Gaps

The following are **not yet implemented**:

- **DELETE endpoints** — users and recipes cannot be deleted via the API
- **Search/filter** — recipes can only be listed by owner, not searched by title or ingredients
- **Bulk operations** — no batch create/update support

## 6. Pagination

The `GET /recipes` endpoint uses **cursor-based pagination** — no page numbers, no offsets. Each response may include a `cursor` that you pass back as a query parameter to fetch the next page.

### Cursor Behavior

- The `cursor` field is **present** if there are more recipes to fetch.
- The `cursor` field is **absent** (not `null`, not empty string — the key is missing entirely) when there are no more pages.
- Cursors are opaque **base64url-encoded DynamoDB keys**. Do not decode or construct them — pass them verbatim.
- Invalid or tampered cursors return a 400 error.

### Worked Example

```typescript
interface PaginatedRecipes {
  recipes: Recipe[];
  cursor?: string;
}

// First page — no cursor
const page1: PaginatedRecipes = await api.get('/recipes?limit=10');
// → { recipes: [...10 items], cursor: "eyJrZXkiOns..." }

// Second page — pass the cursor
const page2: PaginatedRecipes = await api.get('/recipes?limit=10&cursor=eyJrZXkiOns...');
// → { recipes: [...10 items], cursor: "eW91cl9rZXk..." }

// Third page
const page3: PaginatedRecipes = await api.get('/recipes?limit=10&cursor=eW91cl9rZXk...');
// → { recipes: [...5 items] }  // no cursor → end of list
```

### Angular "Load More" Pattern

```typescript
import { Component } from '@angular/core';
import { ApiService } from './api.service';
import { Recipe } from './types';

@Component({ /* ... */ })
export class RecipeListComponent {
  recipes: Recipe[] = [];
  private cursor?: string;
  loading = false;
  hasMore = true;

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.loadPage();
  }

  loadPage() {
    if (this.loading || !this.hasMore) return;
    this.loading = true;

    let url = '/recipes?limit=20';
    if (this.cursor) url += `&cursor=${encodeURIComponent(this.cursor)}`;

    this.api.get<{ recipes: Recipe[]; cursor?: string }>(url)
      .subscribe({
        next: (res) => {
          this.recipes.push(...res.recipes);
          this.cursor = res.cursor;
          this.hasMore = !!res.cursor;
          this.loading = false;
        },
        error: () => { this.loading = false; },
      });
  }
}
```

> **Key check:** `this.hasMore = !!res.cursor` — use the **presence/absence** of the `cursor` key, not its value.

### Query Parameters

| Param | Type | Default | Range |
|---|---|---|---|
| `limit` | integer | 20 | 1–100 |
| `cursor` | string | — | Opaque base64url value |

## 7. Error Handling

### Status Code Reference

| Status | Meaning | Frontend Action |
|---|---|---|
| **200** | Success with body | Read the response resource directly |
| **201** | Resource created | Read the response resource (user or recipe) |
| **400** | Bad request — invalid input | Show the `error` message to the user (validation feedback) |
| **401** | Missing or invalid auth | Redirect to login; clear stored token |
| **403** | Authenticated but not authorized | Show permission-denied message (e.g., trying to edit another user's recipe) |
| **404** | Resource not found | Show "not found" or redirect away |
| **500** | Internal server error | Show a generic "Something went wrong" message; never expose the raw error to users |
| **429** | Too many requests — API Gateway throttling | Retry with exponential backoff; do not re-login (this is a rate limit, not auth failure) |
| **504** | Gateway timeout — Lambda didn't respond in time | Retry; if persistent, the Lambda may be experiencing issues (cold starts + slow DB queries) |

### Error Body Shape

All application errors use the same shape. Parse it as:

```typescript
interface ApiErrorBody {
  error: string;
}
```

### Request Timeouts & Cold Starts

Lambda functions experience **cold starts** after periods of inactivity — the first request may take 100ms–2s longer than subsequent warm requests. The Angular `HttpClient` has no default timeout (waits indefinitely). Configure a reasonable timeout for API calls:

```typescript
// In AppModule or AppConfig — example with Angular standalone
provideHttpClient(
  withInterceptorsFromDi(),
  // Add a timeout interceptor or set per-request timeout
);
```

For the first API call after app load, show a loading indicator rather than an error — cold starts are normal. API Gateway enforces a **29-second hard limit** on Lambda responses; the backend Lambdas are configured with a 10-second timeout, so 504 responses are possible under extreme load.

If you receive a 504, retry — it's typically transient.

When API Gateway rejects a request **before** it reaches Lambda (expired token, missing token, invalid token), the error body comes from Cognito/API Gateway, not from the application:

```json
{ "message": "Unauthorized" }
```

The backend application never produces this shape. If you want unified error handling, check both shapes:

```typescript
private handleError(err: HttpErrorResponse) {
  const body = err.error ?? {};
  const message = body.error ?? body.message ?? 'Network error';
  return throwError(() => new ApiErrorResponse(err.status, { error: message }));
}
```

### Angular Error Interceptor

Handle cross-cutting error responses with a functional interceptor:

```typescript
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401) {
        // Token expired — refresh handled by calling code
      } else if (err.status >= 500) {
        console.error('[API] Server error:', err);
      }
      // 400 and 404 are handled by the component calling the API
      return throwError(() => err);
    }),
  );
};
```

> **Note:** The app does not use Material snack bars or toasts. Error states are rendered inline in the component templates (banners, alert roles).

### Recommended Pattern

- **Interceptors** handle cross-cutting concerns: attach tokens, log out on 401, show generic toasts.
- **Components/services** handle context-specific errors: show inline validation messages for 400, "not found" UI for 404.
- **Never** expose raw 500 error text to users — always show a generic message.

## 8. Validation

### Server-Side Validation

The backend enforces these rules. The frontend should validate the same constraints **before** sending to reduce round-trips, but the backend is the source of truth.

#### String Fields

- `name` (user), `email` (user), `title` (recipe), `ingredients[].name` (recipe): must be non-empty strings
- Whitespace-only strings are rejected (`"   "` → 400)
- `null` and `undefined` are rejected

#### Numeric Fields

- `portion_number` (recipe), `quantity` (ingredient): must be finite numbers
- `NaN`, `Infinity`, and `-Infinity` are rejected

#### Enum Fields

- `ingredients[].unit`: must be one of `g`, `kg`, `mg`, `cup`, `spoon`, `l`, `ml`
- Any other value is rejected

#### Array Fields

- `ingredients` (recipe): must be an array of valid `Ingredient` objects
- `steps` (recipe): must be an array of non-empty strings
- Empty arrays `[]` are valid

#### Request Body

- Must be a JSON **object** — arrays, primitives, and `null` are rejected with 400
- `Content-Type` must be `application/json`
- PATCH body must contain at least one field

#### Protected Fields (PATCH)

The following fields are silently stripped from PATCH requests and cannot be modified:

| Field | Reason |
|---|---|
| `id` | Immutable primary key |
| `userId` | Ownership is set at creation |
| `__edb_e__` | ElectroDB internal |
| `__edb_v__` | ElectroDB internal |

### Client-Side Validation (Recommended)

Validate before sending to give instant feedback and avoid unnecessary API calls:

```typescript
function validateCreateUser(body: { name: string; email: string }): string | null {
  if (typeof body.name !== 'string' || body.name.trim().length === 0) {
    return 'Name is required';
  }
  if (typeof body.email !== 'string' || body.email.trim().length === 0) {
    return 'Email is required';
  }
  return null; // valid
}

function validatePatchRecipe(body: Record<string, unknown>): string | null {
  const allowed = ['title', 'portion_number', 'ingredients', 'steps'];
  const keys = Object.keys(body).filter(k => allowed.includes(k));
  if (keys.length === 0) {
    return 'At least one field is required';
  }
  if (body.title !== undefined && (typeof body.title !== 'string' || body.title.trim().length === 0)) {
    return 'Title must be a non-empty string';
  }
  if (body.portion_number !== undefined && !Number.isFinite(body.portion_number)) {
    return 'Portion number must be a valid number';
  }
  return null; // valid
}
```

### Validation Boundary

| Layer | Responsibility |
|---|---|
| **Frontend** | Instant feedback, prevent invalid submissions, improve UX |
| **Backend handler** | Type checks, range checks, JSON shape checks (gatekeeping) |
| **ElectroDB entity** | Runtime constraints: `Number.isFinite`, non-empty strings, enum membership |
