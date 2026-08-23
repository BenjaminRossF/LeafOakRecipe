# Mock API Layer (Historical)

> This document describes the former development mock. It is retained as
> migration history, not as current application wiring. The current provider
> is `HttpRecipeApi`; the repository has no mock provider in `app.config.ts`.

## Former design

The former `MockRecipeApi` implemented the `RECIPE_API` token over seed data,
delayed responses, cloned returned values, and accepted `AbortSignal`. Its old
contract used `getAll()`/`getById(id: number)` and numeric seed IDs. That
contract is obsolete: recipe IDs are UUID strings and the current port also
contains create, PATCH, DELETE, and Undo operations.

## Current wiring

`src/app/app.config.ts` provides the production implementation directly:

```ts
{ provide: RECIPE_API, useClass: HttpRecipeApi },
{ provide: USER_API, useClass: HttpUserApi },
```

`HttpRecipeApi` builds URLs from `environment.apiUrl`, waits for auth
readiness, passes abort signals through its request boundary, applies the
Bearer token through `authInterceptor`, and retries one 401 after
`AuthService.refreshToken()`. It implements `getRecipes`, `getRecipeById`,
`createRecipe`, `updateRecipe`, `deleteRecipe`, and `undoDeleteRecipe`.
There is no `vite.config.*`, Angular proxy, or standalone Vite command in this
workspace.

Features still depend only on `RECIPE_API`; they do not import an implementation
or seed data. This keeps the component boundary suitable for a future backend
implementation without pretending that a local mock is the deployed service.

## Test fakes

Feature tests provide a direct fake at the token boundary:

```ts
{ provide: RECIPE_API, useValue: fakeApi }
```

The fake should use string UUID IDs and implement only the methods needed by
the test. Tests for `HttpRecipeApi` should use Angular HTTP testing around the
real class; they should not revive the historical mock provider. If a focused
unit test needs the old mock implementation, construct it directly rather
than adding it to application providers.

## Backend boundary

The recipe API implementation, API Gateway configuration, Lambda conditional
writes, DynamoDB TTL enablement, CORS, and Cognito authorizer are outside this
frontend repository. Their deployed behavior must be verified against
[`doc/api-reference.md`](../api-reference.md) before claiming end-to-end
readiness. In particular, do not use this historical document as evidence that
DELETE/Undo or pagination behavior works locally or in production.
