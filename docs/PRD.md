# Product requirements — Designkit (working name)

## Vision

An MIT-licensed, local-first, agent-first design-as-code framework. Create visual assets using React/TypeScript/HTML/CSS, inspect them in a browser Studio and export them through a CLI. Git and source files are the sole source of truth. Humans and coding agents use the same interfaces; no AI provider is integrated or required.

## Users and jobs

- Coding agents: discover designs, edit source, render selected assets, inspect output and iterate without UI interaction.
- Developers/design-minded users: scaffold a project, author reusable components, preview live and export without learning a new layout engine.

## Non-negotiable constraints

- No accounts, telemetry, cloud services, hosted API, license server, subscriptions or maintainer-operated infrastructure at runtime. No mandatory internet access after dependencies and browser are installed; user-authored remote assets are outside offline guarantees.
- Free for personal, commercial and organizational use; MIT for original project code. Preserve dependency notices and separately review third-party assets/licenses.
- No proprietary project format, database, code generation round-trip or UI editing. Standard TSX/CSS files remain editable outside the tool.
- Studio optional; every core operation works headlessly.
- English public API, CLI, docs and errors; cross-platform Windows/macOS/Linux target.
- Motion, stories, and video are authored in code and rendered locally. Studio plays and reviews them.

## Primary flow

1. `npm create @sashaangelm/designkit` asks for a project folder, setup mode, and optional samples. Recommended setup installs dependencies and Chromium, initializes Git, and makes an initial commit when Git has an author identity.
2. Use `-- --skip-setup` to scaffold the files and install dependencies and Chromium later.
3. Agent or human declares projects, pages and frames in the app rooted at `src/designkit.root.tsx` in new starters and imports reusable components and local assets.
4. Optional `npm run studio` opens local read-only preview; changes update through HMR.
5. `npx designkit list --json` discovers project/page/frame IDs; `npx designkit check` validates the project; `npx designkit export --frame field-notes/social/launch` writes image files.
6. User consumes artifacts elsewhere. No upload or publishing integration.

## MVP requirements

| ID  | Requirement                        | Acceptance                                                                                                                                                                              |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | Scaffold and existing-project init | Fresh template and non-destructive init produce runnable example; no overwrite without explicit consent.                                                                                |
| P02 | Authoring API                      | Root, Project, Page, Frame, Stack, Group, Text, Image, Rectangle, Ellipse; native DOM/SVG, CSS, React hooks and reusable components inside frames.                                      |
| P03 | Discovery                          | One React entry supplies the project/page/frame hierarchy. Entry and imported component edits refresh Studio.                                                                           |
| P04 | Identity                           | Stable project, page and frame IDs; unique within scope; human-readable names independent of IDs.                                                                                       |
| P05 | Export                             | All, one project, one page, one or multiple frames; PNG/JPEG/WebP, scale, quality, transparent PNG/WebP, configured presets.                                                            |
| P06 | Studio                             | Project/page/frame navigation, canvas with automatic arrangement or explicit positions, pan/zoom, frame selection, read-only dimensions/source/export inspector, export selected frame. |
| P07 | Agent UX                           | JSON list/check/export reports, exit codes, clear errors, generated AGENTS.md, no interactive prompts for routine CLI.                                                                  |
| P08 | Reproducibility                    | Same render route for preview and export; fixed frame size, ready fonts/images, pinned browser; offline example.                                                                        |
| P10 | Motion                             | Scenes, transitions, timed and interactive state changes, and a scripted timeline that behaves the same in Studio, check, and video export.                                             |
| P09 | Distribution                       | npm package and create package, README, license, runnable examples, tests, clean install smoke test.                                                                                    |

## Scope decisions

- Page is a collection, not an exportable canvas. Top-level Frame is the main artboard. Nested identified frames are selectable/exportable in their original layout context; anonymous nested frames are containers. Default batch exports top-level artboards only (nested frames opt in or explicitly selected).
- PNG/JPEG/WebP are MVP. WebM and MP4 follow [the motion plan](MOTION.md). PDF is follow-up; true SVG for arbitrary HTML is not promised. Native SVG remains usable in source.
- Studio does not write source or persist design edits. Pan/zoom and selection are view state only.
- No drag/drop, cloud, authentication, Figma import, MCP, desktop app, visual timeline editor, font marketplace, plugin ecosystem or custom graphics engine.

Standalone Studio is planned separately as a [post-MVP desktop app](DESKTOP.md).

## Success criteria

Fresh user can follow README to scaffold, preview, modify a component and export a selected image. Agent can run list → edit → check → export → inspect without Studio. A 1080×1080 frame at 2x produces 2160×2160 pixels. A fixture with local font, SVG and transparent background exports consistently within one pinned environment. Studio and export show the same design. No network requests to maintainer services. All documented MVP behavior covered by tests or explicit manual smoke checks.
