// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.

import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { index: 'src/index.ts', scanner: 'src/scanner.ts' },
    format: ['cjs', 'esm'],
    // Separate declaration files for ESM (.d.ts) and CJS (.d.cts).
    dts: { compilerOptions: { ignoreDeprecations: '6.0' } },
    external: ['@advanced-sitemap/engine'],
    splitting: false,
    sourcemap: true,
    clean: true,
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    external: ['@advanced-sitemap/engine'],
    banner: { js: '#!/usr/bin/env node' },
    splitting: false,
    sourcemap: false,
    clean: false,
  },
]);
