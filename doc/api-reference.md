# OakRecipe — Frontend API Reference

## 1. Overview & Architecture

### Architecture

The documented backend target is a **serverless API** hosted on AWS. The
repository does not contain the deployed API Gateway definition, so whether
the gateway is REST or HTTP remains an explicit verification item. The
frontend Angular application is a purely static SPA served from S3 via
CloudFront; there is no backend proxy or SSR layer.

```
Browser ──► CloudFront ──► S3 (static assets: HTML, JS, CSS)
    │
    └───────► API Gateway ──► Lambda ──► DynamoDB
                  │               │
                  ▼               ▼
              Cognito        OakRecipe table
            (auth only)      (single-table)
```

| Service             | Role                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **S3 + CloudFront** | Hosts the static Angular app                                                                                                   |
| **API Gateway**     | Expected API frontend; routes requests to Lambda; enforces Cognito auth (gateway type unverified)                              |
| **Cognito**         | User Pool authenticates users; API Gateway validates ID tokens before requests reach Lambda                                    |
| **Lambda**          | Documented target: 8 API functions plus a Cognito PostConfirmation trigger (9 total; Node.js 22, ARM64); deployment unverified |
| **DynamoDB**        | Single-table design via ElectroDB v3; stores users and recipes                                                                 |

The intended request path is: API Gateway receives the HTTP call, validates the
Authorization header (if the endpoint requires auth), then invokes the
appropriate Lambda. The Lambda reads/writes DynamoDB and returns a JSON
response. Gateway proxying and CORS headers are deployment prerequisites, not
verified evidence in this repository.

An architecture diagram is available in the frontend repository at `doc/OakRecipe.json`.

### Prerequisites

Before the frontend can call the API, these must be configured:

- **AWS Account** with the backend stack deployed
- **Cognito User Pool** — User Pool ID and App Client ID (provided by the backend team)
- **API Gateway base URL** — provided after deployment (see [Base URL & CORS](#2-base-url--cors))

**Repository status (2026-08-22):** the frontend is wired to deployed-looking
development and production URLs, but this repository contains no API Gateway,
Lambda, DynamoDB, Cognito-authorizer, or backend deployment definition. The
URLs and Cognito values are configuration inputs, not deployment evidence.
Route, stage, integration, authorizer, CORS, TTL, IAM, and authenticated
browser verification remain blockers. Do not interpret this reference as an
end-to-end readiness claim.

## 2. Base URL & CORS

### URLs

| Environment           | Base URL                                                      |
| --------------------- | ------------------------------------------------------------- |
| **Development build** | `https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev`  |
| **Production build**  | `https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod` |

These are the URLs currently compiled from the two Angular environment files.
Confirm that each URL still identifies the intended deployed stage before a
release; no backend stack or stage evidence is stored here.

### Angular Environment Configuration

```typescript
// src/environments/environment.development.ts
export const environment = {
  production: false,
  apiUrl: 'https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev',
};

// src/environments/environment.ts
export const environment = {
  production: true,
  apiUrl: 'https://xxxxxxxxxx.execute-api.region.amazonaws.com/prod',
};
```

Inject `environment.apiUrl` wherever you construct API call URLs. Angular swaps the file automatically based on the build configuration.

### CORS

**CORS is expected to be handled server-side.** The frontend has no proxy and
calls `environment.apiUrl` directly. The deployed API must allow the exact
CloudFront origin(s), not `*` for credentialed/authenticated browser traffic,
respond to unauthenticated `OPTIONS`, and retain CORS headers on gateway 4XX
and 5XX responses. These settings are currently unverified from this repo.

The intended configuration requires methods `OPTIONS,GET,POST,PATCH,DELETE`
and headers `Authorization,Content-Type`. The exact deployed method/header
allowlist and origin response behavior are unverified. The configured origin
must be emitted as one valid origin value, not a comma-joined origin list.

> Additional AWS-standard headers (`X-Amz-Date`, `X-Api-Key`,
> `X-Amz-Security-Token`) may be allowed by a deployed API Gateway
> configuration, but that allowlist is unverified. The frontend never needs to
> set these manually.
>
> `X-Dev-UserId` appears only in historical local-server notes below. It is not
> configured by this frontend and must not be used as production identity.

### Recipe Lifecycle and Concurrency Contract

The following is the intended backend contract, pending deployed backend
evidence. Recipe lifecycle changes should use conditional DynamoDB updates
rather than relying only on a read-before-write check:

| Operation                        | Required state                               | Successful transition                                                                         | Conflict behavior                                                                            |
| -------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `DELETE /recipes/{id}`           | owner + `ACTIVE`                             | Conditional write atomically sets `PENDING_DELETE`, `undoUntil`, and numeric epoch-second TTL | `409` if already pending or changed concurrently; duplicate DELETE is not idempotent success |
| `POST /recipes/{id}/undo-delete` | owner + `PENDING_DELETE` + `undoUntil > now` | Conditional write restores `ACTIVE` and clears `undoUntil` and TTL                            | `400` for active/expired state; `409` for a concurrent state change                          |
| `PATCH /recipes/{id}`            | owner + `ACTIVE`                             | Updates editable fields only                                                                  | `409` if lifecycle state changes during the update                                           |

Missing or foreign-user recipes return `404`. Ownership is derived from the authenticated
Cognito ID-token `sub` and enforced through the user-scoped DynamoDB partition key; these
operations do not return `403` for cross-user access.

The conditional write is the intended race-safety mechanism. A DELETE condition is
equivalent to `owner/sub matches AND status = ACTIVE`; Undo requires the owner,
`PENDING_DELETE`, and a future deadline; PATCH requires the owner and
`status = ACTIVE`. When a conditional update cannot be applied, the service
re-reads the item to distinguish a missing/foreign resource (`404`) from an
existing resource whose state changed (`409`). The deployed implementation must
never overwrite a newer state. Clients do not automatically retry mutations;
the 409 status and server re-read classification remain backend prerequisites,
not verified frontend behavior.

`undoUntil` is the user-visible recovery deadline and is stored as Unix epoch seconds.
DynamoDB `ttl` is a cleanup eligibility timestamp, also stored as Unix epoch seconds.
TTL cleanup is asynchronous and best-effort; it is not an exact deletion deadline.

### Always-Send Headers

Every API call must include:

| Header          | Value               | Required                         |
| --------------- | ------------------- | -------------------------------- |
| `Content-Type`  | `application/json`  | Yes (for requests with a body)   |
| `Authorization` | `Bearer <id_token>` | Only for authenticated endpoints |

### Angular HttpInterceptor (Generic Historical Example)

> Historical/generic pattern only. The current Angular 22 application uses the
> functional `authInterceptor` wiring documented in [Current Angular wiring](#current-angular-wiring).

Use an interceptor to attach the Authorization header globally:

```typescript
import { Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler } from '@angular/common/http';
import { AuthService } from './auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private auth: AuthService) {}

  intercept(req: HttpRequest<any>, next: HttpHandler) {
    const token = this.auth.getIdToken();
    if (token) {
      req = req.clone({
        setHeaders: { Authorization: `Bearer ${token}` },
      });
    }
    return next.handle(req);
  }
}
```

Register it in `app.config.ts` or `app.module.ts` (depending on your Angular version) with `provideHttpClient(withInterceptorsFromDi())`.

### Current Angular wiring

The actual Angular 22 standalone configuration uses
`provideHttpClient(withInterceptors([authInterceptor]))` and binds
`RECIPE_API` to `HttpRecipeApi` in `src/app/app.config.ts`. `HttpRecipeApi`
uses `environment.apiUrl`, waits for `AuthService.waitForReady()`, supports
`AbortSignal`, applies a 20-second request timeout, and retries one 401 after
token refresh. It exposes the six recipe operations documented below. The
frontend does not use the historical proxy, mock-auth header, or a numeric ID.

### X-Dev-UserId Header (Historical Only)

Older backend notes referred to a mock Cognito middleware and an `X-Dev-UserId`
header. No such middleware or header is configured in this frontend workspace;
the current application uses Cognito OIDC and a Bearer token.

## 3. Authentication

### Cognito Configuration (Generic Historical Example)

> Historical/generic Cognito configuration reference. The current application
> uses `angular-auth-oidc-client` through `AuthService` and `provideAuth()`; it
> does not configure Amplify directly.

The backend uses **Cognito User Pools** as the sole authentication provider. The frontend must configure:

```typescript
// src/environments/environment.development.ts
export const environment = {
  production: false,
  apiUrl: 'https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev',
  cognito: {
    userPoolId: 'us-east-1_XXXXXXXXX',
    clientId: 'XXXXXXXXXXXXXXXXXXXXXXXXXX',
    domain: 'xxxxxxxxxx.auth.us-east-1.amazoncognito.com',
  },
};
```

The alternative client-library approach shown here is not the current frontend
implementation. Values are provided by the backend team.

> **Current development note:** Development builds retain Cognito configuration
> and call the configured `/dev` API directly. Historical mock-auth guidance
> is retained below only as a non-current reference.

### Obtaining the ID Token (Generic Historical Example)

The frontend must send the user through Cognito's Hosted UI login flow and capture the **ID token** from the callback. The following Amplify example is retained for historical/generic reference only:

```typescript
import { Amplify } from 'aws-amplify';
import { signInWithRedirect, fetchAuthSession } from '@aws-amplify/auth';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: environment.cognito.userPoolId,
      userPoolClientId: environment.cognito.clientId,
      loginWith: {
        oauth: {
          domain: environment.cognito.domain,
          scopes: ['openid', 'email', 'profile'],
          redirectSignIn: [window.location.origin],
          redirectSignOut: [window.location.origin],
          responseType: 'code',
        },
      },
    },
  },
});

// Trigger login
await signInWithRedirect();

// After redirect, get tokens
const session = await fetchAuthSession();
const idToken = session.tokens?.idToken?.toString();
const accessToken = session.tokens?.accessToken?.toString();
```

> **Why capture the access token?** Amplify uses the refresh token internally to obtain new ID and access tokens when they expire. The access token is **never sent to the backend** — only the ID token goes in the `Authorization` header.
>
> **SPA security:** The `responseType: 'code'` (authorization code flow) with Amplify v6 automatically uses PKCE, which is essential for single-page applications. If you switch to `amazon-cognito-identity-js` or another library, ensure PKCE is enabled.

````

### ID Token vs Access Token

| Property | ID Token | Access Token |
|---|---|---|
| **`sub` format** | Cognito-generated UUID | Different — `{region}_{userPoolId}.{username}` (NOT the same as the ID token) |
| **`token_use` claim** | `id` | `access` |
| **Used by backend** | **Yes** — the `sub` claim becomes the user's ID | No |
| **Sent to backend** | As `Authorization: Bearer <id_token>` | Not sent |

**Always send the ID token.** The backend extracts `event.requestContext.authorizer.claims.sub` from the ID token and uses that value as the user's internal `id`. Sending the access token will fail because API Gateway's Cognito authorizer validates the `token_use` claim — and only `id` tokens pass that check.

> **Important:** The `sub` format is a Cognito-specific opaque identifier. Do not strictly validate it as a UUID — AWS explicitly advises against this. It is a stable, unique string per user.

### Token Refresh & Session Management (Generic Historical Example)

Cognito ID tokens expire (default: 60 minutes). Rather than calling `fetchAuthSession()` before every request, cache the token and refresh only when needed:

```typescript
private tokenCache: { token: string; expiresAt: number } | null = null;

async getIdToken(): Promise<string | null> {
  // Return cached token if still valid (with 5-minute buffer)
  if (this.tokenCache && Date.now() < this.tokenCache.expiresAt - 5 * 60 * 1000) {
    return this.tokenCache.token;
  }
  // Fetch fresh token
  const session = await fetchAuthSession();
  const idToken = session.tokens?.idToken?.toString() ?? null;
  if (idToken) {
    const payload = JSON.parse(atob(idToken.split('.')[1]));
    this.tokenCache = { token: idToken, expiresAt: payload.exp * 1000 };
  }
  return idToken;
}
````

Alternatively, call `fetchAuthSession()` and let the interceptor retry on 401 with a fresh token — simpler but adds one extra round-trip on expiry.

### Which Endpoints Require Auth

| Auth Required | Endpoints                                                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Yes**       | `POST /users`, `GET /recipes`, `POST /recipes`, `GET /recipes/{id}`, `PATCH /recipes/{id}`, `DELETE /recipes/{id}`, `POST /recipes/{id}/undo-delete` |
| **Public**    | `GET /users/{id}`                                                                                                                                    |

Unauthenticated requests to protected endpoints are rejected at the **API Gateway level** (before the Lambda runs). The response is a 401 with a Cognito-generated error body (e.g., `{"message": "Unauthorized"}`).

> **Privacy note:** `GET /users/{id}` is intentionally public. Every `/recipes` endpoint is **authenticated** — only the recipe's owner can read or modify it. Cross-user access is enforced by the DynamoDB key shape and returns 404 (not 403). Do not rely on UUIDs being unguessable; treat any `/recipes/{id}` operation (GET, PATCH, DELETE, undo-delete) as owner-scoped.

> **Two possible 401 body shapes must be supported.** API Gateway's Cognito
> authorizer may reject invalid/missing tokens with `{"message": "Unauthorized"}`
> before Lambda runs; an application 401 may use `{"error": "Missing or invalid
Cognito claims"}`. The error handling code in [Section 7](#7-error-handling)
> accounts for both shapes. Which shape is deployed remains unverified.

### Local Development (Mock Auth, Historical)

The old local dev server used mock auth. It is not part of the current Angular
application or configured API boundary. Development builds currently point at
the configured `/dev` API URL and Cognito settings in
`environment.development.ts`. The historical behavior was:

1. **`X-Dev-UserId` HTTP header** — per-request user identity
2. **`DEV_USER_ID` environment variable** — shared identity for all requests
3. **Default** — falls back to `local-test-user`

```bash
# Start server with a fixed user ID
DEV_USER_ID=my-test-user pnpm dev
```

```typescript
// Or send per-request
this.http.post(`${apiUrl}/users`, body, {
  headers: { 'X-Dev-UserId': 'my-test-user' },
});
```

The middleware converts the user ID into the same `event.requestContext.authorizer.claims.sub` shape that production Cognito provides — handlers see it identically in both environments.

### Deployment verification required

Before relying on the contract, capture evidence for the deployed API Gateway
type (REST or HTTP), stage URL, every recipe route and Lambda integration,
unauthenticated OPTIONS, exact configured CloudFront origin(s), gateway-error
CORS, and the `Authorization`/`Content-Type` allowlist. Verify the Cognito
authorizer's deployed user-pool issuer, audience/client or required scopes,
identity source, token type, and attachment to every recipe route. Lambda must
derive ownership only from the validated token `sub`, never request data.

Also capture DynamoDB TTL attribute enablement and numeric epoch-second values,
IAM permissions, frontend build/version-to-deployment mapping, and authenticated
browser evidence for owner success, 401, cross-user 404, expired Undo,
concurrency, PATCH-vs-DELETE ordering, and timeout reconciliation. None of
that evidence is present in this repository; backend/deployment/CORS/Cognito
verification is a blocker and readiness is intentionally unclaimed.

## 4. Request/Response Patterns

### Response Envelope

Every API response follows the AWS API Gateway proxy format. The HTTP client (e.g., Angular's `HttpClient`) handles the HTTP-level properties and deserializes the `body` JSON automatically — the application sees the parsed resource directly.

```typescript
// Raw API Gateway response (handled by HttpClient internally):
interface ApiGatewayResponse {
  statusCode: number;
  headers: {
    'Content-Type': 'application/json';
    'Access-Control-Allow-Origin': '<exact-cloudfront-origin>';
  };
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

### Generic Angular API Service (Generic Example)

> Generic reference pattern, not the service currently shipped by this repository.
> The current implementation is `HttpRecipeApi` and uses Angular 22 `inject()`-based
> services as described above.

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

  delete<T>(path: string) {
    return this.http.delete<T>(`${environment.apiUrl}${path}`).pipe(catchError(this.handleError));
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
  unit: 'g' | 'kg' | 'mg' | 'cup' | 'tsp' | 'tbsp' | 'u' | 'l' | 'ml';
}

interface Recipe {
  id: string;
  userId: string;
  title: string;
  portion_number: number;
  ingredients: Ingredient[];
  steps: string[];
  status: 'ACTIVE' | 'PENDING_DELETE';
  undoUntil?: number; // epoch seconds — present while the recipe is PENDING_DELETE (soft-delete undo window)
  ttl?: number; // epoch seconds — DynamoDB TTL eligibility time; cleanup is eventual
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
  "steps": [],
  "status": "ACTIVE"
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
    { "id": "...", "userId": "...", "title": "Pasta", "portion_number": 2, "ingredients": [...], "steps": [...], "status": "ACTIVE" },
    { "id": "...", "userId": "...", "title": "Salad", "portion_number": 1, "ingredients": [...], "steps": [...], "status": "ACTIVE" }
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

> **Lifecycle filtering:** Collection results exclude recipes whose `status` is `PENDING_DELETE`.
> DynamoDB applies this filter after reading up to the requested limit, so a page may contain fewer
> recipes than requested and may require additional reads. The cursor remains opaque and valid; do
> not assume every page has exactly `limit` items. Direct `GET /recipes/{id}` is intentionally
> unfiltered, so the owner can retrieve a pending recipe and its `status`, `undoUntil`, and `ttl`
> during the recovery window.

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
  ],
  "status": "ACTIVE"
}
```

| Status  | Body                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **200** | The `Recipe` object (only if `userId` matches the authenticated `sub`)                                                                      |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                                                                                            |
| **404** | `{"error": "Recipe with id \"...\" not found"}` (also returned when the recipe is owned by another user — the backend does not distinguish) |

> **Frontend handling:** A 404 here can mean either "the recipe does not exist" or "the recipe is owned by another user". Display the same "not found" UI in both cases. Do not retry.
>
> **Lifecycle fields:** `status` is always present — `"ACTIVE"` normally, `"PENDING_DELETE"` after a soft delete (see [DELETE /recipes/{id}](#delete-recipesid--soft-delete-a-recipe)). While a recipe is `PENDING_DELETE`, `undoUntil` and `ttl` (both epoch seconds) are also present.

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

At least one field must be provided. The following fields are **protected** and silently stripped if included: `id`, `userId`, `__edb_e__`, `__edb_v__`, `status`, `undoUntil`, `ttl`.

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
  "steps": ["Boil water", "Cook pasta"],
  "status": "ACTIVE"
}
```

| Status  | Body                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **200** | The full updated `Recipe` object                                                                                                            |
| **400** | `{"error": "Request body must contain at least one field to update"}`                                                                       |
| **400** | `{"error": "Invalid JSON in request body"}`                                                                                                 |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                                                                                            |
| **404** | `{"error": "Recipe with id \"...\" not found"}` (also returned when the recipe is owned by another user — the backend does not distinguish) |
| **409** | `{"error": "Recipe with id \"...\" changed during the update"}` when lifecycle state changed concurrently                                   |

> The 409 row and body above are the intended backend contract, pending
> deployment verification. They are not observed frontend behavior.

> **Concurrency and ownership behavior:** Ownership is enforced by the DynamoDB key shape. The
> service conditionally updates only when the recipe exists and `status = ACTIVE`; a failed
> conditional write is re-read and classified as 404 when missing/foreign or 409 when lifecycle
> state changed. A foreign recipe remains indistinguishable from a missing recipe (never 403).
>
> **Frontend handling:** If you receive a 404 on PATCH for a recipe you had just loaded, the recipe was likely deleted by another client or session. Display a "This recipe no longer exists" message and navigate away — do not retry.

---

### DELETE /recipes/{id} — Soft Delete a Recipe

Marks a recipe for deletion instead of removing it immediately. The recipe
stays in the database with `status: "PENDING_DELETE"` and becomes eligible for
DynamoDB TTL cleanup at `ttl`; cleanup is asynchronous and best effort, not an
exact deletion deadline. Ownership is enforced — only the recipe's creator can
soft-delete it.

| Property    | Detail                                                         |
| ----------- | -------------------------------------------------------------- |
| **Method**  | `DELETE`                                                       |
| **Path**    | `/recipes/{id}`                                                |
| **Auth**    | **Required** — only the owner can soft-delete their recipe     |
| **Returns** | 200 — the updated `Recipe` object (`status: "PENDING_DELETE"`) |

**Request:** No request body. The recipe ID is taken from the path parameter `{id}`.

**Response:**

```typescript
// 200 — Recipe (soft-deleted)
{
  "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "userId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "title": "Pasta Carbonara",
  "portion_number": 2,
  "ingredients": [
    { "name": "Pasta", "quantity": 200, "unit": "g" }
  ],
  "steps": [
    "Boil water",
    "Cook pasta"
  ],
  "status": "PENDING_DELETE",
  "undoUntil": <undo-deadline-epoch-seconds>, // user-visible recovery deadline
  "ttl": <cleanup-eligibility-epoch-seconds>  // TTL eligibility; cleanup is eventual
}
```

| Status  | Body                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **200** | The updated `Recipe` object (`status: "PENDING_DELETE"`)                                                                                    |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                                                                                            |
| **404** | `{"error": "Recipe with id \"...\" not found"}` (also returned when the recipe is owned by another user — the backend does not distinguish) |
| **409** | `{"error": "Recipe with id \"...\" is already pending deletion"}`                                                                           |
| **409** | `{"error": "Recipe with id \"...\" changed during the update"}` when the lifecycle state changes concurrently                               |

> The DELETE 409 rows and bodies above are the intended backend contract,
> pending deployment verification. They are not observed frontend behavior.

> **Frontend handling:** A 404 here means "the recipe does not exist" **or** "the recipe is owned by another user" — same semantics as GET and PATCH. Display the standard "not found" UI; do not treat it as a permission error.
>
> **Recoverability:** `undoUntil` is the user-visible recovery deadline. Call `POST /recipes/{id}/undo-delete`
> while `undoUntil > currentTime`; equality is expired and returns 400. TTL is
> an epoch-second cleanup-eligibility value and only eventual cleanup; it is not
> the recovery-window authority.
>
> **Local dev:** No local Express API or mock-auth route is present in this
> frontend repository. DELETE behavior must be verified against the intended
> deployed API; this document does not claim local parity.

---

### POST /recipes/{id}/undo-delete — Undo Recipe Deletion

Restores a soft-deleted recipe back to active status. Only succeeds while the recipe is still in the `PENDING_DELETE` state and the undo window has not expired.

| Property    | Detail                                                            |
| ----------- | ----------------------------------------------------------------- |
| **Method**  | `POST`                                                            |
| **Path**    | `/recipes/{id}/undo-delete`                                       |
| **Auth**    | **Required** — only the owner can undo the delete of their recipe |
| **Returns** | 200 — the updated `Recipe` object (`status: "ACTIVE"`)            |

**Request:** No request body. The recipe ID is taken from the path parameter `{id}`.

**Response:**

```typescript
// 200 — Recipe (restored)
{
  "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "userId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "title": "Pasta Carbonara",
  "portion_number": 2,
  "ingredients": [
    { "name": "Pasta", "quantity": 200, "unit": "g" }
  ],
  "steps": [
    "Boil water",
    "Cook pasta"
  ],
  "status": "ACTIVE"
  // note: undoUntil and ttl are removed from the item on undo
}
```

| Status  | Body                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **200** | The updated `Recipe` object (`status: "ACTIVE"`, without `undoUntil`/`ttl`)                                                                 |
| **400** | `{"error": "Recipe with id \"...\" is not pending deletion"}`                                                                               |
| **400** | `{"error": "Undo window for recipe with id \"...\" has expired"}`                                                                           |
| **401** | `{"error": "Missing or invalid Cognito claims"}`                                                                                            |
| **404** | `{"error": "Recipe with id \"...\" not found"}` (also returned when the recipe is owned by another user — the backend does not distinguish) |
| **409** | `{"error": "Recipe with id \"...\" changed during the update"}` when the item changes concurrently                                          |

> The Undo 409 row and body above are the intended backend contract, pending
> deployment verification. They are not observed frontend behavior.

> **Frontend handling:** A 404 has the same semantics as the other recipe endpoints — "not found" or "owned by another user". Show the standard "not found" UI.
>
> **Undo window:** The undo must happen while the epoch-second `undoUntil`
> deadline is in the future. A 400 with `"Undo window for recipe with id
\"...\" has expired"` means the recipe is not recoverable through this API;
> TTL cleanup is unrelated to recovery. Do not retry.
>
> **Local dev:** No local Express API or mock-auth route is present in this
> frontend repository. Undo behavior must be verified against the intended
> deployed API; this document does not claim local parity.

### Known Gaps

The following are **not yet implemented**:

- **User deletion** — users cannot be deleted via the API
- **Hard delete** — recipes can only be **soft** deleted (`DELETE /recipes/{id}`); there is no endpoint that permanently removes a recipe. A soft-deleted recipe becomes eligible for DynamoDB TTL cleanup at its numeric epoch-second `ttl` value; cleanup is eventual and asynchronous.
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

### Angular "Load More" Pattern (Generic Example)

> Generic historical example. The current recipe list uses its guarded imperative
> `loadPage()` implementation and signal state; this snippet is not a second
> application implementation to copy into the repository.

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

| Status  | Meaning                                                                                               | Frontend Action                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **200** | Success with body                                                                                     | Read the response resource directly                                                           |
| **201** | Resource created                                                                                      | Read the response resource (user or recipe)                                                   |
| **400** | Bad request — invalid input                                                                           | Show the `error` message to the user (validation feedback)                                    |
| **401** | Missing or invalid auth                                                                               | Redirect to login; clear stored token                                                         |
| **404** | Resource not found — including cross-user recipe access (indistinguishable from a missing recipe)     | Show "not found" or redirect away                                                             |
| **409** | Intended lifecycle conflict — concurrent state change or duplicate delete; deployed status unverified | Surface the conflict and do not blindly retry; any fresh-read policy is unverified            |
| **500** | Internal server error                                                                                 | Show a generic "Something went wrong" message; never expose the raw error to users            |
| **429** | Too many requests — API Gateway throttling (deployment behavior unverified)                           | Offer an explicit retry; do not re-login (this is a rate limit, not auth failure)             |
| **504** | Gateway timeout — Lambda did not respond in time (deployment behavior unverified)                     | Offer an explicit retry; do not infer cold-start or timeout configuration from this reference |

### Error Body Shape

All application errors use the same shape. Parse it as:

```typescript
interface ApiErrorBody {
  error: string;
}
```

### Request Timeouts & Cold Starts

Lambda functions may experience cold starts, but cold-start latency and the
deployed Lambda timeout are unverified here. The Angular `HttpClient` has no
default timeout; the current `HttpRecipeApi` applies a 20-second client-side
timeout. Configure or verify backend timeout behavior separately:

```typescript
// In AppModule or AppConfig — example with Angular standalone
provideHttpClient(
  withInterceptorsFromDi(),
  // Add a timeout interceptor or set per-request timeout
);
```

For the first API call after app load, show a loading indicator. The commonly
cited API Gateway 29-second limit and any 10-second Lambda configuration are
deployment claims that must be verified against the actual gateway type and
Lambda configuration; they are not evidence in this repository.

If you receive a 504, surface a retryable error and let the user explicitly
retry. The frontend does not automatically retry mutation requests. The only
automatic retry in `HttpRecipeApi` is one 401 refresh-and-retry attempt, after
which the original error is preserved.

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

### Angular Error Interceptor (Generic Historical Example)

> Generic historical example only. This repository does not use Angular Material's
> `MatSnackBar`; current feature and toast error handling is documented above.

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

- `ingredients[].unit`: must be one of `g`, `kg`, `mg`, `cup`, `tsp`, `tbsp`, `u`, `l`, `ml`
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

| Field       | Reason                                                                |
| ----------- | --------------------------------------------------------------------- |
| `id`        | Immutable primary key                                                 |
| `userId`    | Ownership is set at creation                                          |
| `__edb_e__` | ElectroDB internal                                                    |
| `__edb_v__` | ElectroDB internal                                                    |
| `status`    | Lifecycle state is controlled by delete/undo endpoints                |
| `undoUntil` | Undo deadline is controlled by the delete/undo lifecycle              |
| `ttl`       | DynamoDB cleanup timestamp is controlled by the delete/undo lifecycle |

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
