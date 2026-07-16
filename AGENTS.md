# LeafOakRecipe

Angular 22 standalone app with Tailwind CSS v4 and Vitest.

## Commands

| Command | What |
|---------|------|
| `pnpm start` / `ng serve` | Dev server on `http://localhost:4200/` |
| `pnpm build` / `ng build` | Production build to `dist/` |
| `pnpm test` / `ng test` | Vitest (via `@angular/build:unit-test`) |
| `pnpm prettier` | Format with Prettier |

## Stack quirks

- **Tailwind v4** — no `tailwind.config`. Config is done via CSS (`@import 'tailwindcss'` in `styles.css`). Use Tailwind v4 CSS-first config (no `@tailwind` directives, no `darkMode` string config, etc).
- **Angular standalone** — `bootstrapApplication(App, appConfig)`. No `NgModule`. Components declare dependencies via `@Component({ imports: [...] })`.
- **TypeScript 6.0** — `module: "preserve"`, `target: ES2022`.
- **Routing** — `provideRouter(routes)` in `app.config.ts`. Routes defined in `app.routes.ts`.
- **Signals** — used instead of Zone.js-heavy patterns (see `app.ts:11` using `signal()`).
- **Vitest globals** — `describe`, `it`, `expect` are global (configured in `tsconfig.spec.json`).
- **Prettier** — `printWidth: 100`, `singleQuote: true`, angular parser for HTML.
- **EditorConfig** — 2-space indent, UTF-8, LF line endings.

## Architecture

```
src/
├── main.ts              -- Entrypoint (bootstrapApplication)
├── index.html           -- Shell HTML
├── styles.css           -- Global styles + Tailwind
└── app/
    ├── app.ts           -- Root component
    ├── app.html         -- Root template
    ├── app.css          -- Root styles
    ├── app.config.ts    -- App-wide providers
    ├── app.routes.ts    -- Route definitions
    └── app.spec.ts      -- Root component test
```

## Available skills (opencode)

Skills are in `.agents/skills/` and `skills-lock.json`. Key ones for this stack:

- `angular-developer` — Angular code generation & architecture guidance
- `frontend-design` — visual design direction
- `playwright-cli` — e2e browser testing

## Notes

- No CI/CD configured yet. No GitHub Actions workflows.
- OpenCode config at `.config/opencode/opencode.json` uses `@warp-dot-dev/opencode-warp`.
- Generated with Angular CLI 22.0.7. No custom changes beyond scaffolding.
