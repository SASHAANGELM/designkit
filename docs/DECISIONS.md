# Implementation decisions

- Node 22.17 or newer gives the framework stable built-in file globbing and satisfies Vite’s Node 22.12 minimum. React 19 is a peer of the SDK. The example pins the same React and React DOM versions.
- npm metadata verified the direct dependency versions and SPDX licenses. React, React DOM, Vite, Commander, Zod, Vitest, pnpm, ESLint, typescript-eslint, Prettier and the type packages use MIT. TypeScript and Playwright use Apache-2.0.
- TypeScript 5.9 and ESLint 9 stay within the selected typescript-eslint peer ranges. The MIT copyright line is provisional pending maintainer confirmation before release.

## M0 gate

Git initialized locally. Workspace, package shells, CI matrix, ESLint, Prettier, Vitest, lockfile and milestone task files added. On Darwin arm64 with Node 26.12.0 and pnpm 12.14.0, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test` all passed (one bootstrap test). CI runs on Linux, macOS and Windows with Node 22/24 when the repository is hosted. M1 implements the first working export.

## M1 gate

Added typed definitions and primitives, the local Vite registry and shared render document, Chromium setup, PNG export, the Space Grotesk and SVG fixture, and SDK/browser integration tests. Ran `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (9 tests) and real CLI exports at 1x and 2x on Darwin arm64. Inspected the exported sample and asserted 1080×1080 / 2160×2160 dimensions, a transparent corner, an opaque interior pixel, and the loaded fixture font. The CLI uses Chromium with its sandbox enabled. Existing files require explicit overwrite. M2 broadens the CLI and SDK.

## M2 gate

Completed primitives, config, validation, nested IDs and exports, batch selectors, presets, JSON commands and the capture pipeline. Scale is positive through 8x with capture limits. Nested bounds include ancestor layout and overlays. Fractional nested regions round out to enclosing device pixels. Sharp (Apache-2.0 with platform-specific libvips dependencies) crops and encodes JPEG/WebP. Output collision checks are case-insensitive, and a no-replace atomic write protects existing files unless overwrite is requested. Vite uses a disposable optimizer cache per server after parallel integration tests exposed shared-cache interference.

`pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed during the slice. The full suite with isolated caches passed 34 tests. Also ran real `list`, `check`, `doctor`, nested WebP at 2x and root JPEG on Darwin arm64. A controlled second HTTP origin received zero requests during the offline check. The project and browser clean up after failed captures. M3 adds Studio.

The npm registry already has a package named `designkit` (0.0.5 when checked). `create-designkit` returned 404. Both names remain local working names. Public distribution needs a maintainer-selected name and availability recheck.

## M3 gate

Implemented the read-only Studio shell and inspector, exact-size frame previews, grid and position overrides, canvas navigation, and selected frame export. The loopback endpoint requires POST, same origin, a per-session token and a size-limited, strict JSON body. WebSocket-triggered reloads refresh the registry after source and asset changes. Changes to the config require restarting Studio.

`pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test` passed on Darwin arm64 (36 tests). Playwright exercised keyboard frame and zoom controls, a real nested export through the UI, source edit/add/delete reloads, endpoint validation and byte-for-byte parity between Studio and headless export. The endpoint test verified the original source was preserved. M4 verifies the packed workflow.

## M4 gate

The packages now include built JS and declarations, the Studio stylesheet, an offline template, and license notices. The create binary scaffolds new or empty directories. Init copies only missing files and leaves existing manifests and scripts intact. The repository and distributable package both use provisional MIT copyright attribution pending maintainer confirmation.

- macOS arm64 (Apple M4), Node 26.12.0 and pnpm 12.14.0. Frozen install, build, typecheck, lint and all 41 tests passed. All 41 tests also passed on Node 22.23.5 and 24.22.3 on the same host.
- Ubuntu 24.04 arm64 in the Playwright 1.65.1 container, Node 26.13.1. Fresh frozen install and build passed. A second container run with networking disabled passed typecheck, lint and all 41 tests. Chromium ran as an unprivileged user with its sandbox enabled using the Playwright seccomp profile.
- On both platforms, ran `pnpm pack` for each package, installed the resulting tarballs with npm outside the workspace, scaffolded a project, and ran setup, project typecheck, list, check and real 2x PNG export. macOS also verified the 1x export and packed Studio. Linux ran the design workflow after setup with `--network none`.
- On macOS, `doctor --json` reported a missing browser from an empty browser cache. `setup` failed nonzero when its download host was pointed at an unavailable loopback port. The installed example uses one React 19.3.1 instance, confirmed by `npm ls react react-dom`.
- In the sibling `my-designs` project, added the Workflow artboard, inspected it in the packed Studio, and exported 1200×675 PNG, 2400×1350 WebP and 136×38 nested JPEG. The original starter sample exported at 1080×1080 and 2160×2160.
- CI includes packaged-install smoke coverage on Linux, macOS and Windows with Node 22 and 24. The Windows runs are pending. This checkout has no remote configured.

### PRD acceptance

| Requirement           | Evidence                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 Scaffold and init | Packed create and existing-project init smoke runs, plus five scaffold tests for missing, existing and linked paths.                                                                                    |
| P02 Authoring         | SDK unit tests, local font/SVG fixture with hooks, and a second design authored against the packed SDK.                                                                                                 |
| P03 Discovery         | CLI fixture discovery and Studio browser tests for edits, additions and deletions.                                                                                                                      |
| P04 Identity          | Schema and rendered nested ID checks, canonical selectors, duplicate/collision diagnostics.                                                                                                             |
| P05 Export            | Real root, nested, page, preset and batch captures. Tests verify scale, dimensions, JPEG/WebP encoding, transparency and partial batches.                                                               |
| P06 Studio            | Packaged preview and browser tests for frame navigation, zoom, export, source preservation and validated writes.                                                                                        |
| P07 Agent workflow    | Generated AGENTS.md. CLI tests cover one-object JSON reports, diagnostics, usage exit codes, list, check, export and doctor.                                                                            |
| P08 Reproducibility   | Pinned Chromium 159.0.8154.6, offline packed Linux export, font and alpha checks, same-environment Studio/CLI parity and a tolerant Linux screenshot baseline.                                          |
| P09 Distribution      | Two installable local tarballs, runnable template, README, SDK reference, MIT/OFL notices and clean installs on two operating systems. Public npm naming and Windows verification remain release gates. |

### Benchmark

Ran `node scripts/benchmark.mjs` on Apple M4, Darwin arm64, Node 26.12.0 and Chromium 159.0.8154.6. Each artboard was 320×240 and exported to PNG at 1x with concurrency 2. The cold measurement includes Vite and browser startup. The warm measurement reuses a prewarmed Vite server and launches a new browser. These are single-run measurements in that environment.

| Frames |    Cold | Warm server |
| -----: | ------: | ----------: |
|      1 |  1.33 s |      0.64 s |
|     10 |  3.05 s |      2.96 s |
|    100 | 25.43 s |     25.35 s |

Before public release, choose and verify distinct registry names, confirm the copyright attribution, and complete the hosted platform matrix. No packages were published.

## JSX entry and project hierarchy

- A single app component replaces glob discovery. The default entry is `designkit.root.tsx` and `entry` in `designkit.config.ts` can point to another file inside the workspace. This lets authors compose the catalog using normal React components, fragments, and props. The initial React commit supplies catalog metadata. The selected render route mounts its frame's artwork, while imported modules and CSS belong to the shared entry graph.
- Project IDs scope pages, and page IDs scope artboards. Studio and CLI use `project/page/frame` and `project/page/frame/nested` selectors, and output directories follow the same hierarchy. List and check expose `projects[].pages[].frames` in JSON report version 2. The entry file is the source location reported for an imported declaration. Existing workspaces can follow the [migration steps](SDK.md#migrate-from-file-discovery).
- Verified on macOS arm64 with Node 26.12.0 and the installed pinned Chromium. `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed. The 42 tests include Studio project navigation and entry edits, duplicate IDs by scope, custom entry paths, and isolation of unselected artwork.
- Ran `node ../../packages/designkit/dist/cli.js export --frame field-notes/social/launch --frame studio/announcements/banner --scale 2 --json` from `examples/basic`. Visually inspected the 2160 × 2160 launch image and the 2400 × 1260 banner. Packed both npm packages locally, installed them outside the workspace, and ran the generated starter's `typecheck`, `check -- --json`, and 2× PNG export successfully. The Linux and Windows CI matrix was outside this local run.

## Scoped npm release preparation

- The first public version uses `@sashaangelm/designkit@0.1.0` and `@sashaangelm/create-designkit@0.1.0`. npm maps `npm create @sashaangelm/designkit` to the scoped initializer. The installed executables remain `designkit` and `create-designkit`. Authoring imports use `@sashaangelm/designkit`. pnpm converts the initializer's workspace link into an exact SDK version when packing.
- Both names returned 404 in unauthenticated `npm view` queries against the public registry on 2026-11-28. The registry confirmed the existing direct runtime dependency versions and licenses. The frozen lockfile install passed with only workspace dependency keys changed.
- On macOS arm64 with Node 26.12.0, npm 11.20.0, and pnpm 12.14.0, `pnpm build`, `pnpm typecheck`, `pnpm lint`, Chromium setup, and `pnpm test` passed (42 tests). Both `pnpm pack` and `npm publish --dry-run --access public` passed for each archive. The packed initializer ran through `npm create --offline @sashaangelm/designkit` outside the workspace. The packed starter passed install, setup, typecheck, list, check, and a 2160 × 2160 PNG export. `npm ls react react-dom` showed a single deduplicated React and React DOM installation.
- Visually inspected the packed starter export and independently confirmed its dimensions with `sips`. The local npm session did not confirm a login for `sashaangelm`. Public publication requires maintainer approval, confirmation of scope access and copyright attribution, and hosted platform verification. See the [release checklist](RELEASE.md).

## One-command project creation

- Initializer 0.1.1 runs `npm install` and `npm run setup` in the new project after scaffolding. The default gives users a project ready to preview and export. `--skip-setup` keeps file-only scaffolding available. If either command fails, the initializer exits with an error and leaves the project available for a manual retry. Browser setup stays out of npm install lifecycle hooks. The initializer uses the published SDK 0.1.0 without a new SDK release.
- On macOS arm64, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (45 tests). Both packages packed, and the initializer passed `npm publish --dry-run --access public`. From the locally installed initializer, `npm create @sashaangelm/designkit` installed the public SDK and downloaded Chromium into an empty browser cache. The generated project passed typecheck and exported a 2160 × 2160 PNG, verified with `sips` and visual inspection. Offline creation with `--skip-setup` produced the starter files without installing dependencies. Hosted platform checks remain pending.
