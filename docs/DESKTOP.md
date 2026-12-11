# Standalone Studio

## First release

Install Designkit Studio, choose **Add Folder**, and select the root of a local Designkit workspace. A repository in the desktop UI means a Designkit workspace folder. Git is optional. A monorepo can contribute multiple Designkit folders by adding each root separately. The repository picker stays visible above Studio. It shows the folder name and disambiguates identical names with their paths.

One application instance owns one window. The picker remembers every added folder and opens one at a time in the same Studio view. The existing Studio UI supplies projects, pages, canvas, frames, variant history, search, threads, and exports within the active folder. Git operations, project creation, dependency installation, cross-repository search, and shareable desktop links are follow-ups.

## Repository behavior

| Action  | Expected behavior                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add     | Use the native directory picker. Recognize a root with `designkit.config.ts`, `designkit.root.tsx`, or `src/designkit.root.tsx`. Accept configured custom entries after the folder is trusted. Canonicalize paths and select the existing entry for a duplicate, including equivalent symlink or case aliases where the filesystem treats them as identical.                                                                      |
| Trust   | Explain that the selected folder can execute local code. Ask before loading config or rendering code. Remember approval for the canonical folder while it remains available at the same identity. If the app observes it missing or replaced, ask again before execution.                                                                                                                                                         |
| Switch  | Close the current Studio view and stop its watcher before starting the selected folder's worker. Keep the picker available during loading and after a failure. A newer selection supersedes an in-flight startup. Open the latest files on disk when returning.                                                                                                                                                                   |
| Restore | Remember the last active folder and the last valid Studio destination per folder, including an exact variant. Reopen the last active folder at launch only if it is still available and trusted. Fall back to the Studio workspace overview when a saved destination disappears. Keep canvas position through live reload where the page and frame still exist. Refit when returning from another folder or after an app restart. |
| Recover | Keep missing folders in the list. Offer **Retry**, **Locate Folder**, and **Remove from Studio** as appropriate. A relocated folder is validated and trusted again. Keep folder-specific diagnostics visible and let the user switch to another folder.                                                                                                                                                                           |
| Remove  | Delete the app's saved entry and its local view state. Leave the folder and its contents on disk. If it was active, show the repository picker with no active folder.                                                                                                                                                                                                                                                             |

A prepared folder has its project dependencies already installed. The app bundles the Designkit runtime and pinned export Chromium. A prepared supported workspace can preview and export offline without system Node, npm, Git, or a separate Chromium setup. For missing dependencies, show the failing folder and how to install them using its package manager outside the app. The initial compatibility gate covers the 0.4.0 starter, an existing root-level entry, and a supported config with a custom entry. Publish a compatibility claim only after testing it.

Saved threads and export state stay with their repository. Store registered paths, trust metadata, the active ID, and validated Studio route state in a versioned local file under Electron's `userData`. Write it atomically from the main process. Keep unsaved thread drafts in temporary view state through live reload. Switching, removing the active folder, and quitting ask before discarding a draft. Let in-flight exports and thread saves finish before tearing down their worker. While a configured local agent launcher is running, show its status and defer switching or closing until it exits so Studio can finish cleaning up its brief. Agents started outside Studio can keep editing any folder while the user switches.

## Architecture

- **Outer window.** Use Electron with a small bundled shell and one child `WebContentsView` for Studio. Ship a private workspace package. Keep the picker and native dialogs in the shell. Restrict its bridge to typed repository operations and verify the sender. Load Studio in a separate session with the renderer sandbox and context isolation enabled, Node integration disabled, and no desktop bridge. Restrict top-level navigation to the active Studio origin, deny popups and permission requests by default, and verify clipboard and explicit editor actions through narrow handlers. [Electron WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) · [Electron security](https://www.electronjs.org/docs/latest/tutorial/security)
- **Studio worker.** Start one Electron utility process for the active folder. Pass the canonical root, set its working directory to the root, and start the existing Studio server with port `0` so the OS chooses a loopback port. Reuse the server's request validation and the shared render and export paths. Report ready, errors, busy state, and shutdown through a typed main-to-worker channel. Keep preview code and user config out of the Electron main process. The worker executes trusted workspace code with local user permissions. [Electron utility process](https://www.electronjs.org/docs/latest/api/utility-process)
- **Studio integration.** Keep Studio's existing source watcher and origin-relative routes. Capture approved Studio route fields from top-level navigation. Persist temporary canvas and draft state through workspace reloads. Handle a config change through **Restart Studio** in the repository menu, using the same draft and operation checks as a switch. Keep variant navigation inside the view. In the desktop app, offer **Copy variant selector** with the current exact selector, since a temporary loopback URL expires with the session. Browser Studio retains its usual link behavior.
- **Packaging.** First prove a local macOS arm64 package outside the checkout. Ship worker files, Studio assets, Vite and native libraries, and pinned Playwright headless Chromium where they can be read or executed from the installed bundle. Use the existing Playwright version and render route for exports. The candidate path is Electron's bundled Node runtime. If a confirmed packaging or ABI issue rules it out, rerun the same proof with a bundled standalone Node worker and record the tradeoff before proceeding. Use Electron Forge for installers. Plan a macOS DMG first, then a Windows installer and a Linux package with their own launch and export gates. [Playwright browser installation](https://playwright.dev/docs/browsers) · [Electron Forge makers](https://www.electronforge.io/config/makers)

## Install the local macOS build

The local installer targets Apple silicon. From the Designkit checkout, use Node.js 22.17 or newer and pnpm 12.14.0:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @sashaangelm/studio-desktop make
```

Open the DMG printed by Forge and drag **Designkit Studio** to Applications. Open the app, choose **Add Folder**, and approve the trust prompt for the workspace you selected. A local build has an ad hoc signature and is intended for the machine that built it.

Run the workspace's package manager in the workspace folder to install its declared dependencies. For example, use `npm ci` if the folder has an npm lockfile. You can preview and export local assets offline after the dependencies are present. The installed app bundles its runtime and export browser.

The repository picker switches between workspaces. **Folder actions → Restart Studio** reloads `designkit.config.ts`. Use **Retry** after resolving an error and **Locate Folder** after moving a workspace. **Remove from Studio** removes the saved entry and leaves the workspace files in their folder.

To uninstall, quit Studio and move **Designkit Studio.app** to the Trash. To clear the folder list and trust decisions, also remove `~/Library/Application Support/Designkit Studio`. Your designs, threads, and exports stay with their workspaces.

You can find the Designkit and Electron licenses, Chromium notices, and dependency notices in the installed app's `Contents/Resources` folder.

## Install the local Debian build

Build on Debian amd64 with Node.js 22.17 or newer, pnpm 12.14.0, `dpkg`, and `fakeroot`. Use the same `pnpm install`, `pnpm build`, and `pnpm --filter @sashaangelm/studio-desktop make` commands shown above.

Install the generated `.deb` with `sudo apt install ./designkit-studio_0.7.0_amd64.deb` from the directory containing it. APT installs the package's shared-library dependencies, including GTK 3 and NSS. Launch **Designkit Studio** from the desktop menu or run `designkit-studio` in a desktop session that supports Chromium's sandbox. Folder setup and offline use follow the same steps as on macOS.

Use `sudo apt remove designkit-studio` to uninstall. To clear the folder list and trust decisions, also remove `${XDG_CONFIG_HOME:-$HOME/.config}/Designkit Studio`. Workspace files stay in their folders.

## Verified support

| Target | Status |
| --- | --- |
| macOS arm64 | Local installer and installed-app smoke on macOS 27.2.1 |
| Windows x64 | Installer and native verification pending |
| Debian 12 amd64 | Local `.deb` and installed-app smoke under x86-64 emulation |

Public macOS distribution requires a Developer ID signature and notarization. The local build uses ad hoc signing for verification. See the [verification log](DECISIONS.md#standalone-studio-d3-local-installer) and [Electron code signing documentation](https://www.electronjs.org/docs/latest/tutorial/code-signing).

[Implementation tasks in Linear](https://linear.app/plutform/project/designkit-687a18389d96)
