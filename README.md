# LeafOakRecipe

Angular 22 recipe SPA — browse, create, and edit home-cook recipes. Built with standalone components, signals, OIDC authentication, and an HTTP API layer backed by AWS serverless (API Gateway + Lambda + DynamoDB).

## Quick start

```bash
pnpm install
pnpm start        # http://localhost:4200
pnpm test         # Vitest
pnpm build        # Production build to dist/
```

## Architecture

The frontend is an Angular 22 standalone SPA with an injectable API layer. Authentication uses **`angular-auth-oidc-client`** with Cognito Hosted UI (OIDC). The backend is a serverless REST API on AWS.

```
src/app/
├── core/                       Domain models + API ports + auth
│   ├── models/                 Recipe, Ingredient, User
│   ├── api/                    RecipeApi + UserApi tokens, HTTP implementations
│   └── auth/                   AuthService (OIDC wrapper), interceptors
├── layout/header/              App chrome (sticky nav with auth controls)
├── shared/ui/                  RecipeCard, AuthControls, SaveIndicator, UserBadge
├── features/recipes/           Lazy pages: list, detail, new recipe
├── features/auth/              Signup page
└── app.ts, app.config.ts, app.routes.ts
```

Key technical choices:

- **Signals + `resource()`** for async state — loading, error, empty, and success are first-class states
- **`angular-auth-oidc-client`** — OIDC/OAuth2 with Cognito, token refresh, silent renew
- **`RECIPE_API` / `USER_API` injection tokens** — API layer wired through providers
- **Lazy `loadComponent`** routes — list, detail, new recipe, and signup are separate chunks
- **Tailwind v4 CSS-first** — design tokens in `styles.css`, utilities in templates, no per-component CSS
- **Vitest** via `@angular/build:unit-test`
- **AWS serverless backend** — API Gateway + Lambda (Node.js 22, ARM64) + DynamoDB (single-table)

## Documentation

| Document                                       | What                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| [`AGENTS.md`](AGENTS.md)                       | Commands, conventions, generation rules for developers and AI agents |
| [`doc/architecture.md`](doc/architecture.md)   | Component tree, data flow, dependency graph                          |
| [`doc/api-reference.md`](doc/api-reference.md) | Full API reference — endpoints, auth, CORS, error handling           |
| [`doc/features/`](doc/features/)               | Technical deep-dives per feature                                     |
| [`doc/changes/`](doc/changes/)                 | Session change logs (chronological)                                  |

## Stack

Angular 22 · TypeScript 6.0 · Tailwind CSS v4 · Vitest · pnpm · angular-auth-oidc-client

## Status

- ✅ OIDC authentication with Cognito Hosted UI
- ✅ Recipe CRUD (list, detail, create, edit with auto-save)
- ✅ User signup
- 🔄 User profile detection from Cognito — in progress
