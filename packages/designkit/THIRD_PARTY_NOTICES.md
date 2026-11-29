# Third-party notices

Designkit's original code is MIT licensed. Dependencies, native libraries, the browser and the bundled font carry their own terms. Retain the notices that ship with those artifacts when redistributing them.

## Direct dependencies

These versions match the workspace lockfile. Projects supply React and React DOM as peer dependencies. The workspace and sample use the listed versions.

| Package    | Version | License    | Upstream                                              |
| ---------- | ------- | ---------- | ----------------------------------------------------- |
| React      | 19.3.1  | MIT        | [React](https://github.com/facebook/react)            |
| React DOM  | 19.3.1  | MIT        | [React](https://github.com/facebook/react)            |
| Chokidar   | 5.0.0   | MIT        | [Chokidar](https://github.com/paulmillr/chokidar)      |
| Commander  | 15.1.0  | MIT        | [Commander.js](https://github.com/tj/commander.js)    |
| Playwright | 1.65.1  | Apache-2.0 | [Playwright](https://github.com/microsoft/playwright) |
| Sharp      | 0.35.5  | Apache-2.0 | [Sharp](https://github.com/lovell/sharp)              |
| Vite       | 8.4.0   | MIT        | [Vite](https://github.com/vitejs/vite)                |
| Zod        | 4.6.7   | MIT        | [Zod](https://github.com/colinhacks/zod)              |

The workspace and authoring tools also use TypeScript 5.9.3 (Apache-2.0), ESLint 9.39.5, typescript-eslint 8.74.0, Prettier 3.10.1, Vitest 5.1.2, pnpm 12.14.0 and the Node and React type declarations (all MIT except TypeScript).

## Installed dependencies and native components

The installed production JavaScript dependency tree includes MIT, Apache-2.0, MPL-2.0, ISC, and BSD-3-Clause software. On every supported package target, consult the platform's actual resolved tree and its shipped notices. The current target's JavaScript inventory is available from `pnpm --filter @sashaangelm/designkit licenses list --prod`, with additional notices in the optional native packages selected by the package manager.

Chokidar uses readdirp 5.1.1, which is MIT licensed.

Among the native packages checked on Darwin arm64, the Rolldown 1.3.4 binding uses MIT, the Lightning CSS 1.33.0 package and its matching native binding use MPL-2.0, and the Sharp 0.35.5 binding uses Apache-2.0. The Sharp libvips bundle `@img/sharp-libvips-darwin-arm64@1.3.4` identifies as LGPL-3.0-or-later and includes libvips 8.18.7 plus platform-specific libraries. The bundle includes a licensing table in its README and the component versions in `versions.json`. [Rolldown](https://github.com/rolldown/rolldown) · [Lightning CSS](https://github.com/parcel-bundler/lightningcss) · [Sharp libvips](https://github.com/lovell/sharp-libvips)

## Chromium

The npm tarball installs Playwright as a dependency. The explicit `designkit setup` command obtains Playwright 1.65.1's pinned Chromium headless shell (browser version 159.0.8154.6, Playwright revision 1255). Chromium has a BSD-style license and contains components with additional notices. Keep the browser distribution's notices and consult Chromium's published credits when redistributing a browser copy. [Playwright browser downloads](https://playwright.dev/docs/browsers) · [Chromium license](https://chromium.googlesource.com/chromium/src/+/main/LICENSE) · [Chromium third-party credits policy](https://chromium.googlesource.com/chromium/src/+/main/docs/adding_to_third_party.md)

## Example assets

The bundled file `assets/space-grotesk-latin-700-normal.woff2` is the Latin Space Grotesk 700 face from `@fontsource/space-grotesk@5.3.0`. Copyright 2020 The Space Grotesk Project Authors. It is licensed under the SIL Open Font License 1.1, included alongside the file as `space-grotesk-OFL.txt`. The example's `orbit.svg` is original Designkit artwork under the project's MIT license. [Fontsource package](https://www.npmjs.com/package/@fontsource/space-grotesk/v/5.3.0) · [Space Grotesk OFL](https://github.com/floriankarsten/space-grotesk/blob/master/OFL.txt)

The Studio wordmark uses the Space Grotesk Latin 300 and 700 faces under the same SIL Open Font License 1.1. The license text is included in the packaged starter assets.
