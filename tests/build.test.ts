// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSitemaps, SitemapBuildError } from '../src/index.js';

const site = 'https://example.com';
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nas-build-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('buildSitemaps', () => {
  it('writes into public/ by default', async () => {
    const report = await buildSitemaps({ site, urls: [{ loc: `${site}/` }] }, { baseDir: dir });
    expect(report.status).toBe('published');
    expect(readFileSync(join(dir, 'public', 'sitemap.xml'), 'utf8')).toContain('<loc>https://example.com/</loc>');
    expect(existsSync(join(dir, 'public', 'sitemap.manifest.json'))).toBe(false);
  });

  it('writes the manifest when the configuration asks for it', async () => {
    await buildSitemaps({ site, output: { manifest: true }, urls: [{ loc: `${site}/` }] }, { baseDir: dir });
    expect(existsSync(join(dir, 'public', 'sitemap.manifest.json'))).toBe(true);
  });

  it('honours outDir and output.directory', async () => {
    await buildSitemaps({ site, urls: [{ loc: `${site}/` }] }, { baseDir: dir, outDir: 'out' });
    expect(readdirSync(join(dir, 'out'))).toContain('sitemap.xml');
    await buildSitemaps(
      { site, output: { directory: 'static' }, urls: [{ loc: `${site}/` }] },
      { baseDir: dir },
    );
    expect(readdirSync(join(dir, 'static')).filter((f) => !f.startsWith('.'))).toEqual(['sitemap.xml']);
  });

  it('rejects with SitemapBuildError and writes nothing on failure', async () => {
    const error = await buildSitemaps({ site, urls: [{ loc: 'broken' }] }, { baseDir: dir }).catch((e) => e);
    expect(error).toBeInstanceOf(SitemapBuildError);
    expect((error as SitemapBuildError).report.status).toBe('failed');
    expect(existsSync(join(dir, 'public', 'sitemap.xml'))).toBe(false);
  });
});
