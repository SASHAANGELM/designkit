# npm release

Designkit has two public packages. `@sashaangelm/designkit` provides the SDK and the `designkit` CLI. `@sashaangelm/create-designkit` supplies the initializer for `npm create @sashaangelm/designkit`. Both packages release together at the same version. The initializer and generated projects pin that SDK version.

## Publish from a Git tag

Set up [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) in the npm settings for both `@sashaangelm/designkit` and `@sashaangelm/create-designkit`. Choose **GitHub Actions**, enter `SASHAANGELM` as the owner and `designkit` as the repository, and use `publish.yml` as the workflow filename. Enable direct `npm publish` and leave the environment blank. Add the workflow to the repository before configuring npm. npm requires the first successful publish within two days of creating the trusted publisher.

Tag a commit containing the workflow with an unused stable version, then push that tag. For example, if `v0.8.0` is the next release:

```sh
git tag -a v0.8.0 -m "Release 0.8.0"
git push origin v0.8.0
```

The tag supplies the version for both package manifests and the starter's SDK pin in the runner checkout. The CLI reads its version from its package manifest. The workflow tests and packs that checkout, then publishes the SDK followed by the initializer using OIDC.

Branch pushes and pull requests run verification. Pushing a new stable version tag or updating one to point to a different commit triggers release from the tagged commit. For a failed release whose version is still unused on npm, you can move the tag to the fix commit and push the updated tag. Keep tags for published versions on their original commits.

## Prepare a release locally

Run from the repository root in a POSIX shell, such as macOS, Linux, or Git Bash. Install workspace dependencies with `pnpm install --frozen-lockfile`. To preview a release version locally, run `node scripts/set-release-version.mjs v0.8.0` in a scratch checkout before preparing it.

```sh
pnpm release:prepare
```

Preparation validates the versions and runs the same lint and unit test commands as push and pull-request CI. It then builds both packages from clean `dist` directories, verifies the CLI version, and saves both archives under the current release version. Run `pnpm typecheck` and `pnpm test` separately for workspace typechecking and integration coverage. Use the archives for the packed starter smoke test below.

## Publish a prepared release manually

Confirm hosted CI passed and the copyright attribution in the MIT license is correct. Sign in with `npm login --registry https://registry.npmjs.org/`. After maintainer approval, run the publish command. It finds the prepared archives for the current version automatically.

```sh
pnpm release:publish
```

Publication checks the exact version in the current package manifests and skips each package already available on npm. It uploads missing versions from the prepared archives and waits for the SDK to become available before uploading the initializer. Complete any npm two-factor prompts in the terminal. If an accepted upload is still pending when the command times out, check its npm status and rerun the same command. [npm publish-time scanning](https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/)

## 0.8.0 highlights

- Build animated, interactive stories with `<Story>`, `<Scene>`, and `useStory()`. A frame's `timeline` can wait, click, type, check text, and name moments. [Animation guide](SDK.md#animate-a-frame)
- Play a frame in Studio. **Timeline** runs the script with pause, seek, marks, and speed. **Interact** lets you use the frame yourself.
- Export WebM or MP4 with `--format`, a single moment with `--at`, or a film strip with `--strip`. Video has no sound yet. MP4 depends on H.264 support in the installed Chromium. [Limits](MOTION.md#limits)

**Before you upgrade:**

- Still exports now show the end of finite animations. Images can change if your artwork contains motion that earlier versions removed.
- `list` reads the catalog only and is much faster on large projects. Use `list --nested` to include nested frames, and `check` to find artwork that fails to render.

## 0.7.0 highlights

- Group related frames in Studio Flow. Each group uses its own relationships for layout and has a named canvas boundary. Frame selectors stay the same.
- Follow directed links between pages. Studio shows the remote page and frame at both ends and selects the exact frame when you follow a link. [Flow authoring guide](SDK.md#connect-frames-on-a-page)
- Build local installers for Designkit Studio on macOS arm64 or Debian amd64. The app opens prepared workspaces, remembers trusted folders, and bundles its preview and export runtime. [Desktop installation](DESKTOP.md)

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
