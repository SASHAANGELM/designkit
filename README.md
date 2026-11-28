# Designkit

Designkit turns React, TypeScript, HTML and CSS into PNG, JPEG and WebP assets. Author in ordinary source files, inspect designs in a local read-only Studio, and export from the CLI or Studio. Once npm dependencies and the pinned Chromium binary are installed, projects that use local assets can run offline.

## Run the workspace example

Use Node 22.17 or newer and the pnpm version in the root package manifest.

```sh
pnpm install --frozen-lockfile
pnpm build
cd examples/basic
node ../../packages/designkit/dist/cli.js setup
node ../../packages/designkit/dist/cli.js list --json
node ../../packages/designkit/dist/cli.js check
node ../../packages/designkit/dist/cli.js export --frame social/launch --scale 2
node ../../packages/designkit/dist/cli.js studio
```

The export writes `examples/basic/output/social/launch@2x.png` at 2160 × 2160 pixels. To regenerate it at the same path, pass `--overwrite`. Edit the headline in `designs/social.design.tsx` while Studio is open to see the source reload.

On Linux, Chromium may need operating system libraries. From the workspace root, use `pnpm --filter designkit exec playwright install-deps chromium` if required by your distribution. See the [Playwright browser documentation](https://playwright.dev/docs/browsers#install-system-dependencies).

## Scaffold a separate project

This release candidate uses local npm tarballs. The working name `designkit` is already registered on npm by another project. Run the commands below from the workspace root to use the packages built here.

```sh
pnpm install --frozen-lockfile
pnpm build
packs="$(mktemp -d)"
pnpm --dir packages/designkit pack --pack-destination "$packs"
pnpm --dir packages/create-designkit pack --pack-destination "$packs"
npm install --prefix "$packs/tools" "$packs/designkit-0.1.0.tgz" "$packs/create-designkit-0.1.0.tgz"
node "$packs/tools/node_modules/create-designkit/dist/index.js" ../my-designs
cd ../my-designs
mkdir .designkit
cp "$packs/designkit-0.1.0.tgz" .designkit/
npm install ./.designkit/designkit-0.1.0.tgz
npm run setup
npm run check
npm run export -- --frame social/launch --scale 2
npm run studio
```

For an existing React project, install the SDK tarball there and run `npx designkit init`. Init adds missing starter files and preserves existing files, including your manifest and scripts. You can run the CLI directly with `npx designkit list`, `npx designkit check` and `npx designkit export` once the local package is installed.

## Author an artboard

```tsx
import { defineFrame, definePage, Stack, Text } from "designkit";

const launch = defineFrame({
  id: "launch",
  name: "Launch post",
  width: 1080,
  height: 1080,
  background: "#132b24",
  render: () => (
    <Stack padding={72}>
      <Text style={{ color: "#e9ffc2", fontSize: 96 }}>
        Make room for ideas.
      </Text>
    </Stack>
  ),
});

export default definePage({
  id: "social",
  name: "Social Media",
  frames: [launch],
});
```

Save it as `designs/social.design.tsx`. The stable CLI selector is `social/launch`.

## Reference and verification

- [SDK, configuration, CLI and Studio](docs/SDK.md)
- [Requirements](docs/PRD.md), [technical design](docs/TECHNICAL_DESIGN.md) and [milestone tasks](docs/tasks/README.md)
- [Implementation decisions and milestone results](docs/DECISIONS.md)
- [License](LICENSE) and [third-party notices](packages/designkit/THIRD_PARTY_NOTICES.md)

In the workspace, run `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test` after setup. Run `node scripts/benchmark.mjs` after building to measure 1, 10 and 100 frame exports on your machine.

Designkit runs trusted project code. Keep Studio on loopback and use local assets for reproducible headless exports. Studio and export share a render document. HTML/CSS, browser and font rendering can differ by operating system.
