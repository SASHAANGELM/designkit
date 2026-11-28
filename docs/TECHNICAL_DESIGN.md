# Technical design

This document describes the MVP design baseline. See [the SDK reference](SDK.md) for the public interface and [implementation decisions](DECISIONS.md) for verification and deviations. Designkit is a working name.

## Architecture
TypeScript, React, Vite programmatic API, Playwright Chromium, Sharp (WebP conversion), Commander, Zod, Vitest, pnpm workspaces. Use current compatible stable versions at implementation time; lock versions and verify licenses. Node 22+ baseline, validate against selected dependencies. React/react-dom peer dependencies of public SDK; avoid duplicate React copies. Use plain scoped CSS for Studio initially; user CSS/Tailwind permitted but not bundled by default.

Start small: `packages/designkit` (public package with internal sdk/runtime/studio/exporter/cli modules), `packages/create-designkit` (scaffolder), `examples/basic`, `tests`. Split internal packages only when justified. Publish built JS/types and Studio assets, not workspace-only imports. CLI entry via package bin; no hardcoded checkout paths. Browser binaries installed explicitly by setup, never silently during npm install.

## Public authoring contract
Use explicit definitions for metadata/discovery, rather than trying to inspect arbitrary React trees without rendering them. A small tradeoff: top-level artboard metadata is defined outside JSX. This makes discovery deterministic and allows per-frame lazy loading. JSX Page/Frame remain available as semantic primitives. Example:

```tsx
import { definePage, defineFrame, Stack, Text, Frame } from 'designkit';
import './social.css';

const launch = defineFrame({
  id: 'launch', name: 'Launch post', width: 1080, height: 1080,
  background: '#101010',
  exports: [{ format: 'png', scale: 1 }, { format: 'png', scale: 2 }],
  render: () => (
    <Stack direction="vertical" padding={80} gap={24}>
      <Text style={{ fontSize: 72, color: 'white' }}>Design through code.</Text>
      <Frame id="badge" width={300} height={120}>New release</Frame>
    </Stack>
  ),
});

export default definePage({ id: 'social', name: 'Social Media', frames: [launch] });
```

Runtime mounts each definition's render function as a React component within an SDK Frame. Do not directly invoke React components (hooks must work). Page may be an internal/public presentational wrapper but registry comes from definePage, not arbitrary JSX evaluation. An optional JSX-only page declaration can be added later; do not ship two competing discovery models in MVP. This deliberately adjusts the earlier JSX-only example to solve metadata discovery cleanly. Nested Frame IDs are discovered from rendered DOM; list/check may mount artboards headlessly to collect nested IDs. No AST evaluation or brittle React internals.

Frame props: id optional for nested containers, name, width/height (positive integer CSS px for root; nested may use CSS sizing), background, x/y for optional Studio placement on root definition, style, className, children, exports for eligible nested frames. Root size fixed, position relative, overflow hidden by default, box-sizing border-box. Nested layout follows CSS: position absolute only when explicitly requested; Stack uses flex direction/gap/padding/align/justify; Text wraps text with CSS; Image supports local URL imports and alt; Group is neutral container; Rectangle/Ellipse are CSS boxes. Native HTML and SVG supported. Explicitly document that clipping and ancestor styles apply to nested exports. IDs use `[a-zA-Z0-9][a-zA-Z0-9_-]*`; nested IDs unique within artboard; canonical selector `page/root` or `page/root/nested`. Reject collisions and path traversal. Names can be arbitrary Unicode.

## User project
```
my-designs/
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
```
Default config: designs glob, output `output`, optional global CSS, Studio loopback host and auto port, export PNG 1x, quality 95, concurrency 2. Config optional; resolve paths relative to project root. Validate config and prevent output outside project unless explicitly supported later. User can use existing project via init; don't replace existing package.json scripts/files silently.

## Discovery and runtime
- Vite server with project root and framework plugin; virtual entry modules and registry generated from file glob. Avoid static import.meta.glob patterns for arbitrary runtime config; generate literal imports or virtual modules, invalidate on add/remove/change. One default-export page per file. Stable sorted order. Report invalid modules, duplicate IDs and source paths.
- Studio shell separate from frame documents; render routes use same React runtime, CSS reset and assets. Use isolated iframes for preview. Avoid mounting unrelated designs on export. A virtual registry may import metadata eagerly but frame rendering is on demand; document module-level side effects are unsupported for deterministic output. Prefer lazy module loading where feasible.
- Route `/render/<page>/<root>` mounts one artboard at exact CSS dimensions. Studio iframe displays that route with scaling outside document; exporter uses route without transforms. Studio shell never included in capture. Use loopback ephemeral port for headless export; stop server/browser in finally. Never depend on a running Studio.
- Shared readiness contract: React root committed, fonts ready, local images decoded, custom async components may register readiness promises via a small hook/API (can defer hook until core works). Fail clearly on missing resources or timeout; do not wait for generic network idle as sole criterion. Disable animations/transitions for static capture, document time/random/network dependencies. Pin locale/timezone/browser version where feasible. No promise of pixel-identical output across OS.
- Root preview and export viewport equal root dimensions; nested frame captured in same parent context, not detached. Nested screenshot semantics: rectangular visible region, including composited background/overlays as browser renders; reject out-of-root or partially clipped nested bounds in MVP with explanation rather than silently producing wrong size. No support for rotated nested export bounds in MVP.

## Export pipeline
Resolve project → discover/validate → resolve selectors and presets → preflight output paths → launch one server and browser → bounded concurrent contexts/pages → wait readiness → capture PNG (transparent when requested) → optionally encode JPEG/WebP with Sharp → atomic file write → structured report → cleanup. For opaque formats flatten against explicit background (default white). Use deviceScaleFactor for high-resolution capture, not resizing low-resolution pixels. Restrict scale to positive supported values and cap pixel area (proposed 64 megapixels) with clear error. Quality 1–100 for lossy formats only. Browser screenshot supports PNG/JPEG; WebP via Sharp. Frame export output size follows frame CSS size × scale; document rounding. Default names `output/social/launch.png`, `launch@2x.png`, nested `output/social/launch/badge.png`. Reject duplicate planned output paths (including conflicting presets). Atomic rename per file, no automatic deletion of stale files. Partial batch success reported; nonzero exit if any task fails.

Presets: frame exports array overrides project default; explicit CLI format/scale/quality filters or overrides via a single ad-hoc preset when flags supplied (document exactly; no ambiguous Cartesian products). Explicit selection of nested frame allowed even without presets. Nested with presets included in default batch. `--all` optional alias for default batch. No network during export by default beyond local server; block external HTTP(S) in render browser, allow explicit project opt-in later. User code is trusted executable JS, not sandboxed; network block is not a security boundary for Node/Vite plugins.

## CLI contract
```
designkit init
designkit setup
designkit studio [--port 4173] [--no-open]
designkit list [--json]
designkit check [--json]
designkit export [--page social | --frame social/launch --frame social/banner]
  [--format png|jpeg|webp] [--scale 2] [--quality 90] [--json]
designkit doctor [--json]
```
Mutually exclusive selection modes; repeatable frame option. `--watch` post-MVP. JSON mode stdout is exactly one versioned JSON object; progress/errors stderr. Exit 0 success, 1 validation/render/runtime failure, 2 invalid usage. Stable error codes and source file/frame IDs. `list` returns pages and frames with dimensions, source paths, exports; nested discovery can use headless rendering. `check` validates definitions, duplicate IDs and render/resource readiness. `doctor` reports Node/browser availability without modifying project. `setup` provisions matching Chromium and prints OS dependency guidance; no sudo automatically.

## Studio scope
Page sidebar, frame list/tree for SDK-identified frames, canvas, pan/zoom, fit to frame, source path, size/presets inspector, export selection. Auto-grid default; explicit x/y overrides visual placement only. Frame source path initially file-level, line-accurate IDE navigation later. Lazy iframe rendering for larger pages; no general DOM layer-tree guarantee. Local export endpoint accepts validated IDs/settings only, bound to loopback, same-origin checks and per-session token for write actions; no arbitrary command/path endpoints. Disable mutation via GET. Studio errors shown per frame without crashing shell. Keyboard accessibility for navigation/zoom/export.

## Security and licenses
Only run trusted repositories. No telemetry or maintainer endpoints. Do not expose dev server on LAN by default. Validate paths, symlinks/output containment, IDs and JSON requests. Do not disable Chromium sandbox by default. No automatic uploads. MIT original code, preserve third-party notices, check dependency licenses and Chromium distribution terms. Local fonts/assets chosen by user retain their own licenses. Installation needs npm registry/browser download unless cached or mirrored; runtime does not require those services.

## Verification
Unit: schemas, selectors, presets, naming, collision/path containment, CLI parsing. Integration: fixture discovery, add/remove HMR, fonts/assets readiness, nested frames, error reporting, offline export, PNG/JPEG/WebP dimensions/transparency, cleanup, JSON stdout. E2E: scaffold packed npm tarballs in temp directory, setup, list/check/export, Studio navigation and HMR, export from UI. Test Windows/macOS/Linux; visual baselines in pinned Linux CI; use tolerance rather than universal byte equality. Benchmark cold startup and warm export for 1/10/100 frames, record measured baseline (no invented performance guarantee).
