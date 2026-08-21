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

| Service             | Role                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| **S3 + CloudFront** | Hosts the static Angular app                                                                            |
| **API Gateway**     | REST API frontend; routes requests to Lambda; enforces Cognito auth                                     |
| **Cognito**         | User Pool authenticates users; API Gateway validates ID tokens before requests reach Lambda             |
| **Lambda**          | 6 API functions, one per endpoint, plus a Cognito PostConfirmation trigger function (Node.js 22, ARM64) |
| **DynamoDB**        | Single-table design via ElectroDB v3; stores users and recipes                                          |

Each API request follows the same path: API Gateway receives the HTTP call, validates the Authorization header (if the endpoint requires auth), then invokes the appropriate Lambda. The Lambda reads/writes DynamoDB and returns a JSON response. API Gateway proxies the response back with CORS headers.

An architecture diagram is available in the frontend repository at `doc/OakRecipe.json`.

### Prerequisites

Before the frontend can call the API, these must be configured:

- **AWS Account** with the backend stack deployed
- **Cognito User Pool** — User Pool ID and App Client ID (provided by the backend team)
- **API Gateway base URL** — provided after deployment (see [Base URL & CORS](#2-base-url--cors))

## 2. Base URL & CORS

### URLs

| Environment                   | Base URL                                                      |
| ----------------------------- | ------------------------------------------------------------- |
| **Local Angular development** | `https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev`  |
| **Production**                | `https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod` |

The production base URL is the value in `src/environments/environment.ts`. Local
Angular development uses the development environment file and the deployed dev
API; it is not a production configuration.

### Angular Environment Configuration

These are separate Angular environment files. The development values are used
only by local/development builds; production builds use only the production
values.

```typescript
// src/environments/environment.development.ts (development-only)
export const environment = {
  production: false,
  apiUrl: 'https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev',
};
```

```typescript
// src/environments/environment.ts (production-only)
export const environment = {
  production: true,
  apiUrl: 'https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod',
};
```

Inject `environment.apiUrl` wherever you construct API call URLs. Angular swaps the file automatically based on the build configuration.

There is no Angular proxy or `/api/*` frontend path. Browser API calls go directly
to the API Gateway base URL in the active environment. CORS is handled by the
API service, including preflight and error responses; the frontend does not add a
proxy or custom CORS configuration.

Production API Gateway allows the standard request headers used by the frontend,
including `Content-Type` and `Authorization`, and methods `GET`, `POST`, `PATCH`,
and `OPTIONS`.

### Always-Send Headers

Every API call must include:

| Header          | Value               | Required                         |
| --------------- | ------------------- | -------------------------------- |
| `Content-Type`  | `application/json`  | Yes (for requests with a body)   |
| `Authorization` | `Bearer <id_token>` | Only for authenticated endpoints |

## 3. Authentication

### Production Cognito Configuration

The backend uses **Cognito User Pools** as the sole authentication provider. The
frontend uses `angular-auth-oidc-client` as the Cognito Hosted UI wrapper. The
production environment supplies the user pool, app client, region, domain, and
origin-based redirect values:

```typescript
// src/environments/environment.ts (production-only)
export const environment = {
  production: true,
  apiUrl: 'https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod',
  cognito: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_SXelFiaZM',
    clientId: '1p9kstkipn81attaf61dti366k',
    domain: 'oakrecipe.auth.us-east-1.amazoncognito.com',
    redirectSignIn: [window.location.origin],
    redirectSignOut: [window.location.origin],
  },
};
```

Local/development builds use a separate Cognito app client and dev API instead:

```typescript
// src/environments/environment.development.ts (development-only)
export const environment = {
  production: false,
  apiUrl: 'https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev',
  cognito: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_YOo16iM1d',
    clientId: '69t1dsmce545c2ode6f0l7bklh',
    domain: 'oak-recipe-dev.auth.us-east-1.amazoncognito.com',
    redirectSignIn: ['http://localhost:4200'],
    redirectSignOut: ['http://localhost:4200'],
  },
};
```

Development behavior is still real Cognito Hosted UI authentication and direct
calls to `https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev`; it does
not use mock auth or the production API client.

The active OIDC configuration uses the Cognito authority derived from the region
and user pool, `scope: 'openid email profile'`, `responseType: 'code'`,
`silentRenew: true`, and `useRefreshToken: true`. The library owns the callback,
code exchange, token storage, refresh, and logout protocol. Do not add Amplify,
manual PKCE, a custom token exchange, or a dedicated auth callback route.

### Origin and return-path behavior

`redirectSignIn`, `redirectSignOut`, `redirectUrl`, and
`postLogoutRedirectUri` use `window.location.origin`. For production, register
the exact no-trailing-slash value of the deployed `CloudFrontUrl` output as both
the callback URI and sign-out URI in the Cognito app client. Register no wildcard
or per-route callback URLs, and do not make Cognito changes in the frontend CDK
stack.

There is no `/login` or `/callback` route. `AuthService.login()` stores the
current route in `sessionStorage` under `authReturnPath` and starts the Hosted UI
redirect. The OIDC library handles the callback on return to any page, after
which the app restores `/recipes`, `/recipes/new`, `/recipes/<id>`, or `/signup`.
Logout clears local state and redirects through Cognito's logout endpoint.

### API authorization

`authInterceptor` attaches the cached OIDC token as
`Authorization: Bearer <token>` only to requests whose URL starts with the active
`environment.apiUrl`. The API implementations call API Gateway directly; they do
not call CloudFront or an `/api/*` path. A 401 triggers the AuthService refresh
flow and one retry. If refresh fails, the local session is cleared and the user
must sign in again.

The Cognito `sub` claim is the stable, opaque user ID used by the backend. Do not
validate it as a UUID.

### Which Endpoints Require Auth

| Auth Required | Endpoints                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------ |
| **Yes**       | `POST /users`, `GET /recipes`, `POST /recipes`, `GET /recipes/{id}`, `PATCH /recipes/{id}` |
| **Public**    | `GET /users/{id}`                                                                          |

Unauthenticated requests to protected endpoints are rejected at the **API Gateway level** (before the Lambda runs). The response is a 401 with a Cognito-generated error body (e.g., `{"message": "Unauthorized"}`).

> **Privacy note:** `GET /users/{id}` is intentionally public. `GET /recipes/{id}` is **authenticated** — only the recipe's owner can read it. Cross-user access is enforced by the DynamoDB key shape and returns 404 (not 403). Do not rely on UUIDs being unguessable; treat any `GET /recipes/{id}` as owner-scoped.

API Gateway rejects invalid or missing tokens before Lambda with a 401 such as
`{"message": "Unauthorized"}`. Application-level errors use the `error` shape
documented in [Section 7](#7-error-handling); frontend handling accounts for the
gateway and application forms.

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
// Example: 404 — cross-user recipe access (indistinguishable from a missing recipe)
{ "error": "Recipe with id \"xyz\" not found" }
// Example: 400
{ "error": "Field \"name\" is required and must be a non-empty string" }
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
    return this.http.get<T>(`${environment.apiUrl}${path}`).pipe(catchError(this.handleError));
  }

  post<T>(path: string, body: unknown) {
    return this.http
      .post<T>(`${environment.apiUrl}${path}`, body)
      .pipe(catchError(this.handleError));
  }

  patch<T>(path: string, body: unknown) {
    return this.http
      .patch<T>(`${environment.apiUrl}${path}`, body)
      .pipe(catchError(this.handleError));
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
  emailVerified?: boolean; // present after Cognito email confirmation
}
```

---

### POST /users — Create a User

Creates a user profile linked to the authenticated Cognito identity.

| Property    | Detail                          |
| ----------- | ------------------------------- |
| **Method**  | `POST`                          |
| **Path**    | `/users`                        |
| **Auth**    | Required                        |
| **Returns** | 201 — the created `User` object |

**Request:**

```typescript
interface CreateUserRequest {
  name: string; // required, non-empty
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

| Status  | Body                                                                     |
| ------- | ------------------------------------------------------------------------ |
| **201** | The created `User` object                                                |
| **400** | `{"error": "Field \"name\" is required and must be a non-empty string"}` |
| **400** | `{"error": "Invalid JSON in request body"}`                              |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                         |

> **Note:** The `id` is not provided in the request body — it is automatically set to the authenticated user's Cognito `sub` (a Cognito-generated unique identifier from the ID token). The frontend does not generate or choose the user ID.
>
> **Idempotency:** Calling `POST /users` for the same authenticated identity overwrites the existing user record. In practice, this means the frontend can call `POST /users` unconditionally on login — it will either create a new profile or update the existing one. If you need to pre-populate a form with existing data, decode the ID token to get the `sub` claim, then call `GET /users/{sub}` to check if a profile exists already.

---

### GET /users/{id} — Get a User

Fetches a user profile by ID.

| Property    | Detail                                  |
| ----------- | --------------------------------------- |
| **Method**  | `GET`                                   |
| **Path**    | `/users/{id}`                           |
| **Auth**    | **Public** — no authentication required |
| **Returns** | 200 — the `User` object                 |

**Response:**

```typescript
// 200 — User
{
  "id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "name": "Alice",
  "email": "alice@example.com",
  "emailVerified": true // present when the email has been confirmed via Cognito
}
```

| Status  | Body                                          |
| ------- | --------------------------------------------- |
| **200** | The `User` object                             |
| **404** | `{"error": "User with id \"...\" not found"}` |

---

### POST /recipes — Create a Recipe Stub

Creates a new recipe with defaults, owned by the authenticated user.

| Property    | Detail                            |
| ----------- | --------------------------------- |
| **Method**  | `POST`                            |
| **Path**    | `/recipes`                        |
| **Auth**    | Required                          |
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

| Status  | Body                                             |
| ------- | ------------------------------------------------ |
| **201** | The created `Recipe` object with defaults        |
| **401** | `{"error": "Missing or invalid Cognito claims"}` |

> **Note:** The recipe is created with default values. Call `PATCH /recipes/{id}` afterward to populate it with real data. Each `POST` call creates a new recipe with a new UUID — there is no deduplication. Calling `POST` five times creates five recipes.

---

### GET /recipes — List Recipes (Authenticated User)

Returns all recipes owned by the authenticated user, with cursor-based pagination.

| Property    | Detail                                   |
| ----------- | ---------------------------------------- |
| **Method**  | `GET`                                    |
| **Path**    | `/recipes`                               |
| **Auth**    | Required                                 |
| **Returns** | 200 — paginated list of `Recipe` objects |

**Query Parameters:**

| Param    | Type    | Required | Default | Constraints                  |
| -------- | ------- | -------- | ------- | ---------------------------- |
| `limit`  | integer | No       | 20      | 1–100                        |
| `cursor` | string  | No       | —       | Base64url-encoded page token |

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

| Status  | Body                                                                |
| ------- | ------------------------------------------------------------------- |
| **200** | `{"recipes": Recipe[], "cursor"?: string}`                          |
| **400** | `{"error": "Query parameter \"limit\" must be a positive integer"}` |
| **400** | `{"error": "Query parameter \"limit\" must not exceed 100"}`        |
| **400** | `{"error": "Invalid cursor"}`                                       |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                    |

> See [Pagination](#6-pagination) for how to decode and use the cursor.

---

### GET /recipes/{id} — Get a Recipe

Fetches a single recipe owned by the authenticated user.

| Property    | Detail                                              |
| ----------- | --------------------------------------------------- |
| **Method**  | `GET`                                               |
| **Path**    | `/recipes/{id}`                                     |
| **Auth**    | **Required** — only the owner can read their recipe |
| **Returns** | 200 — the `Recipe` object                           |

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

| Status  | Body                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **200** | The `Recipe` object (only if `userId` matches the authenticated `sub`)                                                                      |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                                                                                            |
| **404** | `{"error": "Recipe with id \"...\" not found"}` (also returned when the recipe is owned by another user — the backend does not distinguish) |

> **Frontend handling:** A 404 here can mean either "the recipe does not exist" or "the recipe is owned by another user". Display the same "not found" UI in both cases. Do not retry.

---

### PATCH /recipes/{id} — Update a Recipe

Partially updates a recipe. Ownership is enforced — only the recipe's creator can modify it.

| Property    | Detail                                  |
| ----------- | --------------------------------------- |
| **Method**  | `PATCH`                                 |
| **Path**    | `/recipes/{id}`                         |
| **Auth**    | Required                                |
| **Returns** | 200 — the fully updated `Recipe` object |

**Request:**

```typescript
interface PatchRecipeRequest {
  title?: string; // non-empty string
  portion_number?: number; // finite number
  ingredients?: Ingredient[];
  steps?: string[];
}
```

At least one field must be provided. The following fields are **protected** and silently stripped if included: `id`, `userId`, `__edb_e__`, `__edb_v__`.

```json
{
  "title": "Pasta Carbonara",
  "portion_number": 4,
  "ingredients": [{ "name": "Pasta", "quantity": 400, "unit": "g" }],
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

| Status  | Body                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **200** | The full updated `Recipe` object                                                                                                            |
| **400** | `{"error": "Request body must contain at least one field to update"}`                                                                       |
| **400** | `{"error": "Invalid JSON in request body"}`                                                                                                 |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                                                                                            |
| **404** | `{"error": "Recipe with id \"...\" not found"}` (also returned when the recipe is owned by another user — the backend does not distinguish) |

> **Ownership behavior:** Ownership is enforced by the DynamoDB key shape — there is no read-before-write. `PATCH /recipes/{id}` builds the item key from the authenticated `sub`; if the recipe lives under a different owner, the key doesn't match, ElectroDB's default `attribute_exists(pk) AND attribute_exists(sk)` condition fails, and the backend returns 404 — indistinguishable from a missing recipe (never 403).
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

@Component({/* ... */})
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

    this.api.get<{ recipes: Recipe[]; cursor?: string }>(url).subscribe({
      next: (res) => {
        this.recipes.push(...res.recipes);
        this.cursor = res.cursor;
        this.hasMore = !!res.cursor;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }
}
```

> **Key check:** `this.hasMore = !!res.cursor` — use the **presence/absence** of the `cursor` key, not its value.

### Query Parameters

| Param    | Type    | Default | Range                  |
| -------- | ------- | ------- | ---------------------- |
| `limit`  | integer | 20      | 1–100                  |
| `cursor` | string  | —       | Opaque base64url value |

## 7. Error Handling

### Status Code Reference

| Status  | Meaning                                                                                           | Frontend Action                                                                             |
| ------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **200** | Success with body                                                                                 | Read the response resource directly                                                         |
| **201** | Resource created                                                                                  | Read the response resource (user or recipe)                                                 |
| **400** | Bad request — invalid input                                                                       | Show the `error` message to the user (validation feedback)                                  |
| **401** | Missing or invalid auth                                                                           | Redirect to login; clear stored token                                                       |
| **404** | Resource not found — including cross-user recipe access (indistinguishable from a missing recipe) | Show "not found" or redirect away                                                           |
| **500** | Internal server error                                                                             | Show a generic "Something went wrong" message; never expose the raw error to users          |
| **429** | Too many requests — API Gateway throttling                                                        | Retry with exponential backoff; do not re-login (this is a rate limit, not auth failure)    |
| **504** | Gateway timeout — Lambda didn't respond in time                                                   | Retry; if persistent, the Lambda may be experiencing issues (cold starts + slow DB queries) |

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

Show user-facing notifications for common errors:

```typescript
import { Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar'; // example

@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(private snackBar: MatSnackBar) {}

  intercept(req: HttpRequest<any>, next: HttpHandler) {
    return next.handle(req).pipe(
      catchError((err: HttpErrorResponse) => {
        if (err.status === 0) {
          this.snackBar.open('Network error — check your connection', 'Dismiss');
        } else if (err.status === 401) {
          // Redirect to login — handled by AuthInterceptor or guard
        } else if (err.status === 403) {
          this.snackBar.open('You do not have permission to do that', 'Dismiss');
        } else if (err.status >= 500) {
          this.snackBar.open('Something went wrong. Please try again.', 'Dismiss');
        }
        // 400 and 404 are handled by the component calling the API (contextual messages)
        return throwError(() => err);
      }),
    );
  }
}
```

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

| Field       | Reason                       |
| ----------- | ---------------------------- |
| `id`        | Immutable primary key        |
| `userId`    | Ownership is set at creation |
| `__edb_e__` | ElectroDB internal           |
| `__edb_v__` | ElectroDB internal           |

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
  const keys = Object.keys(body).filter((k) => allowed.includes(k));
  if (keys.length === 0) {
    return 'At least one field is required';
  }
  if (
    body.title !== undefined &&
    (typeof body.title !== 'string' || body.title.trim().length === 0)
  ) {
    return 'Title must be a non-empty string';
  }
  if (body.portion_number !== undefined && !Number.isFinite(body.portion_number)) {
    return 'Portion number must be a valid number';
  }
  return null; // valid
}
```

### Validation Boundary

| Layer                | Responsibility                                                             |
| -------------------- | -------------------------------------------------------------------------- |
| **Frontend**         | Instant feedback, prevent invalid submissions, improve UX                  |
| **Backend handler**  | Type checks, range checks, JSON shape checks (gatekeeping)                 |
| **ElectroDB entity** | Runtime constraints: `Number.isFinite`, non-empty strings, enum membership |
