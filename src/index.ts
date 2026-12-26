// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.

/**
 * next-advanced-sitemap: the Next.js SDK of the Advanced Sitemap engine.
 *
 * Validation, XML writing, partitioning, sitemap indexes, robots.txt and
 * change tracking are done by `@advanced-sitemap/engine` (a native addon).
 * This package only adapts the engine to Next.js: App Router route handlers,
 * build-time generation and route scanning (`next-advanced-sitemap/scanner`).
 *
 * The engine is a Node.js addon: route handlers that use this package need
 * `export const runtime = 'nodejs'` (the Edge runtime cannot load it).
 */

import { generate, generateInMemory } from '@advanced-sitemap/engine';
import type { EngineConfig, ExecutionMode, GeneratedFile, GenerationReport } from '@advanced-sitemap/engine';

// The engine API, for everything this SDK does not wrap.
export {
  AdvancedSitemapError,
  apply,
  diff,
  doctor,
  engineVersion,
  explain,
  generate,
  generateInMemory,
  inspect,
  inspectFiles,
  validate,
} from '@advanced-sitemap/engine';
export type {
  ChangeFreq,
  ChangeRecord,
  Diagnostic,
  DiffReport,
  DoctorReport,
  EngineConfig,
  ExecutionMode,
  FileInspection,
  GeneratedFile,
  GenerationReport,
  InspectOptions,
  InspectReport,
  RobotsGroup,
  RunOptions,
  Severity,
  SeverityCounts,
  UrlRecord,
} from '@advanced-sitemap/engine';

/** An engine configuration, or a function that builds one (for example from a database). */
export type ConfigSource =
  | EngineConfig
  | string
  | (() => EngineConfig | string | Promise<EngineConfig | string>);

/**
 * Identity function that gives a configuration file its types.
 *
 * ```ts
 * export default defineConfig({ site: 'https://example.com', urls: [...] });
 * ```
 */
export function defineConfig<T extends ConfigSource>(config: T): T {
  return config;
}

async function resolveConfig(source: ConfigSource): Promise<EngineConfig | string> {
  return typeof source === 'function' ? await source() : source;
}

/* ------------------------------------------------------------------------ */
/* Diagnostics                                                               */
/* ------------------------------------------------------------------------ */

/**
 * One line per diagnostic, errors first: `error INVALID_URL record 3: ...`.
 * Lists at most `limit` diagnostics (default 20) and says how many were left out.
 */
export function formatDiagnostics(report: GenerationReport, options: { limit?: number } = {}): string {
  const limit = options.limit ?? 20;
  const rank: Record<string, number> = { error: 0, warning: 1, recommendation: 2, info: 3 };
  const sorted = [...report.diagnostics].sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
  const lines = sorted.slice(0, limit).map((d) => {
    const where =
      d.location.record !== undefined
        ? ` record ${d.location.record}`
        : d.location.line !== undefined
          ? ` line ${d.location.line}`
          : d.location.artifact
            ? ` ${d.location.artifact}`
            : '';
    return `${d.severity} ${d.code}${where}: ${d.message}${d.suggestion ? ` (${d.suggestion})` : ''}`;
  });
  if (sorted.length > limit) lines.push(`... and ${sorted.length - limit} more`);
  return lines.join('\n');
}

/** Thrown by {@link buildSitemaps} when the engine reports `status: 'failed'`. */
export class SitemapBuildError extends Error {
  readonly report: GenerationReport;

  constructor(report: GenerationReport) {
    super(`sitemap generation failed\n${formatDiagnostics(report)}`);
    this.name = 'SitemapBuildError';
    this.report = report;
  }
}

/* ------------------------------------------------------------------------ */
/* Build time                                                                */
/* ------------------------------------------------------------------------ */

export interface BuildOptions {
  /** Output directory, overriding `output.directory`. Default: `output.directory`, else `public`. */
  outDir?: string;
  /** Directory that relative paths are resolved against. Default: `process.cwd()`. */
  baseDir?: string;
  executionMode?: ExecutionMode;
  /**
   * Write `sitemap.manifest.json` next to the sitemaps. Default: the
   * configuration's `output.manifest`, else `false` (the files usually land
   * in `public/`, where the manifest would be served too).
   */
  manifest?: boolean;
}

function parseOutput(json: string): EngineConfig['output'] {
  try {
    return (JSON.parse(json) as EngineConfig).output;
  } catch {
    return undefined; // The engine reports the parse error itself.
  }
}

/**
 * Writes the sitemaps (and robots.txt when configured) to disk, typically
 * into `public/` after `next build`. The engine also keeps an empty lock
 * file, `.advanced-sitemap.lock`, in that directory. Resolves with the engine report, or
 * rejects with {@link SitemapBuildError} when the run failed.
 */
export async function buildSitemaps(config: ConfigSource, options: BuildOptions = {}): Promise<GenerationReport> {
  const resolved = await resolveConfig(config);
  const output = typeof resolved === 'string' ? parseOutput(resolved) : resolved.output;
  const hasDirectory = Boolean(output?.directory);
  const report = await generate(resolved, {
    baseDir: options.baseDir,
    outDir: options.outDir ?? (hasDirectory ? undefined : 'public'),
    executionMode: options.executionMode,
    manifest: options.manifest ?? output?.manifest ?? false,
  });
  if (report.status === 'failed') throw new SitemapBuildError(report);
  return report;
}

/* ------------------------------------------------------------------------ */
/* Route handlers                                                            */
/* ------------------------------------------------------------------------ */

export interface CacheOptions {
  /**
   * Seconds a shared cache (CDN) may serve the response: `s-maxage`.
   * Default 3600. `0` sends `no-store`.
   */
  maxAge?: number;
  /** Seconds a stale response may be served while it is refreshed. Default 86400. */
  staleWhileRevalidate?: number;
}

export interface SitemapHandlerOptions extends CacheOptions {
  /** Always serve this generated file (`sitemap.xml`, `sitemap-2.xml`, `robots.txt`...). */
  file?: string;
  /** Dynamic route segment that names the file, e.g. `file` for `app/sitemaps/[file]/route.ts`. Default `file`. */
  param?: string;
  /** Directory that relative paths in the configuration are resolved against. */
  baseDir?: string;
  /**
   * Seconds this server process reuses one generation for later requests.
   * Default 0 (generate on every request). Failed runs are never reused.
   */
  ttl?: number;
  /** Called with every engine report, for logging or metrics. */
  onReport?: (report: GenerationReport) => void | Promise<void>;
}

/** A Next.js App Router `GET` route handler. */
export type RouteHandler = (
  request: Request,
  context?: { params?: Record<string, string | string[]> | Promise<Record<string, string | string[]>> },
) => Promise<Response>;

/** `Cache-Control` value for a generated file. */
export function cacheControl(options: CacheOptions = {}): string {
  const maxAge = options.maxAge ?? 3600;
  if (maxAge <= 0) return 'no-store';
  const swr = options.staleWhileRevalidate ?? 86400;
  return `public, max-age=0, s-maxage=${Math.floor(maxAge)}, stale-while-revalidate=${Math.floor(swr)}`;
}

function contentType(name: string): string {
  if (name.endsWith('.gz')) return 'application/gzip';
  if (name.endsWith('.xml')) return 'application/xml; charset=utf-8';
  if (name.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (name.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function textResponse(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

interface Generation {
  report: GenerationReport;
  files: GeneratedFile[];
}

/** Turns one in-memory generation into the response for `file`. */
export function fileResponse(generation: Generation, file: string, options: CacheOptions = {}): Response {
  if (generation.report.status === 'failed') {
    return textResponse(500, `sitemap generation failed\n${formatDiagnostics(generation.report)}`);
  }
  // Only names the engine produced are served: no path is ever built from the request.
  const found = generation.files.find((f) => f.name === file);
  if (!found) return textResponse(404, `not found: ${file}`);
  return new Response(new Uint8Array(found.data), {
    status: 200,
    headers: {
      'Content-Type': contentType(found.name),
      'Cache-Control': cacheControl(options),
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function run(config: ConfigSource, options: SitemapHandlerOptions): Promise<Generation> {
  const generation = await generateInMemory(await resolveConfig(config), {
    baseDir: options.baseDir,
    manifest: false,
  });
  await options.onReport?.(generation.report);
  return generation;
}

/**
 * Generates in memory and answers with one file. For a one-off response;
 * route files usually export {@link createSitemapHandler} instead.
 */
export async function sitemapResponse(
  config: ConfigSource,
  options: SitemapHandlerOptions & { file?: string } = {},
): Promise<Response> {
  return fileResponse(await run(config, options), options.file ?? 'sitemap.xml', options);
}

async function requestedFile(
  request: Request,
  context: Parameters<RouteHandler>[1],
  options: SitemapHandlerOptions,
): Promise<string> {
  if (options.file) return options.file;
  const params = context?.params ? await context.params : undefined;
  const value = params?.[options.param ?? 'file'];
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length > 0) return value[value.length - 1];
  const segments = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] ?? 'sitemap.xml');
}

/**
 * Builds a `GET` route handler that serves the files the engine generates.
 *
 * The file is `options.file`, else the `[file]` route segment, else the
 * last segment of the request path. So the same handler serves
 * `app/sitemap.xml/route.ts`, `app/robots.txt/route.ts` and
 * `app/sitemaps/[file]/route.ts` (partitions and their index).
 *
 * ```ts
 * // app/sitemap.xml/route.ts
 * import { createSitemapHandler } from 'next-advanced-sitemap';
 * import config from '../../sitemap.config';
 * export const runtime = 'nodejs';
 * export const GET = createSitemapHandler(config);
 * ```
 *
 * Unknown files answer 404 and failed runs 500, with the diagnostics as
 * plain text and `Cache-Control: no-store`.
 */
export function createSitemapHandler(config: ConfigSource, options: SitemapHandlerOptions = {}): RouteHandler {
  let cached: { at: number; generation: Promise<Generation> } | null = null;
  const ttlMs = Math.max(0, options.ttl ?? 0) * 1000;

  function generation(): Promise<Generation> {
    if (ttlMs > 0 && cached && Date.now() - cached.at < ttlMs) return cached.generation;
    const pending = run(config, options);
    if (ttlMs > 0) {
      const entry = { at: Date.now(), generation: pending };
      cached = entry;
      pending.then(
        (g) => {
          if (g.report.status === 'failed' && cached === entry) cached = null;
        },
        () => {
          if (cached === entry) cached = null;
        },
      );
    }
    return pending;
  }

  return async (request, context) => {
    const file = await requestedFile(request, context, options);
    return fileResponse(await generation(), file, options);
  };
}
