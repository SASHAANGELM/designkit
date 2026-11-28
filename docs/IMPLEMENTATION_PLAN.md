# Implementation plan

Implement vertical slices; keep main runnable after each milestone. Do not start by building a polished Studio. Each milestone ends with tests and a short decision log. Use actual measured results, not claims of completion without execution.

## M0 — Bootstrap

- Initialize Git if absent, pnpm workspace, strict TypeScript, lint/format, Vitest, MIT license (owner/year confirmed before release).
- Create public package and example workspace; verify dependency compatibility, licenses, package name availability before publishing, and Node/platform requirements. Record decisions in docs/DECISIONS.md.
- Add CI for build/typecheck/test; do not publish automatically.
  Gate: clean install, typecheck and tests pass.

## M1 — First vertical slice (highest priority)

- Implement the Root/Project/Page/Frame JSX hierarchy and Frame/Stack/Text primitives.
- Discover one fixture through the Vite app entry; mount isolated render route with local CSS and assets.
- Implement setup and export CLI with one frame selector, PNG 1x/2x, browser cleanup and clear errors.
- Fixture 1080×1080: assert pixel dimensions, transparent background and local font; render sample and inspect output.
  Gate: one command produces real PNG from TSX without Studio or maintainer network.

## M2 — Complete SDK and CLI

- Add remaining primitives, config, page/all/multiple selection, nested IDs, presets, JPEG/WebP, naming and collision/path checks.
- Implement list/check/doctor and JSON reports; validate duplicate IDs, missing assets, readiness, partial failure and exit codes.
- Reuse browser with bounded concurrency; verify offline rendering and cleanup on error.
  Gate: agent can discover → edit → validate → export without UI. Tests cover full CLI contract.

## M3 — Studio

- Build read-only shell with file/page/frame navigation, automatic layout and explicit placement, isolated preview iframes, pan/zoom, inspector.
- Reload the catalog on entry and imported component edits, frame-level errors and export selected through common pipeline.
- Add secure local export endpoint and keyboard navigation. Verify Studio and headless visual parity.
  Gate: changing TSX updates Studio; UI export matches CLI output in pinned environment; no source modifications.

## M4 — Installation and release candidate

- Build create package and non-destructive init; template scripts, AGENTS.md, assets and README.
- Test npm pack/install from outside workspace, platform matrix, browser setup failure and offline example after setup.
- Write SDK/CLI docs, examples, limitations, license notices, security guidance and release checklist.
- Benchmark 1/10/100 frames; document results and environment. Publish only after explicit maintainer approval and final name verification.
  Gate: fresh user follows README successfully; all PRD requirements checked with evidence.

## Deferred

PDF, true SVG export, watch export, source line mapping, custom readiness hooks if not needed in MVP, advanced cache, Docker reproducibility, MCP, editing UI. Do not silently expand scope.
