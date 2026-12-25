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

## Studio header navigation

- Header split buttons replace the navigation sidebar. Project opens a list of pages, Page opens the dotted canvas, and Frame shows one artboard or a crop of its nested frame through the shared render route. Studio still starts on the Page canvas. Click empty space in Page to clear the selection. Dragging pans both artwork and grid.
- The render server resolves the public SDK import to the SDK beside the running CLI so the artwork and renderer share a React context. This lets the built checkout preview and export a design repository with its own installed Designkit version. The design repository's installed version still applies to its own scripts and type checking. [Vite alias configuration](https://vite.dev/config/shared-options.html#resolve-alias)
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (45 tests). The Studio integration tests exercised header navigation, keyboard controls, project page lists, canvas panning and deselection, nested focus and export, source reloads, and mobile layout. The built CLI ran `studio --no-open` from an existing sibling project and rendered its first frame in Chromium. A separate CLI export of `field-notes/social/launch` at 2× produced a 2160 × 2160 PNG, verified with `sips` and visual inspection.

### Project home and export folders

- The wordmark opens the project list. The header shows selectors through the current view. From Page, double-click an artboard or use **Open frame** in the inspector to enter Frame.
- The header and inspector use the same export form and settings. Studio asks the local export endpoint to open the containing folder after a successful write or a collision with an existing regular image. The endpoint derives the folder from the validated export path. Replacing an existing file requires the inspector checkbox or the CLI's `--overwrite` flag. [Node child process API](https://nodejs.org/api/child_process.html#child_processspawncommand-args-options)
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (45 tests). Browser tests verified navigation, both export triggers, and the folder passed to the opener. A CLI smoke test exported a 2160 × 2160 PNG, edited the design, verified the repeat command failed and preserved the file, and confirmed `--overwrite` regenerated the image. Inspected the updated PNG and verified the macOS launcher argument with a stand-in command.

## Starter layout and export freshness

- New workspaces configure `src/designkit.root.tsx` and `outputs/`. Samples add designs, CSS, fonts, and images under `src/`. Without samples, the starter has one blank frame. Existing root-level entries still work and `init` preserves their layout. The initializer offers recommended setup or files only, and asks about samples. Git uses the user's configured identity for the initial commit.
- Each successful export saves its settings, dimensions, timestamp, workspace fingerprint, and image checksum in a companion `.designkit.json` file. Studio and `designkit export-status` read this metadata. The fingerprint covers local project files, including CSS, assets, and lockfiles, and excludes the configured outputs, Git internals, and installed dependencies. An unrelated edit can mark other frames stale, and environment or time-dependent rendering is outside the check. This is a freshness signal. Automatic skipping would need a reliable list of all render inputs for each frame. [Node crypto API](https://nodejs.org/api/crypto.html#cryptocreatehashalgorithm-options)
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (46 tests). Packed both npm packages and used `npm create --offline @sashaangelm/designkit` in an interactive terminal to choose files only with samples. Verified recommended setup in a second fresh workspace with npm, Chromium, and an initial Git commit. The packed sample passed typecheck and exported a 2160 × 2160 PNG, which was visually inspected. `export-status` reported `unchanged`, then `stale` after a CSS edit, then `unchanged` after an explicit overwrite.

## Incremental exports

- The workspace now keeps one manifest at `.designkit-cache/exports.json`. Re-exporting a previously recorded image migrates its legacy sidecar. The cache and output folders are excluded from fingerprinting and Studio reloads.
- The CLI and Studio reuse an image when its workspace fingerprint, effective preset, and image checksum match. Missing and stale tracked files are rendered. `--force` bypasses reuse and permits replacing an untracked regular file. `--overwrite` remains a CLI alias for existing scripts. Each successful output reports `rendered` or `cached`.
- A repeat request can reuse its saved export plan without launching Chromium. New requests may still need Chromium for discovery. Local input changes can invalidate multiple frames because the fingerprint covers the whole workspace. Use `--force` for time-dependent artwork or other inputs outside the fingerprint. Concurrent manifest writes merge under a short filesystem lock, and the image checksum detects inconsistent image and manifest pairs. [Node filesystem API](https://nodejs.org/api/fs.html)
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (48 tests). Tests covered mixed cached and rendered batches, changed image bytes, concurrent manifest writes, legacy migration, and Studio results. A real 2160 × 2160 export returned `rendered`, then `cached` with Chromium unavailable, then `rendered` after a source edit and again with `--force`. Visually inspected the updated PNG and confirmed the workspace contained one manifest.

## Floating Studio sidebars

- The desktop canvas extends behind two inset, translucent panels with backdrop blur. The left panel lists the current page's frames and supports selecting nested frames without leaving the canvas. The inspector is shown while a frame is selected. On narrow screens, both panels sit in the lower corners so fitted artwork and the zoom controls have space above them. [CSS backdrop filter](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter)
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (48 tests). Studio tests covered frame and nested-frame selection, inspector dismissal, desktop panel insets and blur, narrow-width fit, and real Studio export. Inspected desktop and mobile previews and a 2160 × 2160 CLI export.

## Studio export scope

- The header exports the current view using configured presets and reports rendered and reused images. The inspector exports the selected frame with its chosen settings, and the adjacent copy button copies the corresponding CLI command. The inspector combines export results and freshness into one row per output. Project entry paths remain available in diagnostics and CLI metadata.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (48 tests). Browser tests covered all four header scopes, valid and invalid export requests, copied commands, and single-line output paths. Visually inspected a 2160 × 2160 PNG from a page export.

## Studio frame selection and wordmark

- Frame labels and artwork select frames on the Page canvas. Shift, Ctrl, or Command adds or removes a frame, including entries in the Frames panel. The current Page URL records the selection. The inspector exports the selected group through the same pipeline as repeated CLI `--frame` arguments and copies that command. The zoom percentage opens presets and a fit action for the current selection.
- The header uses the cursor and spark geometry from the supplied Studio logo, with light foreground colors for the dark header and locally packaged Space Grotesk 300 and 700 fonts. The font license is included in the package notices.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (49 tests). The Studio test covered loading both wordmark fonts, additive mouse and keyboard selection, selection after a reload, copied CLI arguments, exporting only the selected frames, and resetting to 100%. A real repeat-`--frame` CLI command produced 2160 × 2160 and 2400 × 1260 images. Visually inspected the first image and the updated wordmark in Chromium.

## Studio frame focus and breadcrumbs

- Selecting a single frame on the Page canvas eases the camera to the frame's fitted position and zoom. Modified clicks keep the current camera for multi-selection. Reduced-motion mode fits instantly, and manual pan or zoom interrupts the animation. Double-clicking a Frames sidebar entry opens its focused view.
- The header uses borderless breadcrumbs with slash separators and inset dropdown buttons. The smaller gray Studio label and added gap separate the wordmark from navigation.
- On macOS arm64, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm test` passed (49 tests). Browser tests verified the animation, reduced motion, multi-selection, sidebar double-click, and breadcrumb geometry. Inspected the header in Chromium and a 2160 × 2160 CLI export.

## Page opening layout and selector copy

- Page view centers the frame group at 100% when it fits in the available canvas. Larger groups retain the top-left fit. The inspector copies the full selector for a single selected frame.
- On macOS arm64, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm test` passed (50 tests). Chromium tests covered a small single frame, a fitting group, an oversized group, and the copied selector. The sample-based export and discovery assertions accommodate the extra newsletter frame in the local example. Visually inspected a 2160 × 2160 CLI export.

## npm 0.2.0 release preparation

- Both packages use version 0.2.0. The packed initializer and generated project pin the SDK at 0.2.0. The public registry listed SDK 0.1.0 and initializer 0.1.1 as their latest versions during preparation. Publish the SDK first so the initializer's dependency resolves. [pnpm workspace packages](https://pnpm.io/workspaces#publishing-workspace-packages)
- On macOS arm64, the frozen install, build, lint, typecheck, and all 50 tests passed. Both archives passed `npm publish --dry-run --access public`. The packed initializer created blank and sample projects. The packed sample passed setup, typecheck, list, and check. Inspected its 2160 × 2160 PNG, verified the repeat export was cached, and opened the packaged Studio in Chromium with its bundled font. Hosted platform verification and publication remain pending.
- Published both packages at 0.2.0 on November 29, 2026. Verified that npm's `latest` tags point to 0.2.0 and both public archives match the local release archives byte for byte. A fresh `npm create @sashaangelm/designkit@0.2.0 sample -- --yes --include-samples` from the public registry installed dependencies, ran Chromium setup, and made the initial Git commit. The project passed typecheck, exported a 2160 × 2160 PNG, and reused it on a second export.

## Default image directory

- New starters and the bundled example set `output: "output"` to match the existing fallback. The generated Git ignore file excludes `output/`. Workspaces that explicitly set `output: "outputs"` continue exporting there.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed on macOS (52 tests). The built initializer created a fresh sample workspace, and the built CLI ran `export --frame field-notes/social/launch --scale 2 --json` there. The resulting `output/field-notes/social/launch@2x.png` was verified at 2160 × 2160 and visually inspected.

## Renderer identity, watch exports, and Studio source locations

- Export fingerprints include the running build's JavaScript files and package manifest. This covers a CLI built outside the design repository, even when its package version stays the same. Older fingerprint records become stale and refresh on the next export. The running process calculates its renderer identity once, so restart watch mode or Studio after rebuilding the CLI.
- `export --watch` runs the existing exporter at startup and after a 150 ms quiet period. Runs are serialized, generated outputs and the cache are ignored, and a failed render leaves the watcher running. Watch mode emits one JSON line per result with `--json`. Ctrl+C waits for an active run to finish. It keeps the initial project config for the session. Chokidar 5.0.0 and readdirp 5.1.1 are MIT-licensed and compatible with the existing Node minimum. [Chokidar API](https://github.com/paulmillr/chokidar) · [Playwright browser launch options](https://playwright.dev/docs/api/class-browsertype#browser-type-launch)
- Studio reads declaration locations from the React development JSX runtime for workspace artboards and nested frames. The inspector shows a project-relative file, line, and column, with a VS Code link and a copy button. Frame calls without JSX source metadata have no location. [Vite plugin API](https://vite.dev/guide/api-plugin) · [VS Code file links](https://code.visualstudio.com/docs/configure/command-line#_opening-vs-code-with-urls)
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, the frozen install, build, typecheck, lint, and all 52 tests passed. CLI tests covered reuse across identical renderer builds, invalidation after a renderer edit, recovery from a broken save, and Ctrl+C during a Chromium capture. Studio tests verified links for imported artboard and nested declarations, copied locations, and export parity. Ran a real 2× PNG export, inspected the 2160 × 2160 image, and verified the repeat export was cached. A local `pnpm pack` included both new runtime modules and the license notices. These checks were local to macOS.

## Frame declarations, cache exclusions, and sample projects

- CLI and Studio use the same React development JSX metadata for frame declarations. JSON reports add an optional project-relative file, line, and column without changing the report version. Frame diagnostics fall back to the configured entry when declaration metadata is unavailable. Studio uses the documented VS Code URL format for its **Open in editor** action and offers a copy action for other editors. [VS Code file links](https://code.visualstudio.com/docs/configure/command-line#opening-vs-code-with-urls)
- Existing projects keep the conservative workspace fingerprint by default. `cacheIgnore` accepts explicit file paths for inputs the author knows are unrelated. The starter excludes its root README and agent instructions. Inferred per-frame dependencies would need to account for dynamic imports, CSS assets, and files read by configuration. An explicit exclusion avoids guessing which files can affect the render. CLI help now describes the existing overwrite behavior of `--force`.
- Sample-enabled starters include Field Notes, Signal Room, and Switchback. Across six pages, 14 artboards demonstrate shared issue, event, and trail data plus reusable nested frames. Field Notes uses the same badge component directly on a page and inside campaign artboards. The compact repository example remains the visual regression fixture.
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 58 tests passed. Packed both packages, installed them outside the workspace, and ran the initializer with samples, browser setup, project typecheck, and CLI check. The sample exported all 14 artboards. After a README edit, all 14 exports were reused. A separate 2× PNG measured 2160 × 2160. Inspected exports from all six sample pages.

## Existing workspace migrations

- `designkit migrate` previews the changes for one workspace. `--apply` writes them separately from the package manager's dependency update. Each migration matches the files it understands, so projects can skip releases and already-applied changes need no separate version marker.
- The first migration recognizes the 0.2.0 starter config and changes its export directory to `output/`. It replaces the config atomically and preserves exported images. Customized configs and source layout changes use the [manual upgrade guidance](SDK.md#upgrade-an-existing-workspace).
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (63 tests). A workspace with the tagged 0.2.0 config exported to `outputs/`, then passed `migrate --dry-run`, `migrate --apply`, and `check`. Export after migration wrote a 2160 × 2160 PNG to `output/` and the old PNG was byte-for-byte unchanged. A second apply reported zero changes. Installed the local `pnpm pack` tarball offline with npm in a separate workspace, previewed and applied the migration, and visually inspected a 2160 × 2160 Field Notes export from the installed CLI. Windows and Linux were outside this verification run.

## Tailwind CSS and shadcn/ui in Studio

- The package build compiles Tailwind CSS 4.3.5 into the Studio stylesheet. Source detection covers Studio files, and the build omits Tailwind's Preflight reset to preserve existing shell styles. The shell loads the compiled CSS in its own document. Artwork previews and exports continue to share the frame render route. The Tailwind CLI uses Parcel Watcher's prebuilt binaries with its install script disabled.
- Studio adapts shadcn/ui's Button, Native Select, and Tooltip for export and inspector controls. It keeps native format and scale selects and uses Radix UI Tooltip 1.4.1 for keyboard and pointer interaction. The canvas and layout still use the existing CSS.
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (63 tests). Studio tests cover compiled styles, iframe isolation, Escape dismissal, and clipboard feedback. Installed the local `pnpm pack` tarball in a separate workspace, opened Studio in Chromium without Tailwind installed, and ran `designkit export --frame field-notes/social/launch --scale 2 --json`. Visually checked the Studio inspector and the 2160 × 2160 PNG.

## Studio migration completion

- Studio’s header, canvas toolbar, Frames panel, inspector, overview, and canvas now use Tailwind utilities. The stylesheet contains the theme, base styles, font faces, and custom utilities for the wordmark geometry, canvas grids, and inverse scaling on artboard labels. Pan, zoom, frame placement, and clipping remain computed by the existing React code.
- The breadcrumb switchers and zoom control use a shared shadcn/ui Popover backed by Radix UI Popover 1.3.1. Popovers render in place to preserve navigation scope and tab order. Focus stays on the trigger when the popover opens, moves into the options on Tab, and returns to the trigger on Escape. Narrow layouts use viewport collision handling for popup placement. [shadcn/ui Popover](https://ui.shadcn.com/docs/components/radix/popover) · [Radix Popover](https://www.radix-ui.com/primitives/docs/components/popover)
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (63 tests). The Studio suite checks popup bounds on a 390 px viewport, keyboard traversal and focus return, canvas behavior, and byte-for-byte Studio and headless export parity. Installed the `pnpm pack` tarball in a separate project, visually checked Studio in Chromium at desktop and mobile widths, and inspected the 2160 × 2160 PNG from `designkit export --frame field-notes/social/launch --scale 2 --json`.

## Studio comments and agent handoff

- Studio may save annotation metadata under `.designkit/comments/`. Each tracked JSON file contains a stable comment ID, a revision, text, status, and an anchor. Frame anchors use the canonical selector and frame-relative CSS pixels with dimensions at capture. Page anchors use unscaled canvas coordinates. This gives collaborators independent Git files for different comments while design source remains under the existing authoring workflow.
- The overlay uses Studio's existing coordinate transform and identifies nested frames through the rendered iframe when supported bounds are available. Comments stay outside the shared render route, export fingerprint, and source watchers. Studio guards local comment requests with the same origin and session token as exports. Atomic writes and revision checks protect concurrent Studio saves.
- Agents can read all workspace comments with `designkit comments list --json`. Studio copies a brief for one comment or all open comments on the current page. The user starts their agent session and reviews and resolves the requested edits.
- The first slice used clipboard handoff and loaded comments when the panel opened. Direct launch, reattachment, disk refresh, and cache migration landed in the next slice.
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (65 tests). Chromium tests exercised pin placement under zoom, panning, reload, resolution, clipboard handoff, request validation, concurrent edits, and export reuse. A forced re-export after comment edits produced a byte-for-byte match. Ran `designkit export --frame field-notes/social/launch --scale 2 --json` in a temporary project and inspected the 2160 × 2160 PNG.

## Local agent launch, pin moves, and export-cache migration

- Studio confirms the saved comments before launching a user-configured executable from `~/.designkit/agent.json`. It uses the workspace as the working directory and passes a temporary brief path as a positional argument. The launcher chooses how to open the interactive agent and inherits the terminal when available. Studio adds no agent-provider dependency or account integration.
- An explicit pin move keeps the existing comment ID, message, and status. The open panel checks the comment files every two seconds. A changed revision preserves the draft until the user loads the latest version, and the server rejects stale writes or launch requests. The panel exposes comments whose original page disappeared.
- New export records go to `.designkit/cache/exports.json`. Export still reads the former manifest when the new one is absent. The migration copies metadata, adds a narrowly scoped Git ignore rule, and keeps the old manifest and existing exports. Both cache paths and the comment folder are excluded from artwork freshness calculations and export watchers.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 67 tests passed. The Studio test launched a real local test process with two selected comments, checked its working directory and brief, and verified temporary-file cleanup. It also covered disk refresh with an unsaved draft and reattachment from a removed page. A temporary project passed `export-status` against its legacy manifest, previewed and applied the migration, rendered a 2160 × 2160 PNG, and reused it on a repeat export. Inspected the rendered sample.

## Studio threads and replies

- Each pin owns a thread with an opening user comment, a conversation, and one open or resolved status. Studio posts replies as **User**. The headless `designkit threads reply` command posts as **Agent**. Those labels record the entry point. A reply leaves status and pin position intact.
- The thread record and individual replies are stored under `.designkit/threads/<id>/`. Independent reply files allow concurrent appends and reduce Git conflicts. Studio preserves a local reply draft during disk refresh, and agent handoffs include the whole conversation and the reply command. A conversation revision prevents a confirmed launch from silently picking up changes made after selection.
- Legacy pins are read as one-message threads and copied to the new layout on their first edit or reply. Existing IDs, anchors, and status stay intact. Repositories with zero pins create no annotation files until the first thread is started. Both annotation directories are excluded from export fingerprints and watchers.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, and `pnpm lint` passed. The full `pnpm test` rerun passed all 68 tests after the existing zoom focus test failed once and passed on its own. The thread tests covered concurrent replies on a legacy pin, live CLI replies, author labels, preservation of a Studio reply draft, and conversation history in the launcher brief. A real 2160 × 2160 PNG was visually inspected. A repeat export reused the image after a CLI reply promoted a legacy pin.

## Thread files and canvas conversations

- Each thread now stores its opening comment and replies in `.designkit/threads/<id>/thread.json`. This consolidates edits to a conversation and keeps unrelated threads in separate Git files. People editing the same thread on different Git branches may need to merge that thread file. A per-thread lock serializes CLI and Studio writes from the same checkout. Legacy pins and split replies are read and folded into the thread on its next write. Their original files stay on disk, and the consolidated thread takes precedence.
- Studio shows open and closed threads beside Frames, with Closed collapsed on entry. Opening a thread pans to the pin and positions the conversation in the available canvas space. Pins support direct drag and drop, and **Move pin** also works for missing anchors. The user can edit and delete the opening comment and replies. An empty thread retains its pin, status, and reply form. These interactions write annotation metadata only.
- On macOS arm64, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and all 69 tests passed on the final run. The existing zoom-menu focus test failed on the prior full run and passed on the final run. Chromium covered sidebar grouping, pin focus and dragging, popup bounds and replies at 390 px, comment edits and deletion, and CLI replies. Visually inspected the desktop and narrow Studio layouts and the 2160 × 2160 PNG from `designkit export --frame field-notes/social/launch --scale 2 --json`. A repeat export reused the PNG after a CLI reply. [Pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture) · [ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver)

## Studio thread design

- The Studio design frames in `my-designs` guide the numbered pins, selected sidebar row, empty state, and 288 px conversation popup. The UI uses the stored **User** and **Agent** labels for authors and their initials for avatars.
- Thread and comment actions sit behind dedicated buttons. **Select threads** shows checkboxes for copying or running multiple threads. The sidebar still pans to a selected pin, while opening a pin directly keeps the current canvas view. On narrow screens, Frames and the comment list scroll independently so the Threads heading and reply controls remain accessible.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 69 tests passed on the final run. The existing zoom-menu focus test failed on an earlier run. Chromium covered the empty state, numbered pins, focus return, dragging, narrow popup bounds, replies, and batch selection. Visually checked the Brand page from a temporary copy of `my-designs` at desktop and 390 px widths. Ran `designkit export --frame field-notes/social/launch --scale 2 --json` in a temporary workspace, inspected the 2160 × 2160 PNG, and verified reuse on repeat export.

## Thread sidebar and canvas navigation

- The sidebar owns thread visibility and keeps open and resolved groups collapsible. Group collapse hides its canvas pins. Focused artboards show their own threads, and a focused nested frame also shows pins from the same artboard that fall inside its crop. Pin numbers use the page's thread order across views and filters.
- Frame threads use the existing fit animation with the current panel layout. Page threads pan at the current zoom. Clicking the page breadcrumb clears frame selection and applies the same fit as entering the page. Clicks outside the popup dismiss it and let the underlying control handle the click.
- Whole-thread deletion asks for confirmation and checks both revisions under the existing thread lock. A deletion marker replaces the current record and suppresses fallback to legacy copies. Use a CLI and Studio that understand deletion markers when sharing a repository containing them.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 70 tests passed. Chromium checked outside dismissal, page reset, animated frame fitting, focused filtering, and thread deletion. Ran `designkit export --frame designkit/studio/canvas-open-thread --json` from a temporary copy of `my-designs` and inspected the 1440 × 900 PNG alongside desktop and 390 px Studio screenshots.

## Flat thread files

- Studio and the CLI store each thread and its replies in `.designkit/threads/<thread-id>.json`. The flat path keeps one Git file per conversation and removes the directory that held split replies. The per-thread lock still serializes edits in a checkout. Deleting a thread removes the JSON file. Older layouts are ignored and their files stay on disk.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 71 tests from `pnpm test` passed. In a temporary workspace, `designkit threads reply` wrote to the flat file and `designkit threads list --json` returned the reply. Ran `designkit export --frame field-notes/social/launch --scale 2 --json`, inspected the 2160 × 2160 PNG, and verified a repeat export reused it after another CLI reply.

## npm 0.3.0 release preparation

- Both packages use 0.3.0 for the new Studio threads, export watch mode, and workspace migration. The CLI reports 0.3.0, and the packed initializer and starter pin the SDK to 0.3.0. The public registry listed 0.2.0 as latest for both names and had neither 0.3.0 version.
- On macOS arm64 with Node 26.12.0, npm 11.20.0, and pnpm 12.14.0, a clean source copy passed `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and all 71 tests from `pnpm test`. Both archives passed `npm publish --dry-run --access public`. The packed initializer created blank and sample starters outside the workspace. The packed sample passed install, setup, typecheck, list, and check. Inspected its 2160 × 2160 PNG and verified a repeat export reused it.
- The release branch allows sandbox namespaces only for the pinned Playwright Chromium executable on Ubuntu runners. Windows tests handle CRLF starter files and read image bytes before decoding so test cleanup can remove the images. The Studio tests use keyboard activation for the focus check and use the sidebar-assigned pin number across views. All six combinations of Linux, macOS, and Windows with Node 22 and 24 passed the suite and the packed starter smoke test. The CI and test changes have no effect on either archive. [Release CI run](https://github.com/SASHAANGELM/designkit/actions/runs/46320431637)
- Published the SDK first and then the initializer at 0.3.0 on November 30, 2026. Both npm `latest` tags point to 0.3.0, and both registry integrity values match the verified archives. A fresh `npm create @sashaangelm/designkit@0.3.0 public-starter -- --yes --include-samples` passed typecheck and exported a 2160 × 2160 PNG. The next export reused the image. An existing starter from 0.2.0 also passed `migrate --json` and `migrate --apply --json` after installing the public SDK, then exported to `output/`.

## Canvas transitions and thread drafts

- Studio uses the frame and thread transition for page navigation, fitting, zoom controls, and keyboard panning. The initial fit is immediate. Dragging and wheel gestures track input directly, and reduced motion makes transitions immediate.
- Outside clicks keep a thread popup open while a new comment, reply, or edit has unsaved text. Clearing a new draft or restoring an edit to its saved text makes outside dismissal available again.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 71 tests from `pnpm test` passed. Chromium verified that the page breadcrumb animates the fit and that outside clicks preserve drafts. Ran `designkit export --frame field-notes/social/launch --scale 2 --json` in a temporary workspace, inspected the 2160 × 2160 PNG, and verified reuse on the second export.

## Copied thread prompts

- Studio chooses singular or plural wording by the number of copied threads. The prompt includes the existing frame or page anchor context and prints the opening comment and replies in conversation order with their author and stored ISO creation timestamp. Page pins keep their page-relative coordinates and nearby frame context.
- On macOS, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 71 tests from `pnpm test` passed. Chromium checked the single-thread, open-thread, and selected-thread clipboard actions. Ran `designkit export --frame field-notes/social/launch --frame studio/announcements/banner --scale 2 --force --json` in a temporary workspace and inspected both PNGs.

## Studio sidebar and inspector

- Frames and Threads have independent section toggles. Collapsing Threads hides pins, closes the popup, and cancels pin placement while retaining the Open and Resolved group states. The existing protection for unsaved comments keeps Threads open until the text is saved or cleared.
- Focused view lists the current artboard's nested frames when available. The inspector uses the selected frame name as the heading, with Open frame beside it in Page view and Open in editor beside Copy source location.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 71 tests from `pnpm test` passed. Chromium covered keyboard toggles, pin visibility, placement cancellation, draft protection, nested-frame navigation, and inspector action placement.
- Exported all three Studio references from a temporary copy of `my-designs` with `designkit export --frame designkit/studio/canvas --frame designkit/studio/focused-frame --frame designkit/studio/canvas-pins --json`. Inspected the three 1440 × 900 PNGs alongside Chromium screenshots of the updated app, including the collapsed Threads state. Ran `designkit export --frame field-notes/social/launch --scale 2 --json` in a temporary example workspace and inspected the 2160 × 2160 PNG.

## npm 0.3.1 release

- Release commit `e98f8ba` updates both packages, the CLI version, and the starter SDK pin to 0.3.1. Built the release archives from a fresh copy of the committed source to exclude leftover compiler output.
- Ran `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` locally. All 71 tests passed. Both archives passed `npm publish --dry-run --access public`, and a fresh starter installed from the archives passed setup, typecheck, list, check, and a 2160 × 2160 PNG export. Inspected the exported PNG. Hosted CI passed on Linux, macOS, and Windows with Node 22 and 24, including the packed starter smoke test. [Release CI run](https://github.com/SASHAANGELM/designkit/actions/runs/46418522615)
- Published the SDK first and the initializer second on November 30, 2026. Both npm `latest` tags point to 0.3.1 and the registry integrity values match the checked archives. A fresh project created with `npm create --yes @sashaangelm/designkit@0.3.1 my-designs -- --yes --include-samples` completed setup, passed typecheck, and exported a 2160 × 2160 PNG. A repeat export reused the image.

## Frame variants and Studio keyboard navigation

- Canvas navigation uses artboard centers and display order to break distance ties. Frames and Threads use visible row order, and pins use their on-screen positions. Canvas fitting still uses the shared transition. Chromium tests cover explicit positions, canvas edges, collapsed rows, picker navigation, pin and row focus return, and native text editing in a reply.
- A top-level frame can declare its history with `<Variant>`. Registry discovery reads graph metadata and declarations through the existing JSX source transform. The render route mounts the requested variant, and `check` exercises every variant. Exact artboard exports use `frame@variant/@frame.png` and exact nested exports use `frame@variant/nested.png`. This keeps a variant named `2x` separate from an active 2× export. The plan and cache record the resolved variant ID. [React children traversal](https://react.dev/reference/react/Children) · [Playwright screenshot API](https://playwright.dev/docs/api/class-page#page-screenshot)
- Used the source and exported frames from `my-designs` → `designkit/studio-variants` to build the Studio cards, side-by-side comparison panes, variant badges, reattachment controls, and search dialog. Thread feedback uses the existing canvas conversation popup. History thumbnails and comparison panes show live renders. Inspection preserves the source's active pointer. Nested frames use their enclosing artboard's history. [HTML dialog API](https://html.spec.whatwg.org/multipage/interactive-elements.html#dom-dialog-showmodal)
- New pins on variant artwork store the exact selector in the existing thread anchor. Old unqualified selectors follow the active artwork. Removed variants move their threads into **Unattached**. Copied briefs and local agent launches use the pinned selector, coordinates, available declaration, and inspection command. The starter starts with an original variant and includes instructions for branching and preserving artwork.
- Workspace search indexes artboards and their variants across projects and pages. Export preflight shares selection, destination, path validation, and cache checks with export. Its report lists render, reuse, and blocked decisions. The preflight test compares planned and actual fractional-scale nested dimensions, exercises naming collisions and blocked output paths, and verifies that the workspace and existing cache remain unchanged.
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 77 tests across 9 files passed. Chromium covered history navigation, direct links, comparison, exact-variant feedback, reattachment after deletion, and cross-project and cross-page search. Inspected Studio captures at 1440 × 900 and checked comparison and search again at 390 px.
- In a temporary copy of `my-designs`, exported all nine 1440 × 900 reference frames with `designkit export --page designkit/studio-variants --json`. Ran `designkit export --frame designkit/brand/logo --frame designkit/brand/logo@v-a19c --frame designkit/brand/logo@v-c7e4 --frame designkit/brand/logo@v-f3b1/mark --json` against a three-variant logo history authored in that copy. Verified the initial dry run planned four renders, the real export matched the destinations and sizes, and a second dry run planned four reuses. Inspected the logo branch PNGs and a separate legacy 2160 × 2160 PNG from `designkit export --frame field-notes/social/launch --scale 2 --json`.

## npm release command

- `pnpm release:npm` builds a temporary copy of the tracked working tree and dry-runs both npm uploads. This keeps stale compiler output out of the archives and allows tracked version edits before committing. `pnpm release:npm --publish` verifies the registry's SDK integrity before uploading the initializer. A retry skips an existing version only when its integrity matches the archive.
- On macOS, the `0.4.0` dry run passed the frozen install, build, typecheck, lint, and all 77 tests. Both npm publish dry runs passed. The installed archives scaffolded a sample workspace, passed its typecheck and design check, and produced an inspected 2160 × 2160 PNG. A mock registry exercised SDK-first publication, matching-archive retries, mismatched versions, and lookup failures.
- Simplified the release command to use the installed workspace dependencies and rebuild the two generated `dist` directories. The command packs the current checkout, including local source changes, and leaves test and browser setup to CI or the separate packed-release walkthrough. The default command ends after packing because npm 11.20.0 rejects publish dry runs for an already-published version. `--resume` can publish the original archives after review or continue a partial release without another build.
- On macOS, `sh -n scripts/publish-npm.sh`, `pnpm release:npm`, `pnpm typecheck`, `pnpm lint`, and all 81 tests from `pnpm test` passed. The first suite run overlapped a clean rebuild and encountered missing compiled files. The rerun after the build passed. Both 0.4.0 archive digests matched npm. The packed initializer created a fresh workspace, which passed `npm install --offline` with the SDK tarball, `npm run setup`, `npm run typecheck`, and `npm run check`. Inspected the 2160 × 2160 PNG from `npm run export -- --frame field-notes/social/launch --scale 2`. Publication and recovery were tested with a mocked npm CLI.
- Split the release workflow into `pnpm release:prepare` and `pnpm release:publish <packs-directory>`. Preparation runs the checks and produces a fresh pair of archives. Publication checks each exact version on npm, skips existing versions, and validates the prepared archives for any missing versions before submitting uploads in dependency order. Rerunning publication with the same directory also handles an accepted upload that is still pending.
- On macOS, `pnpm release:prepare` passed lint, build, typecheck, Chromium setup, all 82 tests, and packaging. Installed both prepared tarballs using the npm cache, created a sample starter, ran its typecheck and design check, and inspected its 2160 × 2160 export. The publish command queried npm through a read-only wrapper and skipped both existing 0.4.0 versions. Mock tests exercised uploads, pending retries, partial releases, invalid archives, and registry failures.
- Preparation now saves both tarballs in the checkout's ignored, versioned release directory. `pnpm release:publish` finds them automatically and prints package names and retry commands without archive paths. On macOS, `pnpm release:prepare` passed all 83 tests and packed both packages. The no-argument publish command skipped both 0.4.0 versions using read-only npm lookups. Installed the prepared tarballs offline, ran the starter design check, and inspected the 2160 × 2160 export.

## Standalone Studio plan

- Standalone Studio is a post-MVP follow-up. One window hosts the existing Studio view, with a persistent local repository picker and a worker for the active folder. This replaces the earlier proposal to open a separate window and keep a worker for each open folder. Returning to a repository starts its Studio with the current files on disk. [Desktop plan](DESKTOP.md)
- The first local package targets macOS arm64. Bundled runtime and export browser behavior have a packaged smoke-test gate before the repository picker is built. Public distribution and additional platform claims each have their own verification gate. [Packaged runtime task in Linear](https://linear.app/plutform/issue/PL-96/d0-prove-the-packaged-runtime)

## Frame relationships in Studio

- The optional `Page.relationships` prop carries local frame IDs through catalog discovery. Validation reports malformed or unresolved links against the page declaration. Studio draws valid links and keeps the artboards available. The connector layer uses standard SVG in the Studio shell. Artboard previews and exports still use the shared render route.
- Grid honors authored frame coordinates. Flow derives columns from directed links, groups siblings, and routes return links outside the artboards. Studio remembers each page’s Grid choice in the current browser tab. Selecting a frame from the fitted overview makes room for the inspector while keeping the graph visible.
- Page pins use layout-specific coordinates. An optional `layout: "flow"` field preserves the coordinate system for new Flow pins. Existing page pins still open in Grid. Older releases skip the newer Flow page-pin records because their thread schema rejects additional fields. Frame pins use artboard coordinates in both layouts. [Frame relationships plan](FRAME_RELATIONSHIPS.md)
- On macOS arm64 with Node 26.12.0, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 87 tests from `pnpm test` passed. The first full test run hit the default five-second timeout for the new two-command CLI test under parallel load. The final run used a 30-second timeout for that test. Verified the flow and inspector at 1440 px and 390 px. Exported `northstar/product/dashboard` through Studio and `designkit export --frame northstar/product/dashboard --force --json`, confirmed byte-for-byte parity, and visually inspected the 560 × 280 PNG.

## npm 0.5.0 release preparation

- Bumped the SDK, initializer, CLI, and starter SDK pin to 0.5.0 for frame relationships. The npm registry listed 0.4.0 as latest and returned 404 for 0.5.0 for both package names during preparation.
- On macOS arm64, `pnpm install --frozen-lockfile` and `pnpm release:prepare` passed. Preparation ran lint, a clean build, typecheck, Chromium setup, and all 87 tests. Installed both tarballs offline and used the packed initializer to create a fresh workspace. The starter passed typecheck and design validation and exported an inspected 2160 × 2160 PNG. The packed CLI also discovered all six Northstar relationships in `list --json`, passed `check`, and exported an inspected 560 × 280 dashboard PNG.

## Unified Studio frame canvas

- Fit the full page on entry in Flow and Grid. In either layout, a single artboard click fits the frame with the shared camera transition. A double-click opens Frame view and keeps the first click's target as the artboard moves.
- Frame view fits the complete variant graph, including single-variant frames. Graph placement, previews, connectors, and thread pins use the artboards' native dimensions. Selecting an exact variant moves the same camera and opens the inspector. Exact links and nested selectors remain valid. The side-by-side comparison retains its own linked zoom.
- Docked the sidebars between the header and footer. Narrow workspaces move the sidebars below the canvas. The footer includes the zoom and fit controls. Updated the Studio, Studio Variants, and Studio Relationships reference frames in the sibling `my-designs` workspace.
- On macOS arm64, ran `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` successfully. All 87 tests passed, including Chromium coverage for Flow and Grid clicks, animated double-click navigation, one and multiple variants, portrait aspect ratio, direct links, inspection, comparisons, and exact-variant pins.
- Ran `npm run typecheck` in `my-designs` and `designkit check --json` with the built CLI in a temporary copy. Exported both exact `mmmacaron_cv/macarons/flavor-poster` variants and verified 1080 × 1440 PNG dimensions. Exported all nine Studio Variants frames, both Studio Relationships frames, and the Studio page and focused-frame references at 1440 × 900. Inspected the portrait export, reference PNGs, and Chromium screenshots of the portrait overview and inspector at desktop and mobile sizes.

## npm 0.6.0 release preparation

- Bumped the SDK, initializer, CLI, and starter SDK pin to 0.6.0 for the unified Studio canvas. npm listed 0.5.0 as latest and returned 404 for both exact 0.6.0 versions. The `my-designs` reference workspace still pins the published 0.5.0 SDK.
- On macOS arm64, `pnpm install --frozen-lockfile` and `pnpm release:prepare` passed. The release script ran lint, a clean build, typecheck, Chromium setup, and all 87 tests. Verified the manifests in both archives and ran `npm publish --dry-run --access public` for each archive.
- Installed both tarballs in a temporary directory and ran the packed initializer with samples. The generated workspace passed setup, typecheck, list, and check. Exported `field-notes/social/launch` at 2×, confirmed the 2160 × 2160 dimensions, and inspected the PNG.

## Tag-triggered npm releases

- The publish workflow runs on pushes of stable version tags. It updates both package manifests and the starter SDK pin in the runner checkout. The CLI reads its own package version. The existing release scripts verify and pack the workspace, then publish the SDK before the initializer. The GitHub-hosted macOS runner uses the same Chromium setup as local release preparation.
- `actionlint` 1.7.12 validated the workflow. In a temporary checkout, ran `node scripts/set-release-version.mjs v9.8.7`, `pnpm install --frozen-lockfile --offline`, and `pnpm release:prepare`. All 88 tests passed. Both archives contained the tag version and the expected SDK pins. A starter scaffolded from those archives passed setup, typecheck, list, and check. Its CLI reported 9.8.7, and its 2160 × 2160 PNG export was visually inspected.
- Live OIDC verification requires a trusted publisher for each npm package and the push of a new release tag. The existing `v0.6.0` tag points to a commit that predates the publish workflow.

## Hosted test stability

- Run Vitest with one worker in matrix verification and tag release preparation. The CLI, export, and Studio files each start Chromium, so running them together can exhaust the time budget on hosted runners. Give the four integration tests that hit the 30-second limit a 60-second budget for their sequences of renders or CLI calls. Keep the browser and CLI operation timeouts in place. [Matrix run](https://github.com/SASHAANGELM/designkit/actions/runs/48143722067) · [Release run](https://github.com/SASHAANGELM/designkit/actions/runs/48145088160)
- Wait for the nested frame to appear in the Studio sidebar before testing pin placement. The iframe can display the artwork before Studio receives its nested-frame bounds. [Windows assertion](https://github.com/SASHAANGELM/designkit/actions/runs/48145087944/job/147756784472)
- Pin the MIT-licensed `pnpm/action-setup` to v6.1.0 by commit in both workflows. It runs on Node.js 24 and supports the workspace's locked pnpm 12.14.0. [Action release](https://github.com/pnpm/action-setup/releases/tag/v6.1.0)
- On macOS arm64, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `actionlint` passed. `VITEST_MAX_WORKERS=1 pnpm test` passed all 88 tests on Node 22.23.5 and 24.23.0. Exported `field-notes/social/launch` at 2× with the built CLI and inspected the 2160 × 2160 PNG. The hosted matrix still needs to run with these changes.

## Fast checks on pushes and pull requests

- Use one Ubuntu job with Node 22 for the frozen install, lint, and `pnpm test:unit`. The unit command selects source-level tests that run without a build or Chromium. This replaces the six-job browser and packed-install matrix. Tag releases still build, typecheck, install Chromium, and run the full suite during `pnpm release:prepare`. The packed-install smoke test is available through the [local release walkthrough](RELEASE.md#try-the-packed-release).
- On macOS arm64, a clean source copy passed `pnpm install --frozen-lockfile`, `pnpm lint`, and `pnpm test:unit` on Node 22.23.5. All 38 unit tests passed in 0.75 seconds. In the working checkout, `pnpm build`, `pnpm typecheck`, all 88 tests from `pnpm test`, and `actionlint` passed. Exported `field-notes/social/launch` at 2× with the built CLI and inspected the 2160 × 2160 PNG. The updated workflow awaits its first hosted run.

## Async artwork, Studio preflight, and targeted checks

- The shared render route waits for components that call `useRenderReady(false)` before final asset checks and nested measurements. Layout effect cleanup releases a blocker when the component commits ready artwork or unmounts. A 10-second limit on custom readiness leaves time for a selector-specific diagnostic before the existing browser deadline. [React layout effects](https://react.dev/reference/react/useLayoutEffect)
- Studio asks for confirmation after previewing the export using the existing origin- and token-checked endpoint. Preview has no output, cache, or folder-reveal side effects. Confirming runs export against the current workspace, which can change after preview. A partially blocked plan can export its available files. [HTML modal dialog](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog)
- `check --frame` reuses export selectors for active, exact-variant, and nested artwork. It still discovers the workspace catalog and surfaces its definition errors. Omitting the selector preserves full variant validation.
- On macOS arm64 with Node 26.12.0 and pnpm 12.14.0, the focused export test verified the committed artwork's green pixel and the stalled selector diagnostic. Studio's focused Chromium tests covered render/reuse decisions, cancellation, focus restoration, authorization, and CLI parity. A targeted CLI test exercised exact nested, broken, unknown, and malformed selectors. In a temporary workspace, `check --frame field-notes/social/launch` succeeded, `export --frame field-notes/social/launch --scale 2` wrote an inspected 2160 × 2160 PNG, and dry runs before and after reported `render` and `reuse`.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `VITEST_MAX_WORKERS=1 pnpm test` passed. All 90 tests across 11 files passed. After the final dialog styling and shortcut changes, repeated the build, typecheck, lint, and both focused Studio export tests successfully.

## Fast npm release preparation

- Run the same lint and unit test commands as push and pull-request CI, followed by a clean build, a CLI version check, and packing. This removes Chromium setup and the full suite from the release gate after a hosted Studio double-click timeout. Workspace typechecking, browser integration tests, and packed starter smoke tests can run separately. [Failed release job](https://github.com/SASHAANGELM/designkit/actions/runs/48302868882/job/148299505204)
- On macOS arm64 with Node 24.23.0 and pnpm 12.14.0, an offline frozen install and `pnpm release:prepare` passed in a scratch checkout stamped as 0.6.2. Preparation took 5.1 seconds with an empty browser cache and passed all 38 unit tests. Separately, `pnpm typecheck`, `VITEST_MAX_WORKERS=1 pnpm test` (90 tests), and `actionlint` passed. The packed initializer created a starter that passed typecheck and design validation and produced a visually inspected 2160 × 2160 PNG.

## Branch verification and tag releases

- Scope verification to branch pushes and pull requests. The tag-filtered publish workflow already handles both new stable version tags and tags moved to a new commit, as confirmed by the release run for the moved `v0.6.1` tag. [GitHub Actions run](https://github.com/SASHAANGELM/designkit/actions/runs/48319094651)
- `actionlint`, `pnpm lint`, and all 38 unit tests passed on the branch verification path. In a Node 24 scratch checkout stamped as 0.6.1, `pnpm release:prepare` and `pnpm typecheck` passed. Exported and visually inspected the 2160 × 2160 sample PNG.

## Standalone Studio D0 packaged runtime

- Electron 45.7.0 (MIT) runs the utility process on Node 24.23.0. The installed app previewed all fixtures using Vite 8.4.0 and exported WebP using Sharp 0.35.5. Forge 8.0.1 (MIT) packages a private pnpm deployment of the existing runtime. The production package uses Playwright 1.65.1, Chrome Headless Shell 159.0.8154.6 (revision 1255), and the downloaded Chromium redistribution notice. [Electron utility process](https://www.electronjs.org/docs/latest/api/utility-process) · [Electron WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) · [Playwright browser installation](https://playwright.dev/docs/browsers)
- Forge's CLI rejected the workspace's isolated pnpm layout. The Forge API packages the staged deployment without pruning or dereferencing its relative module symlinks. Dereferencing the links broke Vite resolution inside the bundle. The resulting arm64 app used 683 MiB on disk before installer work. The local harness inherits `ELECTRON_RUN_AS_NODE`, so the smoke test removes that flag when launching Electron.
- On macOS 27.2.1 arm64, the packaged smoke test copied the app outside the checkout and used clean app data, a temporary home, an empty Playwright cache, and a PATH with no Node or npm. It previewed a published 0.4.0 starter, a legacy root entry under a path with spaces and Unicode, and a custom configured entry. It used the normal Studio UI with the Chromium sandbox enabled. The 2× PNG and WebP both measured 2160 × 2160 and matched the CLI exports byte for byte. The PNG was visually inspected. The test confirmed that replaced worker origins and the final worker origin stopped responding.
- The smoke test also refused an external HTTP connection via a closed proxy while the preview and exports still worked over loopback. Wrapping the app with macOS `sandbox-exec` broke Chromium's own sandbox initialization. An OS-level offline run still requires an isolated host or VM with external networking disconnected.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed for the initial slice (94 tests). Packaged smoke command: `DESIGNKIT_SMOKE_OFFLINE=1 node packages/studio-desktop/test/packaged.mjs "/path/to/Designkit Studio.app/Contents/MacOS/Designkit Studio"`.

## Standalone Studio D1 repository switching

- The desktop app stores versioned `repositories.json` under Electron's `userData`. It compares the real path and filesystem identity (device, inode, and creation time), revokes trust if it observes a folder missing or replaced, and stores the list through atomic replacement. No workspace files are written when folders are added, relocated, or removed.
- The macOS arm64 packaged smoke covered add, switch back, canceling the picker, invalid folder input, second-instance focus, reopening the previous folder, missing-folder detection, a declined relocation, an approved relocation, and removal. It checked that retired worker ports closed and that workspace files survived. Unit tests also covered duplicate folder names, alias resolution, replacement, and corrupt state.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (96 tests). The packaged smoke repeated 2× PNG and WebP export and CLI parity.

## Standalone Studio D2 Studio integration

- Main persists approved Studio destinations per folder. The Studio view keeps camera and feedback drafts in session storage through source reloads. A missing destination returns to workspace overview. Intentional folder changes, restart, removal, and quitting prompt before discarding an open draft.
- The worker rejects new writes after draining starts, waits for accepted exports and feedback saves, and lets the local launcher clean up its brief before closing. Main keeps the old view and a waiting message visible while the worker drains. Editor and reveal operations use a scoped main-process handler that checks canonical paths. The Studio renderer receives no desktop IPC bridge and permits sanitized clipboard writes only from the active top-level Studio origin.
- The installed-bundle smoke exercised search, history and compare, copy selector, editor and reveal targets, syntax and config recovery, exact route restore, draft confirmation, active and inactive file edits, replies, and PNG exports in two independent workspaces. The original worker stayed available while a real export and a controlled launcher completed. A separate integration test covered an in-flight locked thread save and the rejection of a new write. The same smoke confirmed popups and external top-level navigation were denied.

## Standalone Studio D3 local installer

- Forge 8.0.1 stages the production runtime and builds the macOS DMG through a Forge maker using Apple's `hdiutil`. The standard Forge DMG maker's native dependencies failed to link against the SDK on this host. Using the built-in macOS tools removes those native build dependencies. The build includes the original Designkit license, Electron's license and Chromium credits, the bundled headless browser's notices, and the SDK dependency notices. It omits Playwright's unused FFmpeg download. [Forge maker API](https://www.electronforge.io/advanced/extending-electron-forge/writing-makers)
- The 0.6.1 arm64 DMG is 292 MiB and the mounted app is 659 MiB. `hdiutil verify` and `codesign --verify --deep --strict` passed. The SHA-256 of the tested DMG is `2a16f981cf6cfdc984f40884e294796bcdaf6e332a99ad600ac6898765719ff5`.
- The smoke copied the app from the mounted image to a temporary Applications-equivalent directory, used clean app data and a separate temporary home, and repeated D0 and D2. It verified both 2160 × 2160 reference exports against the CLI, inspected the two 1080 × 1080 variant exports, and replaced a 0.6.0 development app with 0.6.1 while preserving the active trusted folder. The host account stayed the same during this check.
- The frozen install, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and all 98 tests passed on macOS. Developer ID signing and notarization remain release gates. This host has no Developer ID signing identity.

- Forge's MIT-licensed Debian maker 8.0.1 and `electron-installer-debian` 4.0.0 produced a 193 MiB amd64 `.deb`. Its SHA-256 is `e94e93f89c456278e0e9a3962881c8bf99fdac7873e2264ee19d721f2bb25a5c`. A clean Debian 12 amd64 container installed the package through APT and found no unresolved Electron or Chromium libraries with `ldd`. [Forge Debian maker](https://www.electronforge.io/config/makers/deb)
- The Debian installed-app smoke ran as a non-root user under x86-64 emulation and Xvfb. It used Playwright's documented container seccomp profile and kept Chromium sandboxed. It repeated all repository and Studio scenarios, including the 2160 × 2160 PNG/WebP CLI parity checks and both 1080 × 1080 variant exports. Windows packaging and native verification still require a Windows x64 environment. [Playwright container sandbox](https://playwright.dev/docs/docker)

## Studio Flow frame groups and cross-page links

- Use `Page.groups` for named sets of top-level frame IDs. Flow measures and places each group as a unit, then draws links between their original frame endpoints. Groups with sibling-only relationships place peers in horizontal rows, as in the approved Catalog concept. The existing Flow ranking handles directed relationships. Grid keeps authored positioning and the page sidebar shows group membership.
- Declare a cross-page flow once on the source page with `toPage`. Discovery resolves the destination after collecting all pages in that project. Studio derives incoming and outgoing links from the same declaration and reserves space beside frames for their controls. Link navigation uses the existing page route, camera transition, and frame selection. Artwork continues through the shared preview and export route.
- Used the `designkit/studio-flow-concepts` reference page in `my-designs`. Inspected Chromium screenshots at 1440 × 900 with the reference storefront artwork. The built CLI passed `list --json` and `check --json` on the smoke fixture and rendered two inspected 390 × 844 PNGs with `export --frame macaron/groups/product --frame macaron/checkout/cart --force --json`.
- On macOS arm64 with Node 26.12.0, the final `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` run passed all 106 tests. An earlier full run timed out in the existing thread disk-sync test. The subsequent full runs passed it. The Flow tests cover independent group reflow, frame selectors, invalid declarations, same-page siblings, page-link placement, and bidirectional navigation.

## Designkit 0.7.0 release preparation

- Use a minor version for the new Flow authoring features and align the SDK, initializer, starter SDK pin, and private desktop app at 0.7.0. The npm registry listed both public packages at 0.6.1 and returned 404 for both exact 0.7.0 versions before preparation.
- On macOS arm64 with Node 26.12.0, `pnpm install --frozen-lockfile`, `pnpm release:prepare`, `pnpm typecheck`, and `pnpm test` passed. Preparation included lint, 49 unit tests, a clean build, and a CLI version check. The full suite passed all 106 tests.
- Installed both prepared npm archives outside the checkout. The packed initializer created a sample workspace that passed setup, typecheck, list, and check. Inspected the 2160 × 2160 PNG from `npm run export -- --frame field-notes/social/launch --scale 2`. A second workspace verified group selection and bidirectional page links in Chromium using Studio from the packed SDK.
- Built the macOS arm64 DMG with `pnpm --filter @sashaangelm/studio-desktop make`. Verified the image checksum, bundle version, and ad hoc signature. The app copied from the mounted DMG passed the extended packaged smoke with `DESIGNKIT_SMOKE_STUDIO=1 DESIGNKIT_SMOKE_OFFLINE=1`, including repository switching, Studio interactions, and offline PNG and WebP exports.

## Ubuntu runner for npm releases

- Run the tag-triggered npm publish job on `ubuntu-latest`. Release preparation no longer launches Chromium, so the job can use Ubuntu without the browser sandbox setup from the former integration matrix.
- `actionlint` 1.7.12 passed on the publish workflow. In an Ubuntu 24.04 arm64 container with Node 24.23.0 and pnpm 12.14.0, ran `node scripts/set-release-version.mjs v9.8.7`, `pnpm install --frozen-lockfile`, `pnpm release:prepare`, and `pnpm typecheck`. Preparation passed lint, all 49 unit tests, the build, and the CLI version check. Verified the names and versions in both npm archives. The hosted tag run and npm authentication remain unverified.
- On macOS, `VITEST_MAX_WORKERS=1 pnpm test` passed all 106 tests. Ran the built CLI with `export --frame field-notes/social/launch --scale 2` in a temporary copy of the example. Verified and visually inspected the 2160 × 2160 PNG.

## Motion, stories, and video (2026-12-25)

- The owner lifted the "No video" constraint and asked for animated, interactive stories with video export. Motion stays in source code. Studio plays it and still does not write source.
- Still exports finish finite animations instead of removing them. The old injected `animation: none` showed elements that should have faded out. This changes existing images that relied on motion being removed. Nested frames are measured after animations settle, and identity transforms are accepted.
- `list` reads the catalog only. On a workspace with 339 frames and 11 nested frames, reading the catalog took 0.7 seconds, and the previous command took 85. `list --nested` keeps the former JSON. Plain `list` no longer notices artwork that fails to render, so use `check` for that.
- A small in-page clock replaces Playwright's `page.clock`, because Studio previews run in an ordinary browser. Writing it avoided a new dependency.
- Timeline input is simulated in the page instead of sent by Playwright, so Studio, `check`, and export run the same code. The cost is that CSS `:hover` and native browser controls do not respond.
- Video uses Chromium's WebCodecs with Mediabunny 1.66.8 (MPL-2.0, unmodified). Playwright's FFmpeg cannot read PNG and is absent from the desktop app. Capturing JPEG at quality 100 took 15 ms per frame against 107 ms for PNG on the story example.
- On macOS arm64, `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (116 tests). Exported the 9.5 second story example at 1280 × 720 as WebM in about 10 seconds, as MP4 at 60 fps, and as a film strip, and inspected the strip. Drove playback, marks, and free interaction in Studio. Motion 15.0.3 and GSAP 3.15.1 followed the clock in a separate workspace and produced identical strips twice.
- Not verified: Linux, Windows, the packaged desktop app, SVG SMIL, WebGL, and videos longer than ten seconds.

## Designkit 0.8.0 release preparation

- Use a minor version for motion, stories, and video. The SDK, initializer, starter SDK pin, and private desktop app are aligned at 0.8.0. npm returned 404 for both exact 0.8.0 versions before preparation. The [release notes](RELEASE.md#080-highlights) list the two behavior changes in still exports and `list`.
- On macOS arm64, `pnpm install --frozen-lockfile`, `pnpm release:prepare`, `pnpm typecheck`, and `VITEST_MAX_WORKERS=1 pnpm test` passed (116 tests).
- Installed both prepared archives outside the checkout. The packed initializer created a sample workspace that passed setup, typecheck, list, and check. Inspected its 2160 × 2160 PNG. The story example, copied into that workspace, exported as WebM, MP4, a film strip, and a still at a mark. Inspected the strip.
- The desktop installers were not rebuilt or tested for this release. The [motion plan](MOTION_PLAN.md) covers the remaining platform checks.
