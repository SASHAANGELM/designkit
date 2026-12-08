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

PDF, true SVG export, custom readiness hooks if not needed in MVP, advanced cache, Docker reproducibility, MCP, editing UI. Do not silently expand scope.

## Post-MVP — Keyboard navigation and frame variants

Build and verify these slices in order. Studio reads design source and stores feedback in the existing thread files. JSX remains authoritative for frame history and the active variant.

### 1. Studio keyboard navigation

| Focus                        | Arrow keys                                                                                                                                                                 | Enter                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Page canvas with a selection | Select the nearest artboard in the requested direction using canvas coordinates. Reveal it with the shared canvas transition. Stay at the edge when there is no candidate. | Open the selected frame in focused view.      |
| Frames sidebar               | Up and Down select the previous or next visible row and reveal its frame. Left and Right collapse or expand rows with children.                                            | Open the selected artboard or nested frame.   |
| Threads sidebar              | Up and Down move through visible thread rows and highlight their pins. Skip collapsed groups.                                                                              | Open the conversation and move focus into it. |
| Canvas pins                  | Move to the nearest visible pin in the requested direction.                                                                                                                | Open the conversation and move focus into it. |
| Project and page pickers     | Up and Down move between options using the control's keyboard behavior.                                                                                                    | Open the selected project or page.            |

- A click establishes the keyboard context. Canvas navigation uses spatial order and sidebar navigation uses row order. For canvas multi-selection, use the primary item as the starting point and select one destination on an arrow press. Break spatial ties by stable display order.
- Keep arrows for panning on an empty canvas and Shift + arrows for panning with a selection. Preserve zoom and fit shortcuts. Use visible focus and one Tab stop per object list. Keep native behavior in inputs, thread composers, and controls.
- Restore focus to the opening row or pin when a conversation closes, or to the corresponding list or canvas if the opener disappeared. Respect reduced motion and existing protection for unsaved replies.
- Gate. Chromium covers clicking then navigating, irregular and explicitly positioned artboards, canvas edges, sidebar ordering, collapsed groups, focus restoration, and typing in a reply. Verify panning and zoom shortcuts still work.

### 2. Source-authored frame history

```tsx
<Frame id="launch" width={1080} height={1080} activeVariant="v-f3b1">
  <Variant id="v-a19c" name="Original">
    <LaunchOriginal />
  </Variant>
  <Variant id="v-f3b1" parent="v-a19c" name="High contrast">
    <LaunchHighContrast />
  </Variant>
  <Variant id="v-c7e4" parent="v-a19c" name="Minimal">
    <LaunchMinimal />
  </Variant>
</Frame>
```

- Give each top-level artboard a stable frame ID and its own history. Generate variant IDs once at authoring time and store them as literals. Each non-root variant has one parent, and a parent can have multiple children. Validate unique IDs per artboard, exactly one root, valid parent references, and no cycles. A single root can be active implicitly. Multiple variants require a valid `activeVariant`.
- Retain ordinary frame declarations. On the first revision of a legacy frame, wrap its existing artwork in the root variant and add a child. Keep artboard dimensions fixed across variants in this release. Nested frames remain selectable and exportable inside an artboard variant. Independent nested histories are deferred.
- Discover history metadata and variant source locations without mounting all artwork. Mount the requested variant through the shared render route. Include the graph and active ID in `list --json`. Have `check` validate all variants, with diagnostics that identify the affected variant.
- Keep `project/page/frame` and `project/page/frame/nested` pointed at the active variant. Support `project/page/frame@variant-id` and `project/page/frame@variant-id/nested` for exact selection. Preserve existing active export paths and keep ordinary batches scoped to active variants. Give exact variant exports their own collision-checked paths. Record the resolved variant in export reports and cache metadata so switching the active pointer refreshes the normal export.
- Gate. Smoke-test a legacy frame and a frame with an original and two sibling variants. Inspect the exported images. Verify that each historical selector still exports its own artwork after the active pointer changes, that invalid graphs report clear errors, and that nested selection and default batches resolve the intended variants.

### 3. Studio history and comparison

- Show the variant count beside the frame name on the page canvas and display the active artwork. Open one Frame canvas with the complete parent-child graph and a clear active marker, including when a frame declares one variant. Give previews their native aspect ratio. Lay out parents to the left and children to the right, with sibling branches stacked vertically. Load artwork previews as needed.
- Click a variant, or use directional arrows and Enter, to fit it and show its docked inspector on the same canvas. Give each variant a direct link and provide a fit control for the whole graph. Browsing history keeps the source's active pointer intact. Offer an open-in-editor action for changing it.
- Compare any two variants side by side. Default to the selected variant and its parent when one exists. Use the shared canvas transition for navigation and fitting.
- Gate. Chromium verifies the active page preview, sibling branches, keyboard traversal, direct links, and comparing two historical variants.

### 4. Variant feedback and agent instructions

- Save the exact variant ID with new frame and nested-frame pins. Keep existing page and frame threads readable with their current behavior. Include the exact selector, pin coordinates, declaration when available, and inspection export command in copied briefs and local agent handoffs.
- Update the starter `AGENTS.md` and SDK guide. Create an initial variant for each new artboard. Revise an artboard by adding a child of the targeted variant. Create siblings for alternatives. Preserve older artwork by keeping shared components, CSS, and assets stable or isolating changes. Reply to the thread with the new variant ID and verification results.
- Allow deletion through source edits when requested by the user. If the variant has descendants, explicitly reparent or remove them. Select a replacement when deleting the active variant. Keep affected threads visible as unattached for manual reattachment. Graph validation catches broken references and render checks catch failures. Historical appearance depends on preserving the artwork's source dependencies.
- Gate. A pin stays on its original artwork after an active change, its agent brief resolves the exact variant, and removing that variant leaves the conversation available for reattachment.

### 5. Workspace search and export preflight

- Add cross-project and cross-page search by frame name or selector and variant name or ID. Up and Down move between results and Enter opens the result. Frame results open the active artwork. Variant results open the exact variant in focused view.
- Add `export --dry-run --json` using the same selection, output naming, path validation, and cache checks as real export. Report the resolved variant, destination, planned dimensions, and whether each export would render, be reused, or be blocked. Chromium may be needed for discovery and nested bounds. Preflight writes no output directories, images, or cache entries.
- Gate. Verify keyboard search across pages and projects, including inactive variants. Compare preflight with real exports for active and exact variant selectors, cache hits, blocked paths, collisions, and nested frames. Verify the workspace is unchanged after a dry run.

Run build, typecheck, lint, and tests after each slice. Record commands, results, deviations, and export smoke checks in `docs/DECISIONS.md`.

## Post-MVP — Standalone Studio

Build an installable, local desktop app with one window and a persistent list of Designkit folders. Each folder opens the existing Studio with its own projects, pages, frames, variants, threads, and exports. Start with the packaged runtime proof before building the repository picker. [Desktop plan](DESKTOP.md) · [Implementation tasks](tasks/DESKTOP.md)
