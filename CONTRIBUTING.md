# Contributing

Thanks for helping. This package is a thin layer over
[`@advanced-sitemap/engine`](https://github.com/fomadev/advanced-sitemap): fixes to validation, XML
output, partitioning or robots.txt belong in the engine repository. Changes here are about Next.js: route
handlers, build-time generation, the scanner and the documentation.

## Setup

The engine is not on npm yet, so it is built from source. You need Node.js 20+ and the Rust toolchain
pinned by the engine repository (installed with `rustup`).

```bash
git clone https://github.com/fomadev/advanced-sitemap
cd advanced-sitemap/bindings/node
node scripts/build.mjs --release
node scripts/platform-package.mjs <triple>   # for example linux-x64-gnu, darwin-arm64, win32-x64-msvc
mkdir -p ../../../engine-pkg
npm pack --pack-destination ../../../engine-pkg
(cd npm/<triple> && npm pack --pack-destination ../../../../../engine-pkg)
```

Then, in this repository:

```bash
npm install --no-save ../engine-pkg/*.tgz   # needs npm 11: npm 10 fails on the tarballs
npm run typecheck
npm test
npm run build
```

`npm install` alone fails until the engine is published, and there is no lockfile for the same reason.
CI does the same steps (see `.github/workflows/ci.yml`).

## Pull requests

- One topic per pull request, small commits.
- Tests run against the real engine: no mocks of its output.
- Update `DOCUMENTATION.md`, `MIGRATION.md` or `CHANGELOG.md` when behavior changes.
- Files start with `// Copyright (c) 2026 Fordima Inc. Licensed under the MIT License.`

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
