# Migrating from 2.x to 3.0

3.0 is a rewrite. The XML generation, validation and helpers of 2.x are removed: the
[Advanced Sitemap engine](https://github.com/fomadev/advanced-sitemap) does that work now, and this
package only connects it to Next.js. The license changes from the FomaDev Public License to MIT.

## Before you start

- Node.js 20 or later. The engine is a native addon with binaries for Linux (x64, arm64), macOS and
  Windows.
- Every route handler that uses the package must run in the Node.js runtime:
  `export const runtime = 'nodejs'`. The Edge runtime is not supported.
- `react` is no longer a peer dependency, and `next` is optional (only the route handlers need it).

## Route handlers

2.x took an array of entries per call. 3.0 takes one engine configuration and serves every file
generated from it.

```ts
// 2.x: app/sitemap.xml/route.ts
import { getServerSitemapResponse } from 'next-advanced-sitemap';
export async function GET() {
  return getServerSitemapResponse(await getEntries(), { maxAge: 3600 });
}

// 3.0
import { createSitemapHandler } from 'next-advanced-sitemap';
export const runtime = 'nodejs';
export const GET = createSitemapHandler(
  async () => ({ site: 'https://example.com', urls: await getEntries() }),
  { maxAge: 3600 },
);
```

| 2.x | 3.0 |
| --- | --- |
| `getServerSitemapResponse(entries, options)` | `createSitemapHandler(config)` or `sitemapResponse(config)` |
| `getServerSitemapStreamResponse(entries)` | `createSitemapHandler(config)`: the engine streams while writing; for very large sets, split with `partitioning` |
| `getServerSitemapIndexResponse(indexEntries)` | `partitioning: { maxUrls }` plus `publicBaseUrl`: the engine writes the index and the partitions |
| `chunkSitemapEntries(entries, size)` | `partitioning: { maxUrls: size }` (or `maxBytes`) |
| `getRobotsTextResponse(options)` / `buildRobotsText(options)` | `robots: { groups, sitemaps }` in the configuration, served by the same handler at `/robots.txt` |
| `buildCacheControlHeader(maxAge)` | `cacheControl({ maxAge })` |

## Entries become engine records

| 2.x `SitemapEntry` | 3.0 `UrlRecord` |
| --- | --- |
| `url` | `loc` (`url` is still accepted as an alias) |
| `lastmod: Date \| string` | `lastmod: string` in W3C Datetime: call `.toISOString()` on dates |
| `changefreq`, `priority`, `alternates` | Unchanged |
| `images[].loc` | Unchanged. `caption`, `title`, `geo_location` and `license` are gone: Google no longer reads them |
| `videos[].thumbnail_loc`, `content_loc`, `player_loc`, `publication_date`, `view_count`, `family_friendly`, `requires_subscription`... | camelCase: `thumbnailLoc`, `contentLoc`, `playerLoc`, `publicationDate`, `viewCount`, `familyFriendly`, `requiresSubscription`... |
| `news.name`, `news.language`, `news.publication_date`, `news.title` | `news: { publication: { name, language }, publicationDate, title }` |
| `isDeleted`, `expiresAt` | Leave the record out. For incremental updates, the engine's `apply` takes `{ op: 'delete', loc }` changes |

## Options

| 2.x `SitemapOptions` | 3.0 |
| --- | --- |
| `strict: true` | `validation: { mode: 'strict' }` |
| `maxAge` | `maxAge` handler option (now `s-maxage`, with `stale-while-revalidate`) |
| `autoLastmod` | Removed: the engine never reads the clock. Set `lastmod` from your data |
| `trailingSlash` | Write the URLs as you want them; `routesToUrls(..., { trailingSlash: 'always' })` for scanned routes |
| `debug` | `onReport` handler option, or `formatDiagnostics(report)` |
| Exceptions thrown on invalid entries | Diagnostics in the report. Handlers answer 500 when the run fails; `validation.onInvalid: 'skip'` drops bad records instead |

## Removed helpers

| 2.x | Replacement |
| --- | --- |
| `validateSitemapHealth` | `validate(config)` |
| `diffSitemapEntries` | `diff(...)` |
| `analyzeSitemapEntries` | The report's `stats`, `severityCounts` and `diagnosticCounts`; `inspect` / `inspectFiles` for files on disk |
| `filterActiveEntries`, `filterRemovedEntries`, `isEntryRemoved` | Filter your data before building the configuration |
| `splitEntriesByType` | Separate configurations (one per handler or build) |
| `calculatePriorityByDepth` | Compute `priority` in your own code if you still use it (Google ignores it) |
| `normalizeTrailingSlash`, `isStagingUrl`, `DEFAULT_STAGING_PATTERNS` | `site` makes the engine report URLs on another host (`HOST_MISMATCH`) |
| `buildNoIndexTagHeader`, `getNoIndexHeaders` | Set `X-Robots-Tag` in `next.config` headers or middleware |
| `exportSitemapToCsv`, `exportSitemapToJson` | Your records are already data: serialize them directly |
| `submitIndexNow`, `getIndexNowKeyResponse` | Removed from the SDK. Call the IndexNow API from your deployment; the report's `changes.addedUrls` and `modifiedUrls` give the URLs to submit when `state` is configured |
| `createSitemapXmlStream` | `generate` / `generateInMemory` |

## Scanner

`next-advanced-sitemap/scanner` keeps `scanAppRouterRoutes` and `printScanReport`. Two changes:

- Private folders (`_components`), parallel slots (`@modal`) and intercepting routes (`(.)photo`) are
  now skipped.
- `routesToUrls(routes, { baseUrl })` turns the result into engine records.

## Build time (new)

`buildSitemaps(config)` and `next-advanced-sitemap build` write the files into `public/`, for sites whose
URLs are known at build time.
