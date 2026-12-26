# Changelog

## 3.0.0 (unreleased)

The package becomes the Next.js SDK of the Advanced Sitemap engine. Breaking: read
[MIGRATION.md](MIGRATION.md).

### Changed

- License: MIT (was the FomaDev Public License).
- Generation, validation, partitioning, sitemap indexes and robots.txt are done by
  `@advanced-sitemap/engine` 1.x, a native addon. Node.js 20+ and the Node.js runtime are required.
- Records follow the engine format (`loc`, camelCase video and news fields).
- Repository moved to the `advanced-sitemap` organization.

### Added

- `createSitemapHandler`, `sitemapResponse`, `fileResponse`, `cacheControl`: App Router route handlers
  that serve the sitemaps, their index and robots.txt from one configuration.
- `buildSitemaps` and the `next-advanced-sitemap build` command: write the files at build time.
- `defineConfig`, `formatDiagnostics`, `SitemapBuildError`.
- The engine API and types, re-exported.
- `routesToUrls` in `next-advanced-sitemap/scanner`.

### Removed

- The XML builders, streaming writer, chunker, validators and every 2.x helper: see the table in
  MIGRATION.md.
- The IndexNow client.
- The `react` peer dependency.

### Fixed

- The scanner no longer lists private folders, parallel route slots and intercepting routes.

## 2.0.0 and earlier

See the [2.x history](https://github.com/advanced-sitemap/next-advanced-sitemap/releases).
