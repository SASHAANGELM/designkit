# npm release

Designkit has two public packages. `@sashaangelm/designkit` provides the SDK and the `designkit` CLI. `@sashaangelm/create-designkit` supplies the initializer for `npm create @sashaangelm/designkit`. Both packages release together at the same version. The initializer and generated projects pin that SDK version.

## Prepare the release

Run from the repository root in a POSIX shell, such as macOS, Linux, or Git Bash. Install workspace dependencies with `pnpm install --frozen-lockfile`. Set the SDK, initializer, CLI, and starter dependency to the same release version.

```sh
pnpm release:prepare
```

Preparation validates the versions, runs lint, clears both generated `dist` directories, builds, typechecks, provisions Chromium, and runs the tests. After those checks pass, it saves both archives under the current release version. Use that directory for the packed starter smoke test below.

## Publish the release

Confirm hosted CI passed and the copyright attribution in the MIT license is correct. Sign in with `npm login --registry https://registry.npmjs.org/`. After maintainer approval, run the publish command. It finds the prepared archives for the current version automatically.

```sh
pnpm release:publish
```

Publication checks the exact version in the current package manifests and skips each package already available on npm. It uploads missing versions from the prepared archives and waits for the SDK to become available before uploading the initializer. Complete any npm two-factor prompts in the terminal. If an accepted upload is still pending when the command times out, check its npm status and rerun the same command. [npm publish-time scanning](https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/)

## 0.6.0 highlights

- Page view fits all frames in Flow and Grid. Click a frame to zoom in and double-click it to open Frame view.
- Frame view fits all variants at their native aspect ratios. Selecting a variant zooms to its artwork and opens its inspector on the same canvas. Exact links and side-by-side comparison remain available.
- Studio docks its sidebars between the header and footer and places zoom and fit controls in the footer. [Studio guide](SDK.md#studio)

## 0.5.0 highlights

- Declare `relationships` on a page to arrange its frames by navigation links and sibling connections in Studio. Switch between Flow and Grid and jump to related frames from the inspector. [Frame relationships guide](SDK.md#connect-frames-on-a-page)
- `list --json` includes declared relationships, and `check` reports invalid links with the page source location when available.
- Page pins reopen in the layout where they were placed. Earlier Studio versions omit page pins created in Flow because their thread schema predates the layout field.

## 0.3.1 highlights

- Studio adds collapsible Frames and Threads sections, a nested-frame list in focused view, and compact inspector actions. Collapsing Threads hides its canvas pins.
- Canvas navigation, fitting, and keyboard zoom and pan use the shared transition and respect reduced motion. Thread popups preserve unsaved text on outside clicks.
- Copied thread prompts include the pin context and conversation history with authors and timestamps.

## 0.3.0 highlights

- Studio supports pinned design threads with replies, resolution, and handoff to a configured local agent. The CLI can list threads and post agent replies. Each thread is stored in `.designkit/threads/<thread-id>.json` for sharing through Git. Thread files from earlier development builds are ignored.
- Studio can open a frame's source location in VS Code. The starter includes three sample projects with reusable artwork.
- The CLI adds `export --watch` and accounts for renderer changes when deciding whether to reuse images. New starters export to `output/`. In a 0.2.0 starter, `designkit migrate` previews the switch from `outputs/`, and `designkit migrate --apply` applies it while preserving existing exports.

## Try the packed release

Run this from the repository root with Node.js 22.17 or newer and pnpm 12.14.0. Run `pnpm release:prepare` first to create the archives.

```sh
version="$(node -p 'require("./packages/designkit/package.json").version')"
packs="$PWD/dist/releases/$version"
sdk="$packs/sashaangelm-designkit-$version.tgz"
initializer="$packs/sashaangelm-create-designkit-$version.tgz"
npm install --prefix "$packs/tools" "$sdk" "$initializer"
(cd "$packs/tools" && npm create --offline @sashaangelm/designkit "$packs/my-designs" -- --skip-setup --include-samples)
cd "$packs/my-designs"
npm install "$sdk"
npm run setup
npm run typecheck
npm run list -- --json
npm run check
npm run export -- --frame field-notes/social/launch --scale 2
```

Open `output/field-notes/social/launch@2x.png` to inspect the 2160 × 2160 starter export. The parent directory in `$packs` contains the two tarballs and the project.

If the SDK version is already public, run the packed initializer with automatic setup in a fresh directory.

```sh
(cd "$packs/tools" && npm create @sashaangelm/designkit "$packs/auto-setup" -- --yes --include-samples)
(cd "$packs/auto-setup" && npm run export -- --frame field-notes/social/launch --scale 2)
```

## Try the public release

Set `create_version` to the published version and create a fresh project.

```sh
cd "$(mktemp -d)"
npm create "@sashaangelm/designkit@$create_version" my-designs -- --yes --include-samples
cd my-designs
npm run export -- --frame field-notes/social/launch --scale 2
```

The image is at `output/field-notes/social/launch@2x.png` for releases using the singular default. Version 0.2.0 uses `outputs/`.
