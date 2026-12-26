<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/advanced-sitemap/next-advanced-sitemap/main/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/advanced-sitemap/next-advanced-sitemap/main/assets/logo-light.svg" alt="next-advanced-sitemap" width="560">
  </picture>
</p>

# next-advanced-sitemap

[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.0.0-blue.svg)](CHANGELOG.md)
[![CI](https://github.com/advanced-sitemap/next-advanced-sitemap/actions/workflows/ci.yml/badge.svg)](https://github.com/advanced-sitemap/next-advanced-sitemap/actions/workflows/ci.yml)

The Next.js SDK of [Advanced Sitemap](https://github.com/fomadev/advanced-sitemap).

Since 3.0 this package writes no XML itself. The engine, a native Rust addon published as
[`@advanced-sitemap/engine`](https://github.com/fomadev/advanced-sitemap/tree/main/bindings/node), does
the work: validation, escaping, sitemap writing, partitioning by URL count or size, sitemap indexes,
robots.txt, manifests and change tracking. This package connects it to Next.js:

- `createSitemapHandler` serves the generated files from App Router route handlers.
- `buildSitemaps` and the `next-advanced-sitemap build` command write them to `public/` at build time.
- `next-advanced-sitemap/scanner` finds the static pages of your `app/` directory.
- The whole engine API is re-exported, with its types.

Coming from 2.x? Read the [migration guide](MIGRATION.md): most helpers of 2.x are gone because the
engine now does that work.

## Requirements

- Node.js 20 or later, on a platform the engine ships a binary for (Linux x64/arm64, macOS, Windows).
- Next.js 13.4 or later for the route handlers (App Router). The build-time API needs no Next.js.
- **Node.js runtime only.** The engine is a native addon: the Edge runtime cannot load it. Every route
  handler that uses this package needs `export const runtime = 'nodejs'`.

```bash
npm install next-advanced-sitemap
```

## One configuration

Everything starts from one engine configuration. `defineConfig` only adds types. It can also be a
function, sync or async, that reads your data:

```ts
// sitemap.config.ts
import { defineConfig } from 'next-advanced-sitemap';
import { db } from './lib/db';

export default defineConfig(async () => ({
  site: 'https://example.com',
  urls: [
    { loc: 'https://example.com/', changefreq: 'daily', priority: 1 },
    ...(await db.posts.findMany()).map((post) => ({
      loc: `https://example.com/blog/${post.slug}`,
      lastmod: post.updatedAt.toISOString(),
    })),
  ],
  robots: {
    groups: [{ userAgents: ['*'], allow: ['/'], disallow: ['/admin'] }],
    sitemaps: ['https://example.com/sitemap.xml'],
  },
}));
```

The configuration format is the engine's: see the
[engine documentation](https://github.com/fomadev/advanced-sitemap/tree/main/docs) for every field.

## Serve from route handlers

```ts
// app/sitemap.xml/route.ts
import { createSitemapHandler } from 'next-advanced-sitemap';
import config from '../../sitemap.config';

export const runtime = 'nodejs';
export const GET = createSitemapHandler(config);
```

The same line in `app/robots.txt/route.ts` serves the robots.txt: the handler takes the file name from
the last segment of the request path.

When the sitemap is split, serve the index and its partitions from one dynamic route, and tell the
engine where they are served with `publicBaseUrl`:

```ts
// sitemap.config.ts
export default defineConfig({
  site: 'https://example.com',
  publicBaseUrl: 'https://example.com/sitemaps/',
  partitioning: { maxUrls: 50000 },
  urls,
});

// app/sitemaps/[file]/route.ts: /sitemaps/sitemap.xml is the index,
// /sitemaps/sitemap-1.xml, /sitemaps/sitemap-2.xml... the partitions.
export const runtime = 'nodejs';
export const GET = createSitemapHandler(config);
```

What a handler answers:

| Case | Status | Body |
| --- | --- | --- |
| A file the engine generated | 200 | The file, with `Content-Type` from its extension |
| Any other name (including `sitemap.manifest.json`) | 404 | `not found: <name>` |
| The engine reported `failed` | 500 | `sitemap generation failed` and the diagnostics |

Successful responses carry `Cache-Control: public, max-age=0, s-maxage=3600, stale-while-revalidate=86400`
(set with `maxAge` and `staleWhileRevalidate`). Errors are `no-store`. The handler only serves names the
engine produced, so a request can never point it at another file.

By default each request runs the engine. `ttl: 300` makes one server process reuse a generation for
five minutes (failed runs are never kept). With a CDN in front, `s-maxage` already absorbs most of the
traffic.

## Write at build time

For a site whose URLs are known at build time, write the files once:

```json
{
  "scripts": {
    "build": "next build",
    "postbuild": "next-advanced-sitemap build"
  }
}
```

The command loads `sitemap.config.mjs` (or `.js`, `.cjs`, `.json`, or a path you pass), writes into
`public/` (or `output.directory`, or `--out <dir>`), prints what was written and exits with 1 when the
engine fails. The same from code:

```ts
import { buildSitemaps } from 'next-advanced-sitemap';

const report = await buildSitemaps(config); // throws SitemapBuildError when the run failed
```

The engine keeps an empty lock file, `.advanced-sitemap.lock`, in the output directory. Add it to your
`.gitignore`. The manifest (`sitemap.manifest.json`) is only written when `output.manifest` is `true`.

## Scan the App Router

```ts
import { routesToUrls, scanAppRouterRoutes } from 'next-advanced-sitemap/scanner';

const routes = scanAppRouterRoutes('./app', { excludeRoutes: ['/admin'], locales: ['en', 'fr'] });
const urls = routesToUrls(routes, { baseUrl: 'https://example.com' });
```

The scanner reads the file tree: it strips route groups, skips layouts, loading files, private folders
and API-only folders, expands `[lang]` segments when you give `locales`, and reads static
`metadata` titles and descriptions. `routesToUrls` leaves dynamic routes (`[slug]`) out: their URLs come
from your data.

## The engine API

Everything `@advanced-sitemap/engine` exports is re-exported: `generate`, `generateInMemory`,
`validate`, `apply` (incremental changes), `diff`, `inspect`, `inspectFiles`, `explain`, `doctor`,
`engineVersion`, `AdvancedSitemapError` and the types. See [DOCUMENTATION.md](DOCUMENTATION.md).

## License

[MIT](LICENSE), Copyright (c) 2026 Fordima Inc. The engine has its own license: see its repository.
