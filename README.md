<h1 align="center">
  <a href="#start-a-new-design-project"><img src="docs/readme-header.svg" width="768" alt="Designkit. Design with code. Export anywhere. Start a new design project."></a>
</h1>

Make social posts, banners, and other graphics with React and CSS, and keep the source in Git. Studio updates as you save your code, and the CLI exports PNG, JPEG, or WebP files. After installing dependencies and Chromium, you can work offline with local fonts and images.

## Start a new design project

You'll need Git to clone the repository, Node.js 22.17 or newer (including npm), and pnpm 12.14.0 to build Designkit.

This release candidate is distributed as a local package archive. The `designkit` name on the public npm registry belongs to a different project, so use the archive built below.

### 1. Build Designkit

If you already have this repository on your machine, open a terminal in its root and start at `pnpm install`.

```sh
git clone https://github.com/SASHAANGELM/designkit.git
cd designkit
pnpm install --frozen-lockfile
pnpm build
```

### 2. Create and set up your project

From the Designkit repository root, run the following commands. They create a sibling folder called `my-designs` and save a copy of the built package in that project's `.designkit/` directory. Use a new or empty folder for your project.

```sh
node packages/create-designkit/dist/index.js ../my-designs
mkdir ../my-designs/.designkit
npm pack ./packages/designkit --pack-destination ../my-designs/.designkit
cd ../my-designs
npm install ./.designkit/designkit-0.1.0.tgz
npm run setup
```

`npm run setup` installs the version of Chromium that Designkit uses to render images. Run the remaining project commands from `my-designs`.

### 3. Export your first image

```sh
npm run export -- --frame social/launch --scale 2
```

Open `output/social/launch@2x.png` to see the result. The starter frame is 1080 × 1080 pixels, so exporting at 2× produces a 2160 × 2160 image. Add `--overwrite` when you're ready to replace that file.

### 4. Make it your own

Run `npm run studio` to open the local preview. If your browser stays closed, open the URL printed in the terminal. In your editor, open `designs/social.design.tsx`, change the “Make room for ideas.” headline, and save. The preview updates automatically. Edit `styles/social.css` to change the colors or layout. Press Ctrl+C to stop Studio.

| File or folder        | What goes there                                       |
| --------------------- | ----------------------------------------------------- |
| `designs/`            | Design pages and their frames in `*.design.tsx` files |
| `styles/`             | CSS for your designs                                  |
| `assets/`             | Local images and fonts                                |
| `designkit.config.ts` | Project settings, such as export defaults             |
| `output/`             | Generated image files                                 |

Run `npm run list` to find frame IDs and `npm run check` to validate your designs. Add `--format jpeg` or `--format webp` to the export command to change the image format.

## Add another design

A **page** groups related designs. A **frame** is a fixed-size canvas that you can export as an image. Each `*.design.tsx` file default-exports one page, which can contain multiple frames. A frame's CLI selector combines its page ID and frame ID.

For example, save this as `designs/announcements.design.tsx` in your project.

```tsx
import { defineFrame, definePage } from "designkit";

const banner = defineFrame({
  id: "banner",
  name: "Newsletter banner",
  width: 1200,
  height: 630,
  background: "#132b24",
  render: () => (
    <h1 style={{ padding: 72, color: "#e9ffc2", fontSize: 96 }}>
      Our next issue is out.
    </h1>
  ),
});

export default definePage({
  id: "announcements",
  name: "Announcements",
  frames: [banner],
});
```

Export it with `npm run export -- --frame announcements/banner`. You can use regular HTML elements, your own React components, and Designkit's layout helpers in the same frame. [SDK and CLI reference](docs/SDK.md)

## Try the example in this repository

![Starter design showing orbital artwork and the headline “Make room for ideas.”](tests/fixtures/social-launch-linux.png)

If you want to explore before creating a project, build Designkit as shown above, then run these commands from the repository root.

```sh
cd examples/basic
node ../../packages/designkit/dist/cli.js setup
node ../../packages/designkit/dist/cli.js export --frame social/launch --scale 2
node ../../packages/designkit/dist/cli.js studio
```

The image appears at `examples/basic/output/social/launch@2x.png`.

## Add Designkit to an existing React project

From your React project's root, install the local `designkit-0.1.0.tgz` package with `npm install /absolute/path/to/designkit-0.1.0.tgz`, then run:

```sh
npx designkit init
npx designkit setup
npx designkit check
```

`init` adds missing starter files and preserves your existing files, including `package.json` and its scripts. Use `npx designkit studio` to preview and `npx designkit export --frame social/launch` to export the starter if it was added.

## Troubleshooting and reference

- **Chromium reports missing libraries on Linux.** From the Designkit repository root, run `pnpm --filter designkit exec playwright install-deps chromium`. [Playwright system dependencies](https://playwright.dev/docs/browsers#install-system-dependencies)
- **A frame ID is hard to find.** Run `npm run list -- --json` in a generated project to see the selectors and their source files.
- **Working on Designkit itself?** From the repository root, run `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test`. Run `node scripts/benchmark.mjs` after building to measure 1, 10, and 100 frame exports on your machine. [Technical design](docs/TECHNICAL_DESIGN.md) · [Requirements](docs/PRD.md) · [Milestone tasks](docs/tasks/README.md) · [Implementation decisions](docs/DECISIONS.md)

Designkit executes project code, so run it in repositories you trust. Preview and export use the same rendering code. Browser and font rendering can vary by operating system.

[MIT license](LICENSE) · [Third-party notices](packages/designkit/THIRD_PARTY_NOTICES.md)
