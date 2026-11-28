# npm release

Version 0.1.0 includes two public packages. `@sashaangelm/designkit` provides the SDK and the `designkit` CLI. `@sashaangelm/create-designkit` supplies the initializer for `npm create @sashaangelm/designkit`. The initializer and generated starter use the matching SDK release.

## Try the packed release

Run this from the repository root with Node.js 22.17 or newer and pnpm 12.14.0. The commands build and install the same tarballs used for publication, then create a starter project in a fresh temporary directory.

```sh
pnpm install --frozen-lockfile
pnpm build
packs="$(mktemp -d)"
pnpm --dir packages/designkit pack --pack-destination "$packs"
pnpm --dir packages/create-designkit pack --pack-destination "$packs"
npm install --prefix "$packs/tools" "$packs/sashaangelm-designkit-0.1.0.tgz" "$packs/sashaangelm-create-designkit-0.1.0.tgz"
(cd "$packs/tools" && npm create --offline @sashaangelm/designkit "$packs/my-designs")
cd "$packs/my-designs"
npm install "$packs/sashaangelm-designkit-0.1.0.tgz"
npm run setup
npm run typecheck
npm run list -- --json
npm run check
npm run export -- --frame field-notes/social/launch --scale 2
```

Open `output/field-notes/social/launch@2x.png` to inspect the 2160 × 2160 starter export. The parent directory in `$packs` contains the two tarballs and the project.

## Publish version 0.1.0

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

Check both names. A 404 means the package is absent from public results. If version 0.1.0 is already listed, check what was published before continuing.

```sh
npm view @sashaangelm/designkit versions --registry "$registry"
npm view @sashaangelm/create-designkit versions --registry "$registry"
```

### 3. Inspect the archives

```sh
npm publish --dry-run --access public --registry "$registry" "$packs/sashaangelm-designkit-0.1.0.tgz"
npm publish --dry-run --access public --registry "$registry" "$packs/sashaangelm-create-designkit-0.1.0.tgz"
```

### 4. Publish the SDK, then the initializer

After maintainer approval, run the commands one at a time. Complete npm's authentication prompt if it appears. Wait for the SDK lookup to return `0.1.0` before publishing the initializer, which depends on that exact SDK version. [npm scoped public package documentation](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/)

```sh
npm publish --access public --registry "$registry" "$packs/sashaangelm-designkit-0.1.0.tgz"
npm view @sashaangelm/designkit@0.1.0 version --registry "$registry"
npm publish --access public --registry "$registry" "$packs/sashaangelm-create-designkit-0.1.0.tgz"
npm view @sashaangelm/create-designkit@0.1.0 version --registry "$registry"
```

### 5. Create a project from the public release

```sh
cd "$(mktemp -d)"
npm create @sashaangelm/designkit@0.1.0 my-designs
cd my-designs
npm install
npm run setup
npm run export -- --frame field-notes/social/launch --scale 2
```

The image is at `output/field-notes/social/launch@2x.png`.
