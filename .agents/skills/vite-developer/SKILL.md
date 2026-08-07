---
name: vite-developer
description: >-
  Expert guidance on Vite (v8.1.5) — the modern build tool. Triggers whenever a user mentions Vite, Rolldown, build configuration, dev server setup, HMR, dependency pre-bundling, environment variables, SSR, plugin development, multi-page apps, library mode, or deploying a Vite project. Also triggers when user encounters Vite-specific errors, needs to configure vite.config.js/ts, optimize build performance, set up proxies, integrate with backend frameworks, or work with the Vite JavaScript API. Use this skill INSTEAD of general bundler/build advice when Vite is involved. Do NOT use for Webpack, esbuild-only, or other non-Vite tooling discussions.
compatibility:
  - requires: Node.js 20.19+ or 22.12+
---

# Vite Developer Skill (v8.1.5)

## 1. Core Philosophy

Vite has a deliberate **dual personality**:

| Context              | Behavior                                                                         | Why                                                                        |
| -------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Dev server**       | Serves source files as native ESM on demand, transforming only requested modules | Fastest possible startup (no bundling), instant HMR via native ESM         |
| **Production build** | Bundles everything with **Rolldown** (Rust-based bundler)                        | Optimal output — code splitting, minification, tree-shaking, asset hashing |

**Key insight:** In dev, the browser imports modules directly. Vite just transforms and serves. This is why startup is instant even for large projects — only the entry point is loaded initially; the rest loads on demand.

> **⚠️ For this project (LeafOakRecipe):** Uses Angular 22 standalone with `@angular/build:unit-test` (Vitest), Tailwind CSS v4 (no tailwind.config — config is CSS-first via `@import 'tailwindcss'`), and pnpm as package manager.

---

## 2. Getting Started

```bash
# Scaffold a new project
pnpm create vite@latest

# With template
pnpm create vite my-app --template vue-ts

# Add to existing project
pnpm add -D vite
# Create index.html with <script type="module" src="/src/main.js">
# Then:
pnpm vite
```

**Templates available:** `vanilla`, `vanilla-ts`, `vue`, `vue-ts`, `react`, `react-ts`, `react-swc-ts`, `preact`, `preact-ts`, `lit`, `lit-ts`, `svelte`, `svelte-ts`, `solid`, `solid-ts`, `qwik`, `qwik-ts`

---

## 3. CLI Commands

### `vite` / `vite dev` / `vite serve`

Start dev server (default port **5173**).

| Flag                 | Purpose                                          |
| -------------------- | ------------------------------------------------ |
| `--host [host]`      | Expose on network (`0.0.0.0` for all interfaces) |
| `--port <port>`      | Specific port                                    |
| `--open [path]`      | Auto-open browser                                |
| `--cors`             | Enable CORS                                      |
| `--strictPort`       | Exit if port in use (don't auto-increment)       |
| `--force`            | Force re-pre-bundle dependencies                 |
| `--config <file>`    | Use config file                                  |
| `--base <path>`      | Public base path                                 |
| `--mode <mode>`      | Override mode                                    |
| `--logLevel <level>` | `info` / `warn` / `error` / `silent`             |
| `--debug [filter]`   | Debug logging                                    |

### `vite build`

Production build (output: `dist/`).

| Flag                           | Purpose                                    |
| ------------------------------ | ------------------------------------------ |
| `--target <target>`            | Browser target                             |
| `--outDir <dir>`               | Output directory                           |
| `--assetsDir <dir>`            | Assets subdirectory                        |
| `--assetsInlineLimit <number>` | Base64 inline threshold (bytes)            |
| `--ssr [entry]`                | SSR build                                  |
| `--sourcemap [type]`           | Source maps (`true` / `inline` / `hidden`) |
| `--minify [minifier]`          | `oxc` / `esbuild` / `false`                |
| `--manifest [name]`            | Generate `.vite/manifest.json`             |
| `--ssrManifest`                | Generate SSR manifest                      |
| `--watch`                      | Watch mode (rebuild on changes)            |
| `--emptyOutDir`                | Force empty output directory               |

### `vite preview`

Preview production build (default port **4173**).

| Flag                                                     | Purpose       |
| -------------------------------------------------------- | ------------- |
| `--host`, `--port`, `--strictPort`, `--open`, `--outDir` | Same as above |

### `vite optimize`

**Deprecated** — pre-bundling is automatic.

---

## 4. Config File (`vite.config.js` / `vite.config.ts`)

Auto-resolved from project root. Use `defineConfig` for TypeScript intellisense:

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  // shared options
  root: process.cwd(),
  base: '/',
  plugins: [],
  resolve: {
    alias: { '@': '/src' },
    extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
  },

  // server
  server: {
    port: 5173,
    host: 'localhost',
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },

  // build
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'baseline-widely-available',
    minify: 'oxc',
  },
});
```

**Conditional config** — export a function:

```ts
export default defineConfig(({ command, mode, isSsrBuild, isPreview }) => {
  if (command === 'serve') {
    return {/* dev overrides */};
  }
  return {/* build overrides */};
});
```

**Async config** supported — export an async function or promise.

> **Env vars are NOT available during config evaluation.** Use `loadEnv()` helper:
>
> ```ts
> import { defineConfig, loadEnv } from 'vite';
>
> export default defineConfig(({ mode }) => {
>   const env = loadEnv(mode, process.cwd(), '');
>   return { define: { __API_URL__: JSON.stringify(env.API_URL) } };
> });
> ```

---

## 5. Shared Options Reference

| Option                    | Type                   | Default                                             | Description                                                           |
| ------------------------- | ---------------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| `root`                    | string                 | `process.cwd()`                                     | Project root                                                          |
| `base`                    | string                 | `/`                                                 | Public base path (e.g., `/my-app/` for sub-path)                      |
| `mode`                    | string                 | `'development'` / `'production'`                    | Override mode                                                         |
| `define`                  | Record<string, string> | —                                                   | Global constant replacements (e.g., `{ __APP_VERSION__: '"1.0.0"' }`) |
| `plugins`                 | (Plugin                | Plugin[])[]                                         | —                                                                     | Plugin array |
| `resolve.alias`           | object / array         | —                                                   | Import aliases (`{ '@': '/src' }` or `[{ find, replacement }]`)       |
| `resolve.extensions`      | string[]               | `['.mjs','.js','.mts','.ts','.jsx','.tsx','.json']` | Import resolution order                                               |
| `resolve.dedupe`          | string[]               | —                                                   | Deduplicate package versions (monorepo)                               |
| `resolve.conditions`      | string[]               | `['module','browser','dev\|production']`            | `exports` field conditions                                            |
| `resolve.mainFields`      | string[]               | `['browser','module','jsnext:main','jsnext']`       | Package entry fields                                                  |
| `css.modules`             | object                 | —                                                   | CSS Modules config (`localsConvention`, `scopeBehaviour`, etc.)       |
| `css.postcss`             | string / object        | —                                                   | PostCSS config path or inline object                                  |
| `css.preprocessorOptions` | object                 | —                                                   | Preprocessor options (`scss: { additionalData: '$color: red;' }`)     |
| `css.transformer`         | string                 | `'postcss'`                                         | CSS engine — `'lightningcss'` for faster processing                   |
| `json.namedExports`       | boolean                | `true`                                              | Enable named JSON imports (tree-shakable)                             |
| `json.stringify`          | boolean / 'auto'       | `'auto'`                                            | Stringify JSON (avoids named exports overhead)                        |
| `assetsInclude`           | string / RegExp        | —                                                   | Extra file types treated as assets                                    |
| `logLevel`                | string                 | `'info'`                                            | `'info'` / `'warn'` / `'error'` / `'silent'`                          |
| `envDir`                  | string                 | `root`                                              | Directory for `.env` files                                            |
| `envPrefix`               | string / string[]      | `'VITE_'`                                           | Env var prefix for client exposure                                    |
| `appType`                 | string                 | `'spa'`                                             | `'spa'` / `'mpa'` / `'custom'`                                        |
| `publicDir`               | string / false         | `'public'`                                          | Static assets directory (set `false` to disable)                      |
| `cacheDir`                | string                 | `'node_modules/.vite'`                              | Cache directory                                                       |

---

## 6. Server Options

| Option                  | Type                        | Default                 | Description                                            |
| ----------------------- | --------------------------- | ----------------------- | ------------------------------------------------------ |
| `server.host`           | string / boolean            | `'localhost'`           | Hostname (`'0.0.0.0'`, `true` same)                    |
| `server.port`           | number                      | `5173`                  | Port (auto-increments if busy)                         |
| `server.strictPort`     | boolean                     | `false`                 | Exit if port taken                                     |
| `server.https`          | object                      | —                       | TLS options: `{ key, cert }` or `{ pfx }`              |
| `server.proxy`          | object                      | —                       | Proxy rules (uses http-proxy-3)                        |
| `server.cors`           | boolean / object            | localhost only          | CORS config                                            |
| `server.headers`        | object                      | —                       | Custom response headers                                |
| `server.open`           | boolean / string            | —                       | Open browser on start                                  |
| `server.watch`          | object / null               | chokidar                | File watcher (`{ ignored: ['**/node_modules/**'] }`)   |
| `server.middlewareMode` | boolean                     | `false`                 | Embed Vite in your server                              |
| `server.origin`         | string                      | —                       | Force asset URL origin                                 |
| `server.fs.strict`      | boolean                     | `true`                  | Restrict file serving outside root                     |
| `server.fs.allow`       | string[]                    | auto                    | Paths allowed for `/@fs/`                              |
| `server.fs.deny`        | string[]                    | `['.env', '.git', ...]` | Blocked sensitive files                                |
| `server.warmup`         | `{ clientFiles: string[] }` | —                       | Pre-transform files for faster loads                   |
| `server.allowedHosts`   | string[]                    | `[]`                    | Allowed Host header values                             |
| `server.hmr`            | boolean / object            | `true`                  | HMR config (`{ protocol, host, port, path, timeout }`) |
| `server.ws`             | false / object              | auto                    | WebSocket config                                       |

**Proxy example:**

```ts
server: {
  proxy: {
    '/api': {
      target: 'http://jsonplaceholder.typicode.com',
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ''),
    },
    '/ws': {
      target: 'ws://localhost:3000',
      ws: true,
    },
  },
}
```

---

## 7. Build Options

| Option                        | Type              | Default                         | Description                                     |
| ----------------------------- | ----------------- | ------------------------------- | ----------------------------------------------- |
| `build.outDir`                | string            | `'dist'`                        | Output directory                                |
| `build.assetsDir`             | string            | `'assets'`                      | Assets subdirectory under outDir                |
| `build.assetsInlineLimit`     | number            | `4096`                          | Bytes; smaller assets inlined as base64         |
| `build.sourcemap`             | bool / string     | `false`                         | `true`, `'inline'`, `'hidden'`                  |
| `build.target`                | string / string[] | `'baseline-widely-available'`   | Browserslist target                             |
| `build.minify`                | bool / string     | `'oxc'` (client), `false` (SSR) | Minifier                                        |
| `build.cssCodeSplit`          | boolean           | `true`                          | Split CSS per async chunk                       |
| `build.cssTarget`             | string / string[] | same as target                  | CSS-specific target for minification            |
| `build.manifest`              | bool / string     | `false`                         | Generate `dist/.vite/manifest.json`             |
| `build.ssrManifest`           | bool / string     | `false`                         | SSR preload manifest                            |
| `build.ssr`                   | bool / string     | `false`                         | SSR build                                       |
| `build.lib`                   | object            | —                               | Library mode (see §17)                          |
| `build.watch`                 | object / null     | `null`                          | Watch options (`{ include, exclude }`)          |
| `build.rolldownOptions`       | object            | —                               | Raw Rolldown options                            |
| `build.emptyOutDir`           | boolean           | auto                            | Empty outDir on build (auto for default outDir) |
| `build.chunkImportMap`        | boolean           | `false`                         | Use import maps for chunk optimization          |
| `build.license`               | bool / object     | `false`                         | License file generation                         |
| `build.copyPublicDir`         | boolean           | `true`                          | Copy `public/` to outDir                        |
| `build.chunkSizeWarningLimit` | number            | `500`                           | kB warning threshold                            |

---

## 8. Dev Server Features

### HMR (Hot Module Replacement)

- Instant updates via native ESM — only changed modules re-evaluate
- Framework HMR (Vue, React, etc.) handled by respective plugins
- Falls back to full page reload when HMR can't handle the change
- **Deep coupling:** React plugin uses `@vitejs/plugin-react`, Vue uses `@vitejs/plugin-vue`

### Dependency Pre-Bundling

- **Dev only** — converts CJS/UMD deps to ESM, merges multi-file ESM packages
- Uses Rolldown/Oxc (native Rust tooling)
- Cached in `node_modules/.vite` — invalidated by lockfile changes
- Force re-bundle: delete `node_modules/.vite` or use `--force` flag
- Monorepo: linked deps auto-detected and treated as source code

```ts
// vite.config.ts
export default defineConfig({
  optimizeDeps: {
    include: ['lodash-es', 'dayjs'], // force pre-bundle
    exclude: ['large-dep'], // skip pre-bundling
    force: false, // ignore cache
    noDiscovery: false, // disable auto-discovery
    needsInterop: ['some-cjs-dep'], // force CJS→ESM interop
  },
});
```

### TypeScript

- **Transpile only** — no type checking (use `vue-tsc`, `tsc --noEmit`, or IDE)
- Requires `isolatedModules: true` in tsconfig
- Uses Oxc Transformer (Rust) for fast transforms
- Add `vite/client` to tsconfig `types` for type augmentation:

```json
{
  "compilerOptions": {
    "types": ["vite/client"]
  }
}
```

---

## 9. Asset Handling

### Import Conventions

```ts
// Returns resolved public URL (string)
import imgUrl from './img.png';

// Import as string (raw content)
import source from './file.js?raw';

// Force/no inline
import inline from './image.svg?inline';
import url from './image.svg?no-inline';

// Worker
import MyWorker from './worker?worker';
const worker = new MyWorker();

// Web Worker (alternative — no import)
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

// Glob imports (dynamic)
const modules = import.meta.glob('./dir/*.js');
// { './dir/a.js': () => import('./dir/a.js'), './dir/b.js': () => import('./dir/b.js') }

// Eager glob
const modules = import.meta.glob('./dir/*.js', { eager: true });

// JSON (named imports tree-shakable)
import { version } from './package.json';

// WebAssembly
import wasm from './example.wasm';
// or: const instance = await import('./example.wasm?init')
```

### The `public/` Directory

- Files in `public/` served at root `/` path
- Copied as-is to `dist/` during build
- Reference by root-relative path: `src="/favicon.ico"`
- Use for: robots.txt, favicon, large static files, files that don't need hashing

### Inlining

- Small assets (< 4KiB default) inlined as base64 data URL
- Configure: `build.assetsInlineLimit: 4096`
- Override: `?inline` / `?no-inline` suffixes

### `new URL` Pattern

```ts
const imgUrl = new URL('./img.png', import.meta.url).href;
document.getElementById('hero').src = imgUrl;
```

Works natively in both dev and build.

---

## 10. Environment Variables & Modes

### Built-in Constants (available in source code)

```ts
import.meta.env.MODE; // 'development' | 'production' | custom
import.meta.env.BASE_URL; // base path (default '/')
import.meta.env.PROD; // boolean — production mode
import.meta.env.DEV; // boolean — development mode
import.meta.env.SSR; // boolean — SSR context
```

### .env Files (loaded by Vite)

```
.env                     # loaded in all modes
.env.local               # loaded in all modes (git-ignored)
.env.[mode]              # loaded in specific mode (e.g., .env.staging)
.env.[mode].local        # specific mode, git-ignored
```

**Priority:** Specific > general (mode-specific `.env.[mode]` > `.env`)

### Security

Only `VITE_*` variables are exposed to client code:

```env
VITE_API_URL=https://api.example.com
VITE_APP_TITLE=My App
SECRET_KEY=not-exposed-to-client
```

Access in code: `import.meta.env.VITE_API_URL`

### Custom Modes

```bash
vite build --mode staging
# Loads .env.staging + .env
# import.meta.env.MODE === 'staging'
```

### HTML Replacement

```html
<title>%VITE_APP_TITLE%</title>
```

### TypeScript Augmentation

```ts
// src/vite-env.d.ts
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string;
  readonly VITE_API_URL: string;
  // more env variables...
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

---

## 11. CSS

### Standard CSS

- `.css` imports injected via `<style>` tag with HMR
- PostCSS auto-applied if `postcss.config.js` present

### CSS Modules

```ts
import styles from './styles.module.css';
// styles.className → 'styles_className_1a2b3c'
```

### Pre-Processors (SCSS / Less / Stylus)

Just install the compiler package — no config needed:

```bash
pnpm add -D sass        # .scss / .sass
pnpm add -D less        # .less
pnpm add -D stylus      # .styl
```

Pass options via `css.preprocessorOptions`:

```ts
css: {
  preprocessorOptions: {
    scss: {
      additionalData: `$injectedColor: orange;`,
    },
  },
}
```

### LightningCSS

Faster alternative to PostCSS:

```ts
css: {
  transformer: 'lightningcss',
  lightningcss: {
    // LightningCSS options
  },
}
```

> **For this project (LeafOakRecipe):** With Tailwind CSS v4, config is done in CSS via `@import 'tailwindcss'` in `styles.css`. No `tailwind.config` file, no `@tailwind` directives, no `darkMode` string config. This is the new CSS-first configuration approach in Tailwind v4.

---

## 12. Plugins

### Official Plugins

- `@vitejs/plugin-vue` — Vue 3 SFC support
- `@vitejs/plugin-react` — React Fast Refresh / JSX
- `@vitejs/plugin-legacy` — Legacy browser support

### Plugin Configuration

```ts
import vue from '@vitejs/plugin-vue';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [vue(), react()],
});
```

### Plugin Ordering

```ts
plugins: [
  { ...plugin, enforce: 'pre' }, // runs first (e.g., code transform)
  plugin, // normal
  { ...plugin, enforce: 'post' }, // runs last (e.g., bundle transform)
];
```

### Conditional Application

```ts
plugins: [
  {
    ...plugin,
    apply: 'build', // only during build
    // or apply: 'serve'
  },
];
```

### Naming Convention

- `vite-plugin-*` — Vite-specific plugins (use Vite hooks)
- `rolldown-plugin-*` — Rollup/Rolldown-compatible plugins (use Rollup hooks)

---

## 13. SSR (Server-Side Rendering)

Low-level API for framework authors. Not typically used directly in apps.

### Typical Structure

```
src/
  entry-client.js    # Browser entry
  entry-server.js    # Server entry (renders app to string)
server.js            # Node.js production server
```

### Dev Middleware Mode

```ts
const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
});
// Use server.middlewares in your Node.js server
// For SSR: server.ssrLoadModule('/src/entry-server.js')
```

### Production Build

```bash
vite build                    # Client build → dist/client/
vite build --ssr entry-server.js  # Server build → dist/server/
```

### SSR Conditional Code

```ts
if (import.meta.env.SSR) {
  // server-only code (tree-shaken from client build)
}
```

### SSR Manifest

```ts
build: {
  ssrManifest: true,  // generates .vite/ssr-manifest.json
}
```

---

## 14. Library Mode

For publishing packages (not apps):

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'MyLib',
      formats: ['es', 'umd'], // or ['es', 'cjs']
      fileName: (format) => `my-lib.${format}.js`,
    },
    rollupOptions: {
      // Note: for Rolldown, use 'rolldownOptions'
      external: ['vue', 'react'],
      output: {
        globals: { vue: 'Vue', react: 'React' },
      },
    },
  },
});
```

**Important:** Library mode requires explicit CSS imports — external CSS is not bundled.

---

## 15. Multi-Page App (MPA)

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        about: resolve(__dirname, 'about/index.html'),
      },
    },
  },
});
```

With `appType: 'mpa'`, Vite doesn't rewrite paths to `/index.html` for SPA fallback.

---

## 16. Backend Integration

### Dev Mode

Inject `<script type="module" src="http://localhost:5173/@vite/client">` and `<script type="module" src="http://localhost:5173/src/main.js">` into your backend templates.

### Production Mode

Set `build.manifest: true`, then parse `dist/.vite/manifest.json` to generate tags:

```ts
// Example: read manifest.json, generate HTML tags
const manifest = JSON.parse(fs.readFileSync('dist/.vite/manifest.json', 'utf-8'));
const entry = manifest['src/main.js'];
// entry.css → <link rel="stylesheet">
// entry.file → <script type="module">
// entry.imports → modulepreload links
```

**Tag order:** CSS links → entry script → modulepreload links.

---

## 17. Static Deployment

### Steps

1. `vite build` → outputs to `dist/`
2. Deploy `dist/` contents to any static host

### Base Path for Sub-path Deployments

```ts
// GitHub Pages: https://user.github.io/repo/
base: '/repo/';
```

### SPA Routing

When deploying SPAs, configure your server to rewrite all routes to `/index.html`:

**nginx:**

```nginx
location / {
  try_files $uri $uri/ /index.html;
}
```

**Apache (`.htaccess`):**

```
FallbackResource /index.html
```

**Netlify (`_redirects`):**

```
/*    /index.html   200
```

### Load Error Handling

```ts
window.addEventListener('vite:preloadError', (event) => {
  // Reload on chunk load failure (e.g., after redeploy)
  window.location.reload();
});
```

---

## 18. JavaScript API

```ts
import {
  createServer,
  build,
  preview,
  resolveConfig,
  mergeConfig,
  loadEnv,
  normalizePath,
} from 'vite';
```

| Function                                     | Returns          | Use                      |
| -------------------------------------------- | ---------------- | ------------------------ |
| `createServer(inlineConfig)`                 | `ViteDevServer`  | Programmatic dev server  |
| `build(inlineConfig)`                        | `RolldownOutput` | Programmatic build       |
| `preview(inlineConfig)`                      | `PreviewServer`  | Programmatic preview     |
| `resolveConfig(inlineConfig, command, mode)` | `ResolvedConfig` | Resolve full config      |
| `mergeConfig(defaults, overrides)`           | merged object    | Deep merge Vite configs  |
| `loadEnv(mode, envDir, prefixes)`            | parsed env       | Load .env files          |
| `normalizePath(id)`                          | string           | Normalize to POSIX paths |
| `transformWithOxc(code, filename)`           | transform result | JS/TS transform          |

**Programmatic dev server example:**

```ts
const server = await createServer({
  root: '.',
  server: { port: 3000 },
});
await server.listen();
server.printUrls();
// server.close() to shut down
```

---

## 19. Plugin API

### Universal Hooks (Rollup-compatible)

| Hook          | Purpose                  |
| ------------- | ------------------------ |
| `options`     | Modify input options     |
| `buildStart`  | Start of build           |
| `resolveId`   | Custom module resolution |
| `load`        | Custom module loading    |
| `transform`   | Transform module code    |
| `buildEnd`    | Build completion         |
| `closeBundle` | Bundle closure           |

### Vite-Specific Hooks

| Hook                     | Signature                     | Purpose                                                           |
| ------------------------ | ----------------------------- | ----------------------------------------------------------------- |
| `config`                 | `(config, { mode, command })` | Modify config before resolution                                   |
| `configResolved`         | `(config)`                    | Read resolved config                                              |
| `configureServer`        | `(server)`                    | Add middleware to dev server. Return function for post-middleware |
| `configurePreviewServer` | `(server)`                    | Add middleware to preview server                                  |
| `transformIndexHtml`     | `(html, ctx)`                 | Transform HTML entry files                                        |
| `handleHotUpdate`        | `(ctx)`                       | Custom HMR handling                                               |

### Virtual Modules

```ts
{
  name: 'my-plugin',
  resolveId(id) {
    if (id === 'virtual:my-module') return '\0virtual:my-module'
  },
  load(id) {
    if (id === '\0virtual:my-module') return 'export const msg = "hello"'
  },
}
```

### Plugin Context

```ts
{
  name: 'my-plugin',
  transform(code, id) {
    this.meta.viteVersion     // Vite version string
    this.meta.rolldownVersion  // Rolldown version string
    this.getModuleInfo(id)    // module info
    this.warn(msg)            // emit warning
    this.error(msg)           // emit error
  },
}
```

### Client-Server Communication

```ts
// Plugin: send to client
server.ws.send('custom:event', { data: 'hello' });

// Client: receive
import.meta.hot.on('custom:event', (payload) => {
  console.log(payload.data); // 'hello'
});
```

---

## 20. HMR API (import.meta.hot)

**Note:** `import.meta.hot` is tree-shaken in production builds.

| Method              | Description                              |
| ------------------- | ---------------------------------------- |
| `accept()`          | Self-accepting module                    |
| `accept(deps, cb)`  | Accept dependency updates                |
| `dispose(cb)`       | Cleanup before module is replaced        |
| `prune(cb)`         | Called when module is no longer imported |
| `invalidate()`      | Force invalidation                       |
| `on(event, cb)`     | Listen for custom events                 |
| `off(event, cb)`    | Remove event listener                    |
| `send(event, data)` | Send event to dev server                 |

### Self-Accepting

```ts
export const count = 1;
if (import.meta.hot) {
  import.meta.hot.accept((newModule) => {
    console.log('updated:', newModule.count);
  });
}
```

### Accepting Dependencies

```ts
import { foo } from './dep.js';
if (import.meta.hot) {
  import.meta.hot.accept('./dep.js', (newDep) => {
    console.log(newDep.foo);
  });
}
```

### Dispose / Prune

```ts
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    // Clean up side effects (timers, listeners, etc.)
    clearInterval(timer);
  });
  import.meta.hot.prune(() => {
    // Module no longer needed — final cleanup
  });
}
```

### Built-in Events

| Event                   | Description               |
| ----------------------- | ------------------------- |
| `vite:beforeUpdate`     | Before hot update applied |
| `vite:afterUpdate`      | After hot update applied  |
| `vite:beforeFullReload` | Before full page reload   |
| `vite:error`            | HMR error occurred        |

---

## 21. Environment API (Vite 6+, Release Candidate)

Formalizes multiple runtime environments. **Backward compatible** — Vite 5 configs work unchanged.

```ts
export default defineConfig({
  environments: {
    client: {
      resolve: { conditions: ['browser'] },
    },
    server: {
      resolve: { conditions: ['node'] },
      build: { ssr: true },
    },
  },
});
```

### Key Concepts

- Each environment has independent module graph, plugin pipeline, and config
- Plugin hooks receive `this.environment` instead of `ssr` boolean
- New hooks: `configEnvironment(name, options)`, `hotUpdate` (per-environment)
- `applyToEnvironment` for per-environment plugin filtering
- Module Runner: `vite/module-runner` for executing in target runtimes
- `RunnableDevEnvironment`: same-process (default Node.js SSR)
- `FetchableDevEnvironment`: remote runtimes via Fetch API
- Build: `createBuilder()` + `builder.buildApp()` for multi-environment builds

---

## 22. Performance Tips

| Technique                          | Details                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| **Use explicit import paths**      | `import './components/Button.js'` not `import ... from './components'` (reduces resolve operations) |
| **Avoid barrel files**             | No `index.js` re-exports — they invalidate more modules on change                                   |
| **Warm up files**                  | `server.warmup.clientFiles: ['/src/main.tsx', '/src/app.tsx']` — pre-transform on startup           |
| **Incognito browser**              | Avoid cache-disabling extensions in your primary profile                                            |
| **Prefer CSS over pre-processors** | Skip SCSS/Less compilation when plain CSS works                                                     |
| **LightningCSS**                   | Faster than PostCSS: `css.transformer: 'lightningcss'`                                              |
| **Profile**                        | `vite --profile` → open in speedscope.app, or use `vite-plugin-inspect`                             |
| **File watcher limits**            | Linux: `echo fs.inotify.max_user_watches=524288                                                     | sudo tee -a /etc/sysctl.conf && sudo sysctl -p` |

---

## 23. Vite + Vitest Integration

Vitest uses Vite's config and transform pipeline. The config can be shared:

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  // ... vite options
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
  },
});
```

Or use a separate `vitest.config.ts`:

```ts
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // vitest-specific options
    },
  }),
);
```

> **For this project (LeafOakRecipe):** Vitest is configured via `@angular/build:unit-test` in `angular.json`. The Angular CLI handles the Vite/Vitest integration. Vitest globals (`describe`, `it`, `expect`) are configured in `tsconfig.spec.json`.

---

## 24. Troubleshooting

| Problem                               | Solution                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Node.js modules in browser            | Externalize with `ssr.noExternal` or set `server.fs.allow`                    |
| Strict mode ESM errors                | Vite enforces ESM strict mode — fix implicit globals                          |
| CJS default imports                   | CJS `module.exports` → ESM `export default` — may need interop                |
| Linux file descriptor limits          | Increase `fs.inotify.max_user_watches`                                        |
| Dev Containers port issues            | Set `server.host` to `127.0.0.1` in devcontainer                              |
| Deployment base path mismatch         | Check `base` config matches deployment path                                   |
| SPA page refresh 404                  | Configure server to rewrite all routes to `/index.html`                       |
| Stale deployment / chunk load errors  | Add `vite:preloadError` handler to reload page                                |
| Slow dependency pre-bundling          | Check for large deps in `optimizeDeps.include`                                |
| HMR full reloads (not hot updates)    | Check plugin compatibility, avoid circular deps                               |
| `import.meta.env` undefined in config | Use `loadEnv()` helper — config runs before env is loaded                     |
| `packageManager` warning              | Use `--packageManager` flag or set `VITE_IGNORE_PACKAGE_MANAGER_WARNING=true` |

---

## 25. Quick Reference

### Common Config Patterns

```ts
// React SPA
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
});

// Vue SPA
import vue from '@vitejs/plugin-vue';
export default defineConfig({
  plugins: [vue()],
});

// Alias + proxy + SCSS
export default defineConfig({
  resolve: { alias: { '@': '/src' } },
  server: { proxy: { '/api': 'http://localhost:3000' } },
  css: { preprocessorOptions: { scss: { additionalData: `@import "@/styles/variables";` } } },
});

// Library mode
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'MyLib', fileName: 'my-lib' },
  },
});
```

### File Structure

```
project/
├── index.html            # Entry HTML (must be at root or in root)
├── vite.config.ts        # Vite config
├── tsconfig.json         # TypeScript config
├── public/               # Static assets (no transform)
│   └── favicon.ico
├── src/
│   ├── main.ts           # Entry point
│   ├── App.vue / App.tsx
│   └── style.css
└── dist/                 # Build output
    ├── index.html
    ├── assets/
    │   ├── index-B0s3G0vz.js
    │   └── style-Doc4Uvsp.css
    └── .vite/
        └── manifest.json (if enabled)
```

### Dependency Pre-Bundling Cache

- Location: `node_modules/.vite/`
- Invalidation: lockfile changes, `--force` flag, deleting the directory
- Monorepo: linked deps auto-detected and treated as source
