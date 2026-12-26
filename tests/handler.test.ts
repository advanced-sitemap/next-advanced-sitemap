// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.

import { describe, expect, it, vi } from 'vitest';
import {
  cacheControl,
  createSitemapHandler,
  defineConfig,
  engineVersion,
  formatDiagnostics,
  generateInMemory,
  sitemapResponse,
} from '../src/index.js';

const site = 'https://example.com';

const config = defineConfig({
  site,
  urls: [
    { loc: `${site}/`, changefreq: 'daily', priority: 1 },
    { loc: `${site}/about`, lastmod: '2026-01-15' },
    { loc: `${site}/blog/a-&-b` },
  ],
  robots: { groups: [{ userAgents: ['*'], allow: ['/'], disallow: ['/admin'] }] },
});

const partitioned = defineConfig({
  site,
  publicBaseUrl: `${site}/sitemaps/`,
  partitioning: { maxUrls: 2 },
  urls: Array.from({ length: 5 }, (_, i) => ({ loc: `${site}/p/${i}` })),
});

const get = (path: string) => new Request(`${site}${path}`);

describe('engine re-export', () => {
  it('reports the engine version', () => {
    expect(engineVersion()).toMatch(/^1\.\d+\.\d+/);
  });
});

describe('createSitemapHandler', () => {
  it('serves sitemap.xml from the last path segment', async () => {
    const res = await createSitemapHandler(config)(get('/sitemap.xml'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(res.headers.get('cache-control')).toContain('s-maxage=3600');
    const xml = await res.text();
    expect(xml).toContain('<loc>https://example.com/about</loc>');
    expect(xml).toContain('a-&amp;-b');
  });

  it('serves robots.txt from the same configuration', async () => {
    const res = await createSitemapHandler(config)(get('/robots.txt'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    const text = await res.text();
    expect(text).toContain('Disallow: /admin');
  });

  it('serves partitions and their index through a [file] segment', async () => {
    const handler = createSitemapHandler(partitioned);
    const index = await handler(get('/sitemaps/sitemap.xml'), { params: Promise.resolve({ file: 'sitemap.xml' }) });
    expect(await index.text()).toContain('<sitemapindex');
    const part = await handler(get('/sitemaps/sitemap-3.xml'), { params: { file: 'sitemap-3.xml' } });
    expect(part.status).toBe(200);
    expect(await part.text()).toContain('/p/4</loc>');
  });

  it('answers 404 for a file the engine did not produce', async () => {
    const res = await createSitemapHandler(config)(get('/sitemaps/x'), { params: { file: '../package.json' } });
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('never serves the manifest', async () => {
    const res = await createSitemapHandler(config, { file: 'sitemap.manifest.json' })(get('/m'));
    expect(res.status).toBe(404);
  });

  it('answers 500 with diagnostics when the engine fails', async () => {
    const onReport = vi.fn();
    const bad = { site, urls: [{ loc: 'not a url' }] };
    const res = await createSitemapHandler(bad, { onReport })(get('/sitemap.xml'));
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toMatch(/^sitemap generation failed\nerror /);
    expect(onReport).toHaveBeenCalledOnce();
    expect(onReport.mock.calls[0][0].status).toBe('failed');
  });

  it('builds the configuration from a function on every request by default', async () => {
    const source = vi.fn(() => config);
    const handler = createSitemapHandler(source);
    await handler(get('/sitemap.xml'));
    await handler(get('/sitemap.xml'));
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('reuses one generation within the ttl', async () => {
    const source = vi.fn(async () => config);
    const handler = createSitemapHandler(source, { ttl: 60 });
    await handler(get('/sitemap.xml'));
    await handler(get('/robots.txt'));
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('does not keep a failed generation', async () => {
    const source = vi.fn(() => ({ site, urls: [{ loc: 'nope' }] }));
    const handler = createSitemapHandler(source, { ttl: 60 });
    await handler(get('/sitemap.xml'));
    await handler(get('/sitemap.xml'));
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('accepts a JSON string configuration', async () => {
    const res = await createSitemapHandler(JSON.stringify({ schemaVersion: '1.1', ...config }))(get('/sitemap.xml'));
    expect(res.status).toBe(200);
  });
});

describe('sitemapResponse', () => {
  it('defaults to sitemap.xml', async () => {
    const res = await sitemapResponse(config);
    expect(await res.text()).toContain('<urlset');
  });
});

describe('cacheControl', () => {
  it('uses CDN caching with stale-while-revalidate', () => {
    expect(cacheControl()).toBe('public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    expect(cacheControl({ maxAge: 60, staleWhileRevalidate: 0 })).toBe(
      'public, max-age=0, s-maxage=60, stale-while-revalidate=0',
    );
    expect(cacheControl({ maxAge: 0 })).toBe('no-store');
  });
});

describe('formatDiagnostics', () => {
  it('lists errors before warnings and caps the list', async () => {
    const { report } = await generateInMemory(
      { site, urls: [{ loc: 'bad-1' }, { loc: 'bad-2' }, { loc: 'bad-3' }] },
      { manifest: false },
    );
    const text = formatDiagnostics(report, { limit: 2 });
    const lines = text.split('\n');
    expect(lines[0]).toMatch(/^error /);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatch(/^\.\.\. and \d+ more$/);
  });
});
