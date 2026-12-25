# Technical design

This document describes the MVP design baseline. See [the SDK reference](SDK.md) for the public interface and [implementation decisions](DECISIONS.md) for verification and deviations. The npm packages are `@sashaangelm/designkit` and `@sashaangelm/create-designkit`.

## Architecture

TypeScript, React, Vite programmatic API, Playwright Chromium, Sharp (WebP conversion), Commander, Zod, Vitest, pnpm workspaces. Use current compatible stable versions at implementation time; lock versions and verify licenses. Node 22+ baseline, validate against selected dependencies. React/react-dom peer dependencies of public SDK; avoid duplicate React copies. Studio uses build-time Tailwind CSS and local shadcn/ui components backed by Radix. Studio styles load in the shell document. The shared preview and export route loads the design project’s own CSS.

Start small: `packages/designkit` (public package with internal sdk/runtime/studio/exporter/cli modules), `packages/create-designkit` (scaffolder), `examples/basic`, `tests`. Split internal packages only when justified. Publish built JS/types and Studio assets, not workspace-only imports. CLI entry via package bin; no hardcoded checkout paths. The initializer installs npm dependencies and calls the existing browser setup command by default. Browser provisioning is separate from npm install and has no package lifecycle hook.

## Public authoring contract

The workspace has a single React entry. New starters use `src/designkit.root.tsx` and configure it explicitly. It exports a component that renders `<Root>` with `<Project>`, `<Page>`, and `<Frame>` declarations. Each declaration takes React props, and imported components and fragments can compose the hierarchy. [Authoring example](SDK.md#author-a-design)

The browser mounts the app with a React context for discovery or frame selection. Discovery reads validated metadata from the initial commit. Artboard children mount only on the selected render route. Nested frame IDs are discovered from the artwork DOM during list, check and export. Keep the catalog synchronous and local CSS scoped to artwork because the entry's import graph loads in each render document.

Frame props: id optional for nested containers, name, width/height (positive integer CSS px for root; nested may use CSS sizing), background, x/y for optional Studio placement on root definition, style, className, children, exports for eligible nested frames. Root size fixed, position relative, overflow hidden by default, box-sizing border-box. Nested layout follows CSS: position absolute only when explicitly requested; Stack uses flex direction/gap/padding/align/justify; Text wraps text with CSS; Image supports local URL imports and alt; Group is neutral container; Rectangle/Ellipse are CSS boxes. Native HTML and SVG supported. Explicitly document that clipping and ancestor styles apply to nested exports. IDs use `[a-zA-Z0-9][a-zA-Z0-9_-]*`; nested IDs unique within artboard; canonical selector `project/page/frame` or `project/page/frame/nested`. Reject collisions and path traversal. Names can be arbitrary Unicode.

## User project

```
my-designs/
  src/
    designkit.root.tsx
    designs/social.design.tsx
    components/
    assets/
    styles/global.css
  designkit.config.ts
  package.json
  tsconfig.json
  AGENTS.md
  README.md
  .gitignore
  output/  # generated, ignored by default
  .designkit/
    cache/        # export manifest, ignored by default
    threads/      # Studio threads and replies, tracked in Git
```

The starter config uses `src/designkit.root.tsx`. Both the starter and workspaces without an explicit output setting export to `output/`. Other defaults include optional global CSS, Studio loopback host and auto port, export PNG 1x, quality 95, concurrency 2. Config optional; resolve paths relative to project root. Validate config and prevent output outside project unless explicitly supported later. User can use existing project via init; don't replace existing package.json scripts/files silently.

## Discovery and runtime

- A Vite virtual module points to the configured entry file. Validate its canonical path inside the workspace. Discovery preserves JSX order, scopes duplicate IDs to their parent and reports the entry path with diagnostics. Studio reloads the app after workspace source changes.
- Studio shell uses isolated frame iframes. The route `/render/<project>/<page>/<frame>` mounts the selected artboard. Studio applies scaling outside the render document, and the exporter captures the same route at native viewport dimensions. Headless export starts its own loopback server and closes the server and browser on completion.
- Shared readiness requires a committed React artboard, ready fonts, and decoded images. Async artwork can call `useRenderReady(false)` to delay capture until it commits with `true` or unmounts. The shared render route reports pending artwork after 10 seconds and surfaces resource errors. Static capture moves finite animations to their end and resets endless ones before measuring nested frames. Pin locale, timezone, and browser version where feasible, and document dependencies on time, randomness, or network access. Rendering may vary across operating systems.
- Root preview and export viewport equal root dimensions; nested frame captured in same parent context, not detached. Nested screenshot semantics: rectangular visible region, including composited background/overlays as browser renders; reject out-of-root or partially clipped nested bounds in MVP with explanation rather than silently producing wrong size. No support for rotated nested export bounds in MVP.

## Export pipeline

Resolve project → discover/validate → resolve selectors and presets → preflight output paths → launch one server and browser → bounded concurrent contexts/pages → wait readiness → capture PNG (transparent when requested) → optionally encode JPEG/WebP with Sharp → atomic file write → structured report → cleanup. For opaque formats flatten against explicit background (default white). Use deviceScaleFactor for high-resolution capture, not resizing low-resolution pixels. Restrict scale to positive supported values and cap pixel area (proposed 64 megapixels) with clear error. Quality 1–100 for lossy formats only. Browser screenshot supports PNG/JPEG; WebP via Sharp. Frame export output size follows frame CSS size × scale; document rounding. Default names `output/field-notes/social/launch.png`, `output/field-notes/social/launch@2x.png`, nested `output/field-notes/social/launch/badge.png`. Reject duplicate planned output paths (including conflicting presets). Atomic rename per file, no automatic deletion of stale files. Partial batch success reported; nonzero exit if any task fails.

Presets: frame exports array overrides project default; explicit CLI format/scale/quality filters or overrides via a single ad-hoc preset when flags supplied (document exactly; no ambiguous Cartesian products). Explicit selection of nested frame allowed even without presets. Nested with presets included in default batch. `--all` optional alias for default batch. No network during export by default beyond local server; block external HTTP(S) in render browser, allow explicit project opt-in later. User code is trusted executable JS, not sandboxed; network block is not a security boundary for Node/Vite plugins.

## Motion

`/render/<selector>?clock` installs `clock.ts` before React. Page time starts at zero and moves only when the player advances it. Each advance runs due timers and animation frames in order, lets React commit, sets CSS and Web Animations to the same time, and waits for new images, fonts, and video frames. Loading uses real time. `Math.random` is seeded.

`player.ts` performs the frame's timeline on that clock. Studio controls it through the preview iframe. Export and `check` control it through Playwright with reduced motion off. Video export captures one JPEG at quality 100 per frame and encodes it with WebCodecs in a separate page at `/encoder`, using Mediabunny for the container. [Design and limits](MOTION.md)

## CLI contract

```
designkit init
designkit migrate [directory] [--dry-run | --apply] [--json]
designkit setup
designkit studio [--port 4173] [--no-open]
designkit list [--nested] [--json]
designkit check [--frame project/page/frame[@variant][/nested]] [--json]
designkit export [--project field-notes | --page field-notes/social | --frame field-notes/social/launch]
  [--format png|jpeg|webp|webm|mp4] [--scale 2] [--quality 90] [--force]
  [--at 300|mark] [--strip 8] [--fps 30] [--duration 5s] [--watch] [--json]
designkit export-status --frame field-notes/social/launch [--json]
designkit doctor [--json]
```

The selection modes are mutually exclusive. Repeat the frame option to select multiple frames. One-shot JSON commands write one versioned object to stdout. Watch mode writes one object per completed run. Progress and human-readable errors go to stderr. Exit 0 success, 1 validation/render/runtime failure, 2 invalid usage. Stable error codes and source file/frame IDs. `list` returns projects, pages and frames with dimensions, source paths, exports; `list --nested` renders every frame to find nested frames. `check` validates definitions, duplicate IDs and render/resource readiness, and plays each declared timeline. `doctor` reports Node/browser availability without modifying project. `setup` provisions matching Chromium and prints OS dependency guidance; no sudo automatically.

## Studio scope

Header navigation switches projects and pages. A docked frame and thread sidebar, a central canvas, and a docked selection inspector share the workspace above the footer. At narrow widths the panels dock below the canvas. The footer holds zoom and fit controls. Page view initially fits all artboards. Selecting an artboard fits it on the same canvas, and opening it shows a single Frame canvas with the complete variant graph. Selecting an exact variant updates the camera and inspector while retaining that graph. Auto-grid default; explicit x/y overrides visual placement only. The header export uses the current view and configured presets. The inspector exports the selected frame with optional format and scale overrides and can copy the matching CLI command. Frame declarations carry project-relative source locations when available. CLI diagnostics fall back to the configured app entry. Studio can open a declaration in VS Code or copy its location. Lazy iframe rendering for larger pages; no general DOM layer-tree guarantee. Local export endpoint accepts validated IDs/settings only, bound to loopback, same-origin checks and per-session token for write actions; no arbitrary command/path endpoints. Disable mutation via GET. Studio errors shown per frame without crashing shell. Keyboard accessibility for navigation/zoom/export.

## Security and licenses

Only run trusted repositories. No telemetry or maintainer endpoints. Do not expose dev server on LAN by default. Validate paths, symlinks/output containment, IDs and JSON requests. Do not disable Chromium sandbox by default. No automatic uploads. MIT original code, preserve third-party notices, check dependency licenses and Chromium distribution terms. Local fonts/assets chosen by user retain their own licenses. Installation needs npm registry/browser download unless cached or mirrored; runtime does not require those services.

## Verification

Unit: schemas, layout, project settings, migrations, and threads. Integration: CLI parsing, selectors, naming, path containment, fixture discovery, add/remove HMR, fonts/assets readiness, nested frames, error reporting, offline export, PNG/JPEG/WebP dimensions/transparency, cleanup, JSON stdout. E2E: scaffold packed npm tarballs in a temporary directory, setup, list/check/export, Studio navigation and HMR, export from UI. The Linux visual baseline uses a tolerance for pixel differences. Benchmark cold startup and warm export for 1/10/100 frames and record the measured baseline.

Push and pull-request CI runs lint and unit tests on Ubuntu with Node 22. Release preparation runs the same checks before building and packing both packages. The full suite runs separately with `pnpm test` after building and provisioning Chromium. The [packed starter smoke test](RELEASE.md#try-the-packed-release) can be run locally on Linux, macOS, and Windows.
