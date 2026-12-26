// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { fileURLToPath } from 'node:url';
import { routesToUrls, scanAppRouterRoutes } from '../src/scanner.js';

const FIXTURE_APP_DIR = fileURLToPath(new URL('./fixtures/app-router', import.meta.url));

describe('scanAppRouterRoutes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should discover static pages and strip route groups', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR);
    const paths = routes.map((r) => r.path);

    expect(paths).toContain('/');
    expect(paths).toContain('/about');
    expect(paths).toContain('/contact'); // (marketing) route group stripped
  });

  it('should skip folders that only contain a route.ts API handler', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR);
    expect(routes.some((r) => r.path.includes('/users'))).toBe(false);
  });

  it('should skip special App Router files like layout/loading', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR);
    expect(routes.some((r) => r.filePath.includes('layout'))).toBe(false);
    expect(routes.some((r) => r.filePath.includes('loading'))).toBe(false);
  });

  it('should flag dynamic segments and warn unless silenced', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR);

    const blogRoute = routes.find((r) => r.path.includes('/blog/'));
    expect(blogRoute?.isDynamic).toBe(true);
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockClear();
    scanAppRouterRoutes(FIXTURE_APP_DIR, { silent: true });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('should respect excludeRoutes patterns', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR, { excludeRoutes: ['/admin'] });
    expect(routes.some((r) => r.path === '/admin')).toBe(false);
  });

  it('should expand an i18n [lang] segment into one route per locale', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR, { locales: ['en', 'fr'] });
    const localized = routes.filter((r) => r.isI18n);

    expect(localized.map((r) => r.path).sort()).toEqual(['/en', '/fr']);
  });

  it('should best-effort extract static metadata', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR);
    const about = routes.find((r) => r.path === '/about');

    expect(about?.metadata).toEqual({ title: 'About Us', description: 'Learn more about our company.' });
  });

  it('dryRun should print a report without throwing', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(() => scanAppRouterRoutes(FIXTURE_APP_DIR, { dryRun: true, silent: true })).not.toThrow();
    expect(logSpy).toHaveBeenCalled();
  });
});

describe('routesToUrls', () => {
  it('turns static routes into engine records and leaves dynamic ones out', () => {
    const routes = scanAppRouterRoutes(FIXTURE_APP_DIR, { silent: true });
    const urls = routesToUrls(routes, { baseUrl: 'https://example.com/', defaults: { changefreq: 'weekly' } });
    const locs = urls.map((u) => u.loc);
    expect(locs).toContain('https://example.com/');
    expect(locs).toContain('https://example.com/about');
    expect(locs.some((l) => l?.includes('['))).toBe(false);
    expect(urls.every((u) => u.changefreq === 'weekly')).toBe(true);
  });

  it('adds trailing slashes when asked', () => {
    const urls = routesToUrls(
      [{ path: '/about', isDynamic: false, isI18n: false, filePath: 'x' }],
      { baseUrl: 'https://example.com', trailingSlash: 'always' },
    );
    expect(urls[0].loc).toBe('https://example.com/about/');
  });
});

describe('non-routable folders', () => {
  it('skips private folders, parallel slots and intercepting routes', () => {
    const paths = scanAppRouterRoutes(FIXTURE_APP_DIR, { silent: true }).map((r) => r.path);
    expect(paths.some((p) => p.includes('_components') || p.includes('@modal') || p.includes('(.)'))).toBe(false);
  });
});
