---
name: vitest-developer
description: >-
  Expert guidance on Vitest — the blazing-fast unit test framework powered by Vite. Triggers whenever a user mentions Vitest, testing, unit tests, mocking (vi.fn, vi.mock, vi.spyOn), snapshots (toMatchSnapshot, inline snapshots), code coverage, browser testing, type testing, test configuration, setup/teardown, async testing, fixtures, test filtering, CLI commands, test tags, reporters, parallelism, or any Vitest-related concept. Use this skill INSTEAD of general testing advice when Vitest is involved. Do NOT use for Jest-only, Mocha-only, or Cypress-only questions — redirect to Vitest equivalents.
compatibility:
  - requires: Node.js 20.19+ or 22.12+
---

# Vitest Developer Skill

## 1. Core Philosophy

Vitest shares Vite's config, transform pipeline, and plugin system. Key design principles:

| Principle               | What it means                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| **Vite-native**         | Same `vite.config.ts`, same resolvers, same plugins — no separate config to maintain        |
| **Parallel by default** | Test files run in isolated `node:child_process` (`forks`) or worker threads (`threads`)     |
| **Jest-compatible**     | `expect`, `describe`, `it`, `vi.fn()`, `vi.mock()` — drop-in migration with minimal changes |
| **ESM & TS native**     | No `ts-jest` needed. TypeScript, JSX, PostCSS, and CSS Modules work out of the box          |
| **Watch mode**          | Smart dependency-graph-based re-running — only affected tests re-execute on file change     |

> **⚠️ For this project (LeafOakRecipe):** Uses Angular 22 standalone with `@angular/build:unit-test` (Vitest via `@angular-devkit/build-angular:vite`). Vitest globals (`describe`, `it`, `expect`) are configured in `tsconfig.spec.json`. Prefer `pnpm test` / `ng test`. Path aliases: `@app/*`, `@shared/*`.

---

## 2. Getting Started

```bash
# Install in existing project
pnpm add -D vitest

# In package.json:
# "scripts": { "test": "vitest" }

# Or scaffold configuration interactively:
npx vitest init        # Node
npx vitest init browser  # Browser mode
```

Minimal config (`vitest.config.ts`):

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
  },
});
```

Test files match `**/*.test.{ts,js}` and `**/*.spec.{ts,js}` by default. If `globals: true`, add `"types": ["vitest/globals"]` to `tsconfig.json`.

---

## 3. CLI Commands

| Command                            | Purpose                                   |
| ---------------------------------- | ----------------------------------------- |
| `vitest`                           | Watch mode (dev) / run mode (CI)          |
| `vitest run`                       | Single run, no watch                      |
| `vitest watch`                     | Watch mode explicitly                     |
| `vitest related src/file.ts --run` | Run tests covering specified source files |
| `vitest bench`                     | Run benchmarks                            |
| `vitest init`                      | Scaffold configuration                    |
| `vitest list`                      | Print matching test names                 |
| `vitest --ui`                      | Launch interactive UI (`@vitest/ui`)      |

**Key flags:**

| Flag                                  | Purpose                                            |
| ------------------------------------- | -------------------------------------------------- |
| `-t "test name"`                      | Filter by name (regex)                             |
| `vitest file.test.ts:10`              | Filter by line number                              |
| `--shard=1/3`                         | CI sharding                                        |
| `--project=e2e`                       | Filter by project (wildcards + negation supported) |
| `--changed`                           | Run tests against changed files                    |
| `--bail 1`                            | Stop after first failure                           |
| `--coverage`                          | Enable coverage                                    |
| `--merge-reports`                     | Merge blob reports from sharded CI runs            |
| `--typecheck`                         | Enable type testing                                |
| `--pool=threads`                      | Use worker threads instead of child processes      |
| `--no-file-parallelism`               | Run test files sequentially                        |
| `--inspect-brk --no-file-parallelism` | Debugging profile                                  |
| `-u` / `--update`                     | Update snapshots                                   |

---

## 4. Writing Tests

### Basic Structure

```ts
import { describe, expect, test } from 'vitest';

test('adds two numbers', () => {
  expect(1 + 1).toBe(2);
});

describe('Math utilities', () => {
  test('multiplies', () => {
    expect(2 * 3).toBe(6);
  });
});
```

`it` is an alias for `test`. Group with `describe` (prefer shallow nesting, max 2 levels).

### Skipping and Focusing

```ts
test.only('focus this', () => {
  /* only this runs */
});
test.skip('skip this', () => {
  /* skipped */
});
test.todo('implement later'); // placeholder — reports as skipped
```

### Parameterized Tests (`test.for` — preferred over legacy `test.each`)

```ts
test.for([
  [1, 1, 2],
  [1, 2, 3],
])('add(%i, %i) -> %i', ([a, b, expected]) => {
  expect(a + b).toBe(expected);
});
```

Placeholders: `%i` (integer), `%s` (string), `%f` (float), `$property` for objects.

### Execution Model

- **Test files** run in parallel (isolated processes/workers) by default.
- **Tests within a file** run sequentially. Opt into within-file parallelism with `test.concurrent`.
- **Concurrent tests** only benefit async/IO-bound tests — not CPU-bound logic.

### Best Practices

- Test the **contract** (inputs → outputs), not implementation details.
- **Arrange, Act, Assert** — setup data, call function, check result.
- One behavior per test; split at "and".
- **Mock**: network requests, file system, databases, non-deterministic values (dates, random).
- **Don't mock**: the thing you're testing, fast/reliable pure functions.
- For HTTP mocking, prefer MSW (Mock Service Worker) over mocking `fetch` directly.
- For time, use `vi.useFakeTimers()` / `vi.setSystemTime()`.
- Write a failing test before fixing a bug to confirm regression prevention.

---

## 5. Matchers / Assertions

| Category       | Matcher                                          | Use                                                                   |
| -------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| **Equality**   | `toBe(value)`                                    | Strict equality via `Object.is` — primitives only                     |
|                | `toEqual(value)`                                 | Deep recursive comparison — different references with same shape pass |
|                | `toStrictEqual(value)`                           | Stricter: checks `undefined` props, sparse arrays, constructor types  |
| **Truthiness** | `toBeNull()`, `toBeUndefined()`, `toBeDefined()` | Exact null/undefined checks                                           |
|                | `toBeTruthy()`, `toBeFalsy()`                    | Truthy/falsy checks — use the most precise matcher                    |
| **Numbers**    | `toBeGreaterThan()`, `toBeLessThan()`, etc.      | Numeric comparisons                                                   |
|                | `toBeCloseTo(value, decimals?)`                  | Floating-point comparisons (avoids `0.1 + 0.2 !== 0.3`)               |
| **Strings**    | `toMatch(regex)`                                 | Regex match                                                           |
| **Arrays**     | `toContain(item)`                                | Checks inclusion via `===`                                            |
|                | `toContainEqual(item)`                           | Deep equality check for an array item                                 |
| **Objects**    | `toMatchObject(subset)`                          | Check subset of properties — ignores extra props                      |
|                | `toHaveProperty(path, value?)`                   | Dot-separated nested property check                                   |
| **Exceptions** | `toThrow(message?)`                              | Assert function throws. **Always wrap in arrow function**             |
| **Negation**   | `.not`                                           | Prefix: `expect(value).not.toBe(0)`                                   |

**Asymmetric matchers** for partial matching:

```ts
expect(user).toEqual({
  id: expect.any(Number),
  email: expect.stringContaining('@'),
  roles: expect.arrayContaining(['viewer']),
});
```

Available: `expect.any(Constructor)`, `expect.stringContaining(str)`, `expect.stringMatching(regex)`, `expect.arrayContaining(arr)`, `expect.objectContaining(obj)`.

**Soft assertions** (`expect.soft`) — records failures but lets the test continue. Ideal for validating multiple independent fields at once.

---

## 6. Setup and Teardown

### Hooks

| Hook                       | Runs                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| `beforeAll` / `afterAll`   | Once per file (before/after all tests). For expensive setup (DB connections, server startup). |
| `beforeEach` / `afterEach` | Before/after **every** test (even failing ones). Ensures clean state.                         |
| `onTestFinished(cb)`       | Register cleanup directly inside a test — co-locates setup and teardown.                      |

Hooks inside `describe` apply only to that block. Top-level hooks apply to all tests in the file. Execution order: outer `beforeEach` → inner `beforeEach` → test → inner `afterEach` → outer `afterEach`.

### Fixtures with `test.extend` (Preferred over `let` + `beforeEach`)

```ts
const test = baseTest
  .extend('db', async ({}, { onCleanup }) => {
    const db = await createDatabase();
    onCleanup(() => db.close());
    return db;
  })
  .extend('user', async ({ db }) => {
    return await db.createUser({ name: 'Alice' });
  });

test('user is created', ({ db, user }) => {
  expect(user.name).toBe('Alice');
});
```

Fixtures are lazily initialized (only when destructured by a test), can depend on each other, and have scopes: `worker` (once per worker) → `file` (once per file) → `test` (default). Use `test.override()` to change fixture values for specific suites.

### Setup Files

```ts
export default defineConfig({
  test: { setupFiles: ['./test/setup.js'] },
});
```

Runs before every test file. Use for polyfills, custom matchers, global configuration.

---

## 7. Async Testing

```ts
test('fetches user', async () => {
  const user = await fetchUser(1);
  expect(user.name).toBe('Alice');
});

// Promise resolution/rejection:
await expect(fetchUser(1)).resolves.toMatchObject({ name: 'Alice' });
await expect(fetchInvalidUser()).rejects.toThrow('User not found');
```

**Always `await` `.resolves` / `.rejects`** — otherwise assertions silently never run. Guard with `expect.hasAssertions()` or `expect.assertions(n)`. Enable globally via `expect.requireAssertions` in config.

Default timeout: 5 seconds. Per-test override: `test('...', async () => {}, 10_000)`. Global config: `testTimeout`.

---

## 8. Mock Functions

### `vi.fn()` — Creating Mocks

```ts
const getApples = vi.fn();
getApples();
expect(getApples).toHaveBeenCalled();
expect(getApples).toHaveBeenCalledTimes(1);

// Return value control:
getApples.mockReturnValue(10);
getApples.mockReturnValueOnce(20); // one-time, falls back to default

// Async: vi.fn().mockResolvedValue(val) / .mockRejectedValue(err)

// Custom implementation:
const add = vi.fn((a, b) => a + b);
add.mockImplementation((a, b) => a + b); // explicit alternative
```

### `vi.spyOn(obj, method)` — Spying

```ts
const spy = vi.spyOn(calculator, 'add');
expect(calculator.add(1, 2)).toBe(3); // original still executes
spy.mockReturnValue(42); // override
spy.mockRestore(); // restore original
```

### `vi.mock()` — Module Mocking

```ts
// Always use import() for type safety (hoisted to top of file):
vi.mock(import('./db.js'), () => ({
  getUser: vi.fn(),
}));

// Partial mock:
vi.mock(import('./path.js'), async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, mocked: vi.fn() };
});

// Auto-spy on all exports:
vi.mock(import('./module.js'), { spy: true });
```

`vi.mock()` is **hoisted** to the top of the file — runs before any imports. Only mocks _external_ access; internal calls within the module use real implementations.

### Call Inspection

| Matcher                               | Purpose                                    |
| ------------------------------------- | ------------------------------------------ |
| `toHaveBeenCalled()`                  | Called at least once                       |
| `toHaveBeenCalledTimes(n)`            | Called exactly n times                     |
| `toHaveBeenCalledWith(...args)`       | Called with specific args at least once    |
| `toHaveBeenNthCalledWith(n, ...args)` | Nth call arguments (1-indexed)             |
| `toHaveBeenLastCalledWith(...args)`   | Last call arguments                        |
| `.mock.calls`                         | Raw array of call arguments per invocation |
| `.mock.results`                       | Array of `{ type: 'return'                 | 'throw', value }` |

### Cleaning Up Mocks

| Method          | Effect                                         |
| --------------- | ---------------------------------------------- |
| `mockClear()`   | Clears call history, keeps implementation      |
| `mockReset()`   | Clears history + removes custom implementation |
| `mockRestore()` | Spies only — restores original method          |

Enable `restoreMocks: true` in config for automatic cleanup between tests.

### Other Mocking Utilities

```ts
vi.setSystemTime(new Date('2026-01-01')); // time mocking
vi.useRealTimers(); // restore real timers
vi.stubGlobal('__VERSION__', '1.0.0'); // global variable mock
vi.stubEnv('VITE_ENV', 'staging'); // environment variable mock
```

---

## 9. Snapshots

### Types

| Method                    | Storage                                                                         |
| ------------------------- | ------------------------------------------------------------------------------- |
| `toMatchSnapshot()`       | `__snapshots__/` directory — **commit `.snap` files and review in code review** |
| `toMatchInlineSnapshot()` | Stored as string literal in the test file itself                                |
| `toMatchFileSnapshot()`   | Plain file with any extension (`.html`, `.svg`) — syntax highlighting           |

### Updating

- Watch mode: press `u`
- CLI: `vitest -u` / `vitest --update`
- Always review diffs before accepting.

### Handling Dynamic Values

```ts
expect(user).toMatchSnapshot({
  id: expect.any(Number),
  createdAt: expect.any(Date),
});
```

### Error Snapshots

```ts
expect(() => parse('')).toThrowErrorMatchingInlineSnapshot(`[Error: Unexpected end of input]`);
```

### Custom Serializers

```ts
expect.addSnapshotSerializer({
  serialize(val, config, indentation, depth, refs, printer) {
    /* ... */
  },
  test(val) {
    return val && val.foo != null;
  },
});
```

---

## 10. Browser Mode

Simulated DOMs (jsdom/happy-dom) can produce false positives. Browser Mode runs tests in a real browser via Playwright (recommended) or WebdriverIO.

```bash
npx vitest init browser
# Or manual config with Playwright:
```

```ts
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    browser: {
      provider: playwright(),
      enabled: true,
      instances: [{ browser: 'chromium' }],
    },
  },
});
```

### Core API

```ts
import { page } from 'vitest/browser'

test('handles form', async () => {
  render(<MyComponent />)
  await expect.element(page.getByText('Hi, Alice')).toBeInTheDocument()
  const input = page.getByLabelText(/username/i)
  await input.fill('Bob')
  await expect.element(page.getByText('Hi, Bob')).toBeInTheDocument()
})
```

`expect.element()` has built-in DOM polling and retry for async stability.

### Framework Packages

| Framework               | Package                 |
| ----------------------- | ----------------------- |
| Vue                     | `vitest-browser-vue`    |
| Svelte                  | `vitest-browser-svelte` |
| React                   | `vitest-browser-react`  |
| Angular/Lit/Preact/Qwik | Community packages      |

### Key Features

- **Visual regression:** `expect(page.getByTestId('hero')).toMatchScreenshot('hero-section')`
- **ARIA snapshots (experimental):** `expect.element(page.getByRole('navigation')).toMatchAriaInlineSnapshot(...)`
- **Trace view (Playwright):** `browser.trace: 'on'` — captures execution timeline, DOM snapshots, network requests. Preview with `npx playwright show-trace`.
- **Multiple browsers:** `instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }]`

**Limitations:** `vi.spyOn` on imported module objects does not work in Browser Mode (ESM namespace is sealed). Thread-blocking dialogs (`alert`, `confirm`) get default mocks.

---

## 11. Test Filtering

| Approach             | Command/Code                               |
| -------------------- | ------------------------------------------ |
| By filename          | `vitest basic/foo.test.ts`                 |
| By test name (regex) | `vitest -t "handles empty input"`          |
| By line number       | `vitest basic/foo.test.ts:10`              |
| By tags              | `vitest --tags-filter="frontend and fast"` |
| In-code              | `.only`, `.skip`, `.todo`                  |

For performance, always pass a file path alongside `-t` filters — Vitest still loads each file to check test names. `.only` fails in CI by default (controlled by `allowOnly` config). Use `no-focused-tests` ESLint rule.

---

## 12. Test Tags (v4.1.0+)

```ts
// vitest.config.ts
test: {
  tags: [
    { name: 'frontend', description: 'Frontend tests' },
    { name: 'db', timeout: 60_000 },
    { name: 'flaky', retry: 3, timeout: 30_000, priority: 1 },
  ],
}
```

```ts
// In test files:
test('renders', { tags: ['frontend'] }, () => {
  /* ... */
});
describe('API', { tags: ['backend'] }, () => {
  /* ... */
});
// File-level tag:
/** @module-tag frontend */
```

Filtering: `vitest --tags-filter="frontend"` / `--tags-filter="(unit || e2e) && !slow"` / `--tags-filter="api/*"` (wildcard). Tags inherit from parent `describe` blocks. Lower priority number = higher precedence.

---

## 13. Test Context & Fixtures

The builder pattern (v4.1.0+) auto-infers types:

```ts
import { test as baseTest } from 'vitest';

export const test = baseTest
  .extend('config', { port: 3000 })
  .extend('server', async ({ config }) => `http://localhost:${config.port}`);
// Types auto-inferred!

describe('production', () => {
  test.override('config', { port: 8080 });
  test('uses prod config', ({ server }) => {
    expect(server).toBe('http://localhost:8080');
  });
});
```

Every test receives `{ task, expect, skip }` — use `context.expect` for concurrent snapshot tests. Playwright-compatible `({}, use) => {}` object syntax also supported for familiarity.

---

## 14. Environment

| Environment    | Description                        |
| -------------- | ---------------------------------- |
| `node`         | Default — fastest, no browser APIs |
| `jsdom`        | Full DOM simulation                |
| `happy-dom`    | Faster than jsdom, fewer APIs      |
| `edge-runtime` | Edge compute environment           |

```ts
test: {
  environment: 'jsdom';
}
// Per-file override: // @vitest-environment jsdom
```

Custom environments: export `{ name, viteEnvironment, setup() }`. Package naming: `vitest-environment-${name}`.

---

## 15. Parallelism

Two levels of parallelism:

| Level          | Default                              | Control                             |
| -------------- | ------------------------------------ | ----------------------------------- |
| **File-level** | Files run in parallel across workers | `maxWorkers`, `fileParallelism`     |
| **Test-level** | Tests within a file run sequentially | `test.concurrent`, `maxConcurrency` |

```ts
test: {
  fileParallelism: false,  // run files one at a time (e.g., shared DB)
  maxWorkers: 4,
  pool: 'threads',         // 'forks' (default), 'threads', 'vmForks', 'vmThreads'
  maxConcurrency: 5,       // max concurrent tests per file
}
```

Pool comparison: `forks` = best isolation (child processes). `threads` = lighter, faster for larger projects. `vmForks`/`vmThreads` = fastest but least isolation.

---

## 16. Projects / Workspaces

```ts
// Glob-based:
test: {
  projects: ['packages/*'];
}

// Inline:
projects: [
  { extends: true, test: { name: 'jsdom', environment: 'jsdom' } },
  { test: { name: 'node', environment: 'node' } },
];
```

Rules: `workspace` is deprecated since v3.2 — use `projects`. Root config is NOT a project unless explicitly included. Use `extends: true` for inheriting root config. `defineProject` provides type safety. Filter: `vitest --project e2e`. Unsupported in project configs: `coverage`, `reporters`, `resolveSnapshotPath`.

---

## 17. Reporters

| Reporter                   | Purpose                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `default`                  | Summary at bottom; full tree for single files                                      |
| `verbose`                  | Every individual test; only terminal reporter showing annotations on passing tests |
| `tree`                     | Always shows full test tree                                                        |
| `dot`                      | Single `.` per passing test                                                        |
| `json`                     | Jest-compatible JSON                                                               |
| `junit`                    | JUnit XML (CI integration)                                                         |
| `html`                     | Interactive HTML (requires `@vitest/ui`)                                           |
| `tap` / `tap-flat`         | Test Anything Protocol                                                             |
| `hanging-process`          | Debugging aid for stuck processes                                                  |
| `github-actions`           | Workflow annotations; auto-enabled in CI                                           |
| `minimal` (alias: `agent`) | Only failures — optimized for AI/LLM token usage                                   |
| `blob`                     | Stores results for later merging (CI sharding)                                     |

```ts
test: {
  reporters: ['junit', 'json', 'verbose'],
  outputFile: {
    junit: './junit-report.xml',
    json: './json-report.json',
  },
}
```

Test annotations: `test('hello', async ({ annotate }) => { await annotate('message', 'warning') })`. Display depends on reporter.

---

## 18. Code Coverage

| Feature      | V8 (default)           | Istanbul            |
| ------------ | ---------------------- | ------------------- |
| Method       | Native runtime via CDP | Pre-instrumentation |
| Speed        | Faster                 | Slower              |
| Accuracy     | AST-based since v3.2   | Battle-tested       |
| Requirements | V8 engine only         | Any JS runtime      |

```ts
test: {
  coverage: {
    provider: 'v8',
    enabled: true,
    include: ['src/**/*.{ts,tsx}'],
    exclude: ['**/utils/users.ts'],
  },
}
```

Run: `vitest run --coverage`. Ignore specific lines with `/* v8 ignore next -- @preserve */`. Use `-- @preserve` suffix for TypeScript (esbuild strips comments).

---

## 19. Type Testing

Catch type regressions without runtime execution:

```ts
import { expectTypeOf, assertType } from 'vitest';

expectTypeOf(mount).toBeFunction();
expectTypeOf(mount).parameter(0).toExtend<{ name: string }>();
expectTypeOf({ a: 1 }).toEqualTypeOf<{ a: number }>();

assertType<number>(42);
// @ts-expect-error answer is not a string
assertType<string>(42);
```

Run: `vitest --typecheck` (uses `tsc --noEmit`). Type test files (`*.test-d.ts`) are not executed — only analyzed. Prefer typeargs over concrete objects for better error messages.

---

## 20. Vitest UI

```bash
pnpm add -D @vitest/ui
vitest --ui
```

Served at `http://localhost:51204/__vitest__/`. Module graph shows dependency visualization with timing diagnostics — identifies barrel file bottlenecks. HTML reporter also available for CI artifact browsing.

---

## 21. Debugging

```bash
# Node debugging:
vitest --inspect-brk --no-file-parallelism --test-timeout=0

# Browser mode debugging:
vitest --inspect-brk --browser --no-file-parallelism
```

**VS Code:** JavaScript Debug Terminal + run `vitest` (quickest), or create a launch config pointing to `node_modules/vitest/vitest.mjs` with `args: ["run", "${relativeFile}"]`. **IntelliJ:** Create a Vitest run configuration, run in debug mode. **Node Inspector:** open `chrome://inspect` in Chrome after starting with `--inspect-brk`.

### Common Causes of Failures

| Symptom              | Likely Cause                                | Fix                                            |
| -------------------- | ------------------------------------------- | ---------------------------------------------- |
| Silent passing tests | Forgotten `await` on `.resolves`/`.rejects` | Add `await`; enable `expect.requireAssertions` |
| Flaky tests          | Shared state leaks between tests            | Use `test.extend` or `beforeEach` to reset     |
| Stale snapshots      | Code changed, snapshots not updated         | Review and update with `vitest -u`             |
| Browser API errors   | Wrong environment (node)                    | Set `environment: 'jsdom'`                     |
| Mock contamination   | Mocks not cleaned up                        | Enable `restoreMocks: true` globally           |

---

## 22. Common Errors

| Error                                  | Fix                                                             |
| -------------------------------------- | --------------------------------------------------------------- |
| Cannot find module './relative-path'   | Install `vite-tsconfig-paths` or use absolute aliases           |
| Failed to Terminate Worker             | Switch to `pool: 'forks'`                                       |
| Custom package conditions not resolved | Add to `ssr.resolve.conditions`                                 |
| Segfaults with native Node modules     | Use `pool: 'forks'` not `'threads'`                             |
| Unhandled Promise Rejection            | `await` all async calls; use `.rejects` for expected rejections |
| Path alias not resolving               | Use `new URL('./src/', import.meta.url).pathname` for aliases   |

---

## 23. Performance

### Quick Wins

| Strategy                                            | Command/Config                                                                                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Disable isolation (if tests clean up properly)      | `--no-isolate` / `isolate: false`                                                                                |
| Disable file parallelism (faster startup)           | `--no-file-parallelism` / `fileParallelism: false`                                                               |
| Switch to threads pool (faster for larger projects) | `--pool=threads`                                                                                                 |
| Shard tests in CI                                   | `--shard=1/4 --reporter=blob` then `--merge-reports`                                                             |
| Cache filesystem modules                            | `experimental.fsModuleCache: true`                                                                               |
| Limit directory search scope                        | `test.dir`                                                                                                       |
| Tighten include patterns                            | Narrow `include` globs                                                                                           |
| Avoid barrel files                                  | Replace `import { ... } from '../utils'` with direct imports like `import { format } from '../utils/formatters'` |

### Profiling

- **Import durations:** `experimental.importDurations: { print: true }`
- **Transform profiling:** Check Vitest UI "Module Info" for barrel file hotspots.
- **CPU profiling:** `execArgv: ['--cpu-prof', '--cpu-prof-dir=./profile']`

---

## 24. Advanced APIs

### Programmatic Usage (`vitest/node`)

```ts
import { startVitest, createVitest } from 'vitest/node';

// Full lifecycle (recommended):
const vitest = await startVitest('test');
const modules = vitest.state.getTestModules();
await vitest.close();

// Manual control:
const vitest = await createVitest('test', { watch: false });
await vitest.start(['my-filter']);
await vitest.close();
```

### Extending Matchers

```ts
expect.extend({
  toBeFoo(received, expected) {
    return {
      pass: received === 'foo',
      message: () => `${received} is${this.isNot ? ' not' : ''} foo`,
      actual: received, // auto-shown in diff
      expected: 'foo', // auto-shown in diff
    };
  },
});
```

- **Never** alter `pass` based on `this.isNot` — Vitest handles `.not` reversal automatically.
- Provide `actual` and `expected` for automatic diff output.
- TypeScript: augment `Matchers` interface via ambient declaration file (`vitest.d.ts`).

### Custom Pools and Custom Reporters

Custom pools: implement `PoolRunnerInitializer` and `PoolWorker` interfaces (experimental, low-level). Custom reporters: extend `DefaultReporter` or implement `Reporter` interface from `vitest/node`. Events operate on `TestModule` → `TestSuite` → `TestCase` hierarchy.

### In-Source Testing

```ts
// src/index.ts
export function add(...args: number[]): number {
  return args.reduce((a, b) => a + b, 0);
}

if (import.meta.vitest) {
  const { it, expect } = import.meta.vitest;
  it('add', () => {
    expect(add(1, 2, 3)).toBe(6);
  });
}
```

Set `define: { 'import.meta.vitest': 'undefined' }` in production builds for dead-code elimination. Requires `includeSource: ['src/**/*.{js,ts}']` in config.

---

## 25. Writing Tests with AI

### Context to Provide the AI

- Full source file (not just a description).
- Existing test files (for naming/structural conventions).
- Vitest config (`globals`, `environment`, `setupFiles`).
- Dependency signatures that need mocking.
- Coding standards or `AGENTS.md`.

### Good Prompt Pattern

"Write tests for `createUser` in `userService.js`. Cover validation errors (missing name, invalid email, duplicate email), successful creation, and password hashing."

### 4-Point Review Checklist

1. **Do tests assert something meaningful?** Watch for `expect(result).toBeDefined()` — too weak.
2. **Testing behavior or implementation?** Avoid over-mocking internal details.
3. **Do tests actually run?** Execute `vitest run` immediately — AI tests often have import/API errors.
4. **Are there real edge cases?** Empty input, `null`, `undefined`, network failures, empty lists.

### Common AI Pitfalls

- Uses `jest.fn()` instead of `vi.fn()`.
- Sets up mocks but never restores them.
- Uses string paths instead of `vi.mock(import('./module.js'))`.
- Verbose test names — prefer short, descriptive names.
- Always use `vitest run` (not just `vitest`) when an AI agent runs tests.

---

## 26. Lifecycle (Full Run)

1. **Initialization** — Config loading, CLI parsing.
2. **Global Setup** — `globalSetup` files' `setup()` runs in main process.
3. **Worker Creation** — Based on `pool` config.
4. **Test File Setup** — `setupFiles` run before each file.
5. **Test Execution** — Hooks and tests per file: `aroundAll` → `beforeAll` → (per-test: `aroundEach` → `beforeEach` → test → `afterEach` → `onTestFinished`) → `afterAll`.
6. **Reporting** — Results collected, reporters fire.
7. **Global Teardown** — `globalSetup` `teardown()` in reverse order.

---

## 27. Quick Reference: Common Patterns

```ts
// vi.mock with import() for type safety
vi.mock(import('./api.js'), () => ({
  fetchUser: vi.fn().mockResolvedValue({ name: 'Alice' }),
}));

// Async test with timeout
test('slow operation', async () => {
  const result = await heavyComputation();
  expect(result).toBe('done');
}, 10_000);

// Snapshot with dynamic fields
expect(data).toMatchSnapshot({ id: expect.any(String), timestamp: expect.any(Date) });

// test.extend fixture pattern
const test = baseTest.extend('api', async ({}, { onCleanup }) => {
  const api = new MockApi();
  onCleanup(() => api.dispose());
  return api;
});

// Type testing
expectTypeOf(mount).returns.toEqualTypeOf<JSX.Element>();
```
