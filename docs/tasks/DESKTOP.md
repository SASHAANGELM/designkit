# Standalone Studio implementation tasks

Work in order. Record checks and evidence in the decision log. Each slice includes targeted unit or integration tests and runs `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` before advancing.

## D0 — Prove the packaged runtime

- [ ] Add a private desktop package with strict TypeScript. Check official API documentation, actual Electron and Forge versions and licenses, bundled Node compatibility with the pinned Vite and Sharp versions, and Chromium redistribution notices. Lock dependencies and keep desktop packaging out of the npm publishing workflow.
- [ ] Build a minimal one-window Electron shell with a native folder picker. After trust confirmation, open one prepared fixture through the existing Studio worker and a sandboxed `WebContentsView`. Prove worker startup, correct path resolution, a working preview, and cleanup on exit. Keep this slice usable as the basis of D1.
- [ ] Package on macOS arm64. Launch from outside the checkout with a clean app data directory, a prepared temporary workspace, no system Node/npm on PATH, no preinstalled Playwright browser cache, and networking disabled at launch. Confirm the package resolves project dependencies, loads Sharp, and runs its bundled export browser with sandboxing. Exercise the 0.4.0 starter, the legacy root entry, and a custom configured entry.
- [ ] Export a sample at 2× through Studio. Verify 2160 × 2160 dimensions, inspect the image, and compare the output with the CLI on the same pinned browser and platform. Also export WebP to exercise native Sharp. Record installed size, exact tool versions, paths tested, and packaging failures.

**Gate** A local package previews and exports from an independent prepared repository. Stop to resolve runtime or packaging failures before expanding the UI.

## D1 — Add the repository picker and switching

- [ ] Implement versioned app state and platform-aware canonical path and folder identity checks. Add tests for symlink aliases, identical names, supported root layouts, invalid or inaccessible folders, corrupt saved state, and a folder moved or replaced on disk.
- [ ] Add an accessible picker, **Add Folder**, **Locate Folder**, **Retry**, and **Remove from Studio**. Wire trust confirmation before executing workspace code. Restore the last trusted active folder across launches and focus the existing window on a second launch.
- [ ] Implement the active session lifecycle with startup timeout, superseded request handling, error reporting, and cleanup on switch, remove, crash, and quit. Test that closing the Studio view and worker releases the watcher and port. Use independent fixtures with identical project/frame IDs and a path containing spaces or Unicode.
- [ ] Exercise Add A → Add B → open A again → quit → relaunch → remove A. Check that the app keeps one window, displays the right repository every time, lets the user recover when a folder fails, and leaves both repositories intact. Verify invalid folder input and picker cancellation leave the current session usable.

**Gate** A user can manage and switch between two saved folders in one window. At steady state, only the selected folder has a Studio worker.

## D2 — Verify Studio behavior in the desktop shell

- [ ] Restore project, page, frame, and exact variant per folder. Preserve the canvas and unsaved feedback through source reloads where possible. Confirm discarding drafts on an intentional switch or quit. Cover removed selectors, invalid config followed by recovery using **Restart Studio**, and edits arriving as a sequence of file saves.
- [ ] Guard worker shutdown against new writes during teardown. Test exports, thread saves, and a configured local launcher in flight. Allow writes to settle and keep the launcher status visible until the worker can close. Confirm thread files, export cache, and output paths stay with the selected repository.
- [ ] Verify the editor link, clipboard, copied variant selector, and reveal export folder. Test that top-level navigation and popups cannot open a second Studio window or call repository-management IPC. Keep the browser Studio and headless CLI integration checks passing.
- [ ] Open two folders with distinct artwork and matching selectors. Edit active TSX from another process and verify the canvas updates. Edit the inactive folder and verify it displays current artwork on return. Check that a syntax error can recover after the file is fixed. Exercise search, history, compare, thread reply, and a real export in both folders. Inspect the generated images.

**Gate** Active Studio works through the normal project and export entry points in the desktop app. Repository switches and agent edits keep views and writes scoped to the correct folder.

## D3 — Build installers and document support

- [ ] Produce a local macOS arm64 DMG. Document install, Add Folder, dependency setup for a workspace, offline use, local state, config restart, and uninstall. Include notices and record installation and upgrade smoke checks on a clean account. Run the D0 and D2 export checks from the installed app.
- [ ] Verify the signed and notarized DMG before public macOS distribution. Prepare Windows x64 and Linux x64 packages after the macOS gate. On each OS, verify installation, add/switch/relaunch, live reload, sandboxed Chromium export, generated image dimensions, and cleanup. Document supported targets and required system libraries based on those runs.

**Gate** Each claimed platform has installed-app evidence. Local artifact preparation precedes any public distribution, which requires explicit authorization.
