# npm release

Designkit has two public packages. `@sashaangelm/designkit` provides the SDK and the `designkit` CLI. `@sashaangelm/create-designkit` supplies the initializer for `npm create @sashaangelm/designkit`. For 0.2.0, both packages release together. The initializer and generated projects pin the SDK at 0.2.0.

## 0.2.0 highlights

- Studio adds project, page, and frame views, floating panels, frame multi-selection, and exports scoped to the current view or selected frames.
- Exports reuse matching images and report which files were rendered or cached. Use `--force` to render again. Older per-image export metadata is migrated as images are re-exported.
- The initializer offers recommended setup or files only, with optional samples. New projects keep designs in `src/` and export to `outputs/`.

## Try the packed release

Run this from the repository root with Node.js 22.17 or newer and pnpm 12.14.0. The commands build and install the same tarballs used for publication, then create a starter project in a fresh temporary directory.

```sh
pnpm install --frozen-lockfile
pnpm build
packs="$(mktemp -d)"
sdk_version="$(node -p 'require("./packages/designkit/package.json").version')"
create_version="$(node -p 'require("./packages/create-designkit/package.json").version')"
sdk="$packs/sashaangelm-designkit-$sdk_version.tgz"
initializer="$packs/sashaangelm-create-designkit-$create_version.tgz"
pnpm --dir packages/designkit pack --pack-destination "$packs"
pnpm --dir packages/create-designkit pack --pack-destination "$packs"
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

## Publish the SDK and initializer

### 1. Verify the release

From the repository root, run the packed release walkthrough above in the same terminal session. Return to the repository root, run the checks below, and confirm that hosted CI passed on Linux, macOS, and Windows. Confirm the copyright attribution in the MIT license.

```sh
pnpm lint
pnpm typecheck
pnpm test
```

### 2. Sign in to npm

Enable two-factor authentication on your npm account. Sign in to the public registry and check that `whoami` returns `sashaangelm`. [npm two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication/)

```sh
registry=https://registry.npmjs.org/
npm login --registry "$registry"
npm whoami --registry "$registry"
```

Check the registry for both target versions. Before publication, querying either exact version should report that it is unavailable.

```sh
npm view "@sashaangelm/designkit@$sdk_version" version --registry "$registry" --prefer-online
npm view "@sashaangelm/create-designkit@$create_version" version --registry "$registry" --prefer-online
```

### 3. Inspect both archives

```sh
npm publish --dry-run --access public --registry "$registry" "$sdk"
npm publish --dry-run --access public --registry "$registry" "$initializer"
```

### 4. Publish in dependency order

After maintainer approval, publish the SDK first and wait until the registry returns its exact version. Then publish the initializer, which depends on that SDK version. Complete npm's authentication prompt if it appears. [npm publish documentation](https://docs.npmjs.com/cli/v11/commands/npm-publish/)

```sh
npm publish --access public --registry "$registry" "$sdk"
npm view "@sashaangelm/designkit@$sdk_version" version --registry "$registry" --prefer-online
```

Once the SDK version is visible, run:

```sh
npm publish --access public --registry "$registry" "$initializer"
npm view "@sashaangelm/create-designkit@$create_version" version --registry "$registry" --prefer-online
```

### 5. Create a project from the public release

```sh
cd "$(mktemp -d)"
npm create "@sashaangelm/designkit@$create_version" my-designs -- --yes --include-samples
cd my-designs
npm run export -- --frame field-notes/social/launch --scale 2
```

The image is at `output/field-notes/social/launch@2x.png` for releases using the singular default. Version 0.2.0 uses `outputs/`.
