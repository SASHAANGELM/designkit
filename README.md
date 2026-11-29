# Designkit

**Design with code. Export anywhere.**

A local-first, open-source design framework for developers and AI agents. Create visual assets with React, preview them in Studio, and export them from your terminal.

React · TypeScript · Local-first · MIT License · AI-ready

## Start a new design project

```sh
npm create @sashaangelm/designkit name-of-your-project
```

This creates a `name-of-your-project` folder, adds the starter files, installs the npm dependencies, and sets up Chromium for image exports.

When setup finishes, enter the project folder and start Studio to preview the starter design.

```sh
cd name-of-your-project
npm run studio
```

If your browser stays closed, open the URL printed in the terminal. Press Ctrl+C to stop Studio before running the export command in the same terminal.

The initializer requires Node.js 22.17 or newer and npm. To create only the starter files, append `-- --skip-setup` to the `npm create` command. To try changes from this checkout, follow the [local package walkthrough](docs/RELEASE.md#try-the-packed-release).

Make social posts, banners, and other graphics with React and CSS, and keep the source in Git. Studio updates as you save your code, and the CLI exports PNG, JPEG, or WebP files. After installing dependencies and Chromium, you can work offline with local fonts and images.

### Export your first image

```sh
npm run export -- --frame field-notes/social/launch --scale 2
```

Open `output/field-notes/social/launch@2x.png` to see the result. The starter frame is 1080 × 1080 pixels, so exporting at 2× produces a 2160 × 2160 image. Add `--overwrite` when you're ready to replace that file.

### Make it your own

With Studio running, open `designs/social.design.tsx` in your editor, change the “Make room for ideas.” headline, and save. The preview updates automatically. Edit `styles/social.css` to change the colors or layout.

| File or folder        | What goes there                                  |
| --------------------- | ------------------------------------------------ |
| `designkit.root.tsx`  | Entry component that declares projects and pages |
| `designs/`            | Imported page and artwork components             |
| `styles/`             | CSS for your designs                             |
| `assets/`             | Local images and fonts                           |
| `designkit.config.ts` | Workspace settings, such as export defaults      |
| `output/`             | Generated image files                            |

Run `npm run list` to find frame IDs and `npm run check` to validate your designs. Add `--format jpeg` or `--format webp` to the export command to change the image format.

## Add another design

A **project** groups pages, a **page** groups related designs, and a **frame** is a fixed-size canvas you can export as an image. The default component in `designkit.root.tsx` declares the hierarchy. This example shows a complete entry with one project. In the starter, add the new `<Project>` inside its existing `<Root>`.

```tsx
import { Frame, Page, Project, Root } from "@sashaangelm/designkit";

export default function App() {
  return (
    <Root>
      <Project id="newsletter" name="Newsletter">
        <Page id="announcements" name="Announcements">
          <Frame
            id="banner"
            name="Newsletter banner"
            width={1200}
            height={630}
            background="#132b24"
          >
            <h1 style={{ padding: 72, color: "#e9ffc2", fontSize: 96 }}>
              Our next issue is out.
            </h1>
          </Frame>
        </Page>
      </Project>
    </Root>
  );
}
```

Export it with `npm run export -- --frame newsletter/announcements/banner`. You can import page components into the entry and use regular HTML, React components, and Designkit layout helpers inside each frame. [SDK and CLI reference](docs/SDK.md)

## Try the example in this repository

![Starter design showing orbital artwork and the headline “Make room for ideas.”](tests/fixtures/social-launch-linux.png)

From a clone of this repository, run these commands with Node.js 22.17 or newer and pnpm 12.14.0.

```sh
pnpm install --frozen-lockfile
pnpm build
cd examples/basic
node ../../packages/designkit/dist/cli.js setup
node ../../packages/designkit/dist/cli.js export --frame field-notes/social/launch --scale 2
node ../../packages/designkit/dist/cli.js studio
```

The image appears at `examples/basic/output/field-notes/social/launch@2x.png`.

## Add Designkit to an existing React project

From your React project's root, install Designkit and initialize it.

```sh
npm install @sashaangelm/designkit
npx designkit init
npx designkit setup
npx designkit check
```

`init` adds missing starter files and preserves your existing files, including `package.json` and its scripts. Use `npx designkit studio` to preview and `npx designkit export --frame field-notes/social/launch` to export the starter if it was added.

## Troubleshooting and reference

- **Chromium reports missing libraries on Linux.** From the Designkit repository root, run `pnpm --filter @sashaangelm/designkit exec playwright install-deps chromium`. [Playwright system dependencies](https://playwright.dev/docs/browsers#install-system-dependencies)
- **A frame ID is hard to find.** Run `npm run list -- --json` in a generated project to see the selectors and their source files.
- **Working on Designkit itself?** From the repository root, run `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test`. Run `node scripts/benchmark.mjs` after building to measure 1, 10, and 100 frame exports on your machine. [Technical design](docs/TECHNICAL_DESIGN.md) · [Requirements](docs/PRD.md) · [Milestone tasks](docs/tasks/README.md) · [Implementation decisions](docs/DECISIONS.md)

Designkit executes project code, so run it in repositories you trust. Preview and export use the same rendering code. Browser and font rendering can vary by operating system.

[MIT license](LICENSE) · [Third-party notices](packages/designkit/THIRD_PARTY_NOTICES.md)
