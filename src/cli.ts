// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.

/**
 * `next-advanced-sitemap build [config] [--out <dir>]`
 *
 * Loads a configuration module (default export: an engine configuration or
 * a function returning one), writes the files with the engine and prints a
 * summary. Meant for `"postbuild": "next-advanced-sitemap build"`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSitemaps, formatDiagnostics, SitemapBuildError, type ConfigSource } from './index.js';

const DEFAULT_CONFIGS = ['sitemap.config.mjs', 'sitemap.config.js', 'sitemap.config.cjs', 'sitemap.config.json'];

const USAGE = `Usage: next-advanced-sitemap build [config] [--out <dir>]

  config       Configuration module or JSON file. Default: the first of
               ${DEFAULT_CONFIGS.join(', ')}.
  --out <dir>  Output directory. Default: output.directory, else public.
`;

async function loadConfig(path: string): Promise<ConfigSource> {
  if (path.endsWith('.json')) return readFileSync(path, 'utf8');
  const mod = (await import(pathToFileURL(path).href)) as { default?: ConfigSource };
  if (mod.default === undefined) throw new Error(`${path} has no default export`);
  return mod.default;
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === '--help' || command === '-h') {
    process.stdout.write(USAGE);
    return command === undefined ? 2 : 0;
  }
  if (command !== 'build') {
    process.stderr.write(`unknown command: ${command}\n\n${USAGE}`);
    return 2;
  }

  let configArg: string | undefined;
  let outDir: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === '--out') {
      outDir = rest[++i];
      if (!outDir) {
        process.stderr.write('--out needs a directory\n');
        return 2;
      }
    } else if (arg.startsWith('-')) {
      process.stderr.write(`unknown option: ${arg}\n\n${USAGE}`);
      return 2;
    } else {
      configArg = arg;
    }
  }

  const configPath = configArg
    ? resolve(configArg)
    : DEFAULT_CONFIGS.map((name) => resolve(name)).find((path) => existsSync(path));
  if (!configPath || !existsSync(configPath)) {
    process.stderr.write(`no configuration file found (${configArg ?? DEFAULT_CONFIGS.join(', ')})\n`);
    return 2;
  }

  try {
    const report = await buildSitemaps(await loadConfig(configPath), { outDir });
    const files = report.artifacts.map((a) => a.name).join(', ');
    process.stdout.write(`${report.stats.urlsWritten} URL(s) written: ${files}\n`);
    if (report.diagnostics.length > 0) process.stdout.write(`${formatDiagnostics(report)}\n`);
    return 0;
  } catch (error) {
    if (error instanceof SitemapBuildError) {
      process.stderr.write(`${error.message}\n`);
      return 1;
    }
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
