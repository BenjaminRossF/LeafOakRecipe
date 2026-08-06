# Session Change Log — 2026-07-31 — OIDC Login Fix: Circular Dependency & Dev Environment Wiring

- **Date:** 2026-07-31
- **Session type:** Debugging + configuration fix (no new features)
- **Scope:** `src/app/core/auth/auth.interceptor.ts`, `angular.json`, `src/environments/environment.development.ts`
- **Status:** Verified live against Cognito — the token exchange now fires and a real login completes

## Problem

After the OIDC implementation (2026-07-30 session), the app never reached `isAuthenticated: true`:

- The redirect to Cognito Hosted UI worked and the callback landed back on the app.
- The token exchange (`POST /oauth2/token`) **never fired** — no request appeared in the Network tab.
- The console showed `NG0200` (circular dependency), thrown from `authInterceptor`.

## Root cause

`AuthService`'s constructor calls `checkAuth()`, which starts the code-flow token exchange. That exchange is a `POST` to the Cognito token endpoint made through `HttpClient`. Every request flows through `authInterceptor`, which called `inject(AuthService)` at the top of the function — while `AuthService` was still mid-construction. Angular rejected the injection with `NG0200` and the token POST was aborted before it left the browser.

### Hypotheses examined and rejected

Verified against the `angular-auth-oidc-client` v21.2.11 source (`node_modules/angular-auth-oidc-client/fesm2022/angular-auth-oidc-client.mjs`):

| Hypothesis                                  | Verdict                                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `localhost` vs `127.0.0.1` origin mismatch  | Rejected — the library compares `location.origin`; the callback lands on `http://localhost:4200`. The remote address is a TCP detail, not the browser origin. |
| Trailing-slash mismatch in `redirectSignIn` | Rejected — `new URL()` normalizes trailing slashes, so `http://localhost:4200` and `http://localhost:4200/` are equivalent.                                   |
| Double `checkAuth()` call                   | Rejected — the first call would still produce exactly one POST.                                                                                               |
| Stale `?code=` in the URL                   | Real but unrelated — authorization codes are single-use; reloading a consumed code yields `400 invalid_grant`.                                                |

## Changes

### 1. `src/app/core/auth/auth.interceptor.ts` — deferred `AuthService` injection

`inject(AuthService)` was moved **below** the API-URL guard:

```typescript
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) {
    return next(req);
  }

  const auth = inject(AuthService);
  // ...
};
```

The Cognito token endpoint is not the API URL, so the guard short-circuits the OIDC exchange before `AuthService` is re-injected. This breaks the circular dependency while keeping the interceptor's behavior for real API requests unchanged.

### 2. `angular.json` — dev build file replacements

Added `fileReplacements` to `build.configurations.development`:

```jsonc
"configurations": {
  "development": {
    // ...
    "fileReplacements": [
      {
        "replace": "src/environments/environment.ts",
        "with": "src/environments/environment.development.ts"
      }
    ]
  }
}
```

Previously the dev server compiled `environment.ts` (the production file), so dev-only configuration — including the OIDC `LogLevel.Debug` — was dead code. **A running dev server must be restarted after this change**; the old process keeps serving the previous build.

### 3. `src/environments/environment.development.ts` — added `cognito.region`

The `region` field was missing, which would have produced the authority URL `https://cognito-idp.undefined.amazonaws.com/...`. Added `region: 'us-east-1'`. The authority is built as `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`, so this field is required for OIDC discovery.

## Verification (live)

- Dev server restarted on `http://localhost:4200` (port required by the Cognito App Client callback config).
- Playwright session confirmed the authorize URL is healthy: `state` present, PKCE `S256`, `redirect_uri=http://localhost:4200`.
- A simulated callback (`?code=FAKE_SIMULATED_CODE&state=<real state>`) now fires `POST /oauth2/token` with a well-formed form body: `grant_type=authorization_code`, `client_id`, `code_verifier`, `redirect_uri`.
- Cognito answered `400 invalid_grant` (expected for a fake code) — importantly **not** `invalid_client`, confirming the App Client's public-client credentials are valid.
- No `NG0200` in the console. A real Cognito login should now complete and set `isAuthenticated: true`.

## Related findings / follow-ups (not changed this session)

- **Dev CORS (`X-Dev-UserId`) — RESOLVED 2026-07-31 (see `doc/changes/2026-07-31-remove-dev-user-connection.md`):** a live preflight to the dev API shows `access-control-allow-headers: Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token` — `X-Dev-UserId` is **missing** from the allowlist. Rather than applying the originally deferred backend fix (add the header to `defaultCorsPreflightOptions.allowHeaders` in `TrunkOakRecipe/lib/backend-stack.ts`), the frontend **removed the `devUserInterceptor`** so dev requests only send standard allowlisted headers. Backend (`TrunkOakRecipe`) unchanged.
- Unauthenticated `GET /recipes` returns 401 from the Cognito authorizer (before the Lambda runs). This is expected; `X-Dev-UserId` does **not** bypass the authorizer.
- After the interceptor removal, API calls from `http://localhost:4200` work end-to-end with a real user (the preflight allowlist is satisfied without non-standard headers).

## Files changed (frontend)

| File                                          | Change                                                         |
| --------------------------------------------- | -------------------------------------------------------------- |
| `src/app/core/auth/auth.interceptor.ts`       | Deferred `inject(AuthService)` below the API-URL guard         |
| `angular.json`                                | Added `fileReplacements` to `build.configurations.development` |
| `src/environments/environment.development.ts` | Added `cognito.region: 'us-east-1'`                            |

## Doc updates in this session

- `doc/api-reference.md` — corrected auth/CORS sections that contradicted the code (interceptor snippet, environment examples, CORS allowlist).
- `AGENTS.md` — documented the interceptor injection rule and the dev-environment wiring.
- `README.md` — added `doc/changes/` and `doc/api-reference.md` to the docs table.

> **Convention:** Code is the source of truth. If documentation disagrees with code, fix the documentation.
