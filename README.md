# Designkit

**Design with code. Export anywhere.**

A local-first, open-source design framework for developers and AI agents. Create visual assets with React, preview them in Studio, and export them from your terminal.

React · TypeScript · Local-first · MIT License · AI-ready

## Start a new design project

```sh
npm create @sashaangelm/designkit@latest
```

Choose a folder name, a setup option, and whether to include sample designs. You can also pass the folder name after the command. The recommended setup installs npm dependencies and Chromium, initializes Git, and makes an initial commit when Git has an author name and email configured. Keep `@latest` in the command so npm uses the current initializer. Older cached versions can require a folder argument.

When setup finishes, enter the project folder and start Studio to preview the starter design.

```sh
cd name-of-your-project
npm run studio
```

If your browser stays closed, open the URL printed in the terminal. Press Ctrl+C to stop Studio before running the export command in the same terminal.

The initializer requires Node.js 22.17 or newer and npm. Use `-- --yes` for recommended setup without prompts, `-- --skip-setup` for files only, and `-- --include-samples` to add demo projects. Combine flags after a single `--`. To try changes from this checkout, follow the [local package walkthrough](docs/RELEASE.md#try-the-packed-release).

Make social posts, banners, and other graphics with React and CSS, and keep the source in Git. Studio updates as you save your code, and the CLI exports PNG, JPEG, WebP, WebM, or MP4 files. After installing dependencies and Chromium, you can work offline with local fonts and images.

### Open a folder in the desktop app

Designkit Studio can also run as a local desktop app on macOS arm64 and Debian amd64. Build and install the local package, open **Designkit Studio**, then choose **Add Folder** and select a Designkit workspace with its dependencies installed. The app remembers trusted folders and runs preview and export with its bundled runtime. [Build, install, and support details](docs/DESKTOP.md#install-the-local-macos-build)

### Export your first image

```sh
npm run export -- --frame workspace/main/blank --scale 2
```

The blank starter writes `output/workspace/main/blank@2x.png` at 2160 × 2160 pixels. Starters generated with version 0.2.0 use `outputs/`. If you included samples, try the selector `field-notes/social/launch`.

Run the same export again after editing. Designkit reuses a matching image, or renders a new one if the tracked image is missing or has changed. Use `--force` to render every selected image and allow replacing existing files at the selected output paths. Studio uses the same default behavior and reports whether it rendered or reused the image before opening the containing folder. Use `npx designkit export-status --frame workspace/main/blank --json` to check freshness from the terminal without Chromium.

### Make it your own

With Studio running, edit `src/designkit.root.tsx` and save to update the preview. Select a frame and use the **Open in editor** icon beside **Copy source location** in the inspector to jump to its declaration in VS Code.

### Browse and compare variants

Declare an original and its revisions with `<Variant>` in your frame. Studio previews the active artwork on the page. Click a frame to zoom to it. Double-click to open its variant canvas. Click any variant to zoom to its artwork and open its inspector. You can also compare two variants or copy a link to an exact version. Use the arrow keys to navigate the canvas or sidebar, and Ctrl/Command + K to search the workspace. [Frame history and keyboard controls](docs/SDK.md#author-frame-history)

Preview an export with `npm run export -- --dry-run --frame workspace/main/blank --json` to check the destination, dimensions, and whether Designkit would render, reuse, or block it.

### Animate a story and export a video

Build screens as `<Scene>` elements inside a `<Story>`. Scenes change after a set time or when someone clicks. Add a `timeline` to script the clicks, then choose **Play** in Studio to watch it, or **Interact** to try it yourself.

```sh
npm run export -- --frame game/perks/story --format mp4
npm run export -- --frame game/perks/story --strip 8
```

The second command puts eight moments into one image, which is useful for agents and quick reviews. [Motion guide](docs/SDK.md#animate-a-frame) · [Example](examples/basic/src/story.example.tsx)

### Give an agent feedback on a design

Choose the **Create thread** or **Place pin** icon beside **Threads** in the left sidebar, then click a frame or an empty part of the page. Open a thread from the sidebar or its canvas pin to read and reply in a popup. Open **Thread actions** in the popup to copy an agent brief, run the thread in a configured local agent, or resolve it. Resolved threads move into the collapsed **Resolved** group. [Local launcher setup](docs/SDK.md#run-threads-in-a-local-agent)

Studio saves each conversation in `.designkit/threads/<thread-id>.json` and picks up changes from disk while the sidebar is open. Commit those files to share the conversation through Git. Drag a pin to reposition it or use **Move pin** to reattach a thread. Agents can read the conversation with `npx designkit threads list --json` and post a labeled reply with `npx designkit threads reply <thread-id> --body-file <path>`.

### Explore the sample projects

The [packed checkout walkthrough](docs/RELEASE.md#try-the-packed-release) creates a project with three demos using `-- --include-samples`. Each has two pages to explore in Studio.

| Project     | Pages                    | Reusable artwork                                                                                                        |
| ----------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Field Notes | Social Media, Editorial  | One issue renders as a square post, portrait story, and wide banners. The same badge frame is also a standalone export. |
| Signal Room | Announcements, Event Kit | Shared event details and a session stamp appear on banners, posters, tickets, and signs.                                |
| Switchback  | Trail Guides, Wayfinding | Trail data and marker frames drive cards, posters, and trailhead signs.                                                 |

Edit the issue headline once in `src/designs/social.design.tsx` and export all three campaign formats in one run.

```sh
npm run export -- --frame field-notes/social/launch --frame field-notes/social/story --frame field-notes/editorial/newsletter
```

| File or folder           | What goes there                                  |
| ------------------------ | ------------------------------------------------ |
| `src/designkit.root.tsx` | Entry component that declares projects and pages |
| `src/designs/`           | Imported page and artwork components             |
| `src/styles/`            | CSS for your designs                             |
| `src/assets/`            | Local images and fonts                           |
| `designkit.config.ts`    | Workspace settings, such as export defaults      |
| `output/`                | Generated image files                            |

Run `npm run list` to find frame IDs and `npm run check` to validate your designs. Add `--format jpeg` or `--format webp` to the export command to change the image format.

## Add another design

A **project** groups pages, a **page** groups related designs, and a **frame** is a fixed-size canvas you can export as an image. The default component in `src/designkit.root.tsx` declares the hierarchy. This example shows a complete entry with one project. In the starter, add the new `<Project>` inside its existing `<Root>`.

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

### Test local Studio changes

Build from the Designkit checkout, then run the built CLI from your design repository. It uses the Designkit SDK from the checkout for preview and export. Your design project's other dependencies should already be installed.

```sh
cd /path/to/designkit
pnpm build
cd /path/to/design-repo
node /path/to/designkit/packages/designkit/dist/cli.js studio
```

This workflow requires no npm publish or dependency update in the design repository. After editing Studio itself, rebuild and restart it. Edits to design source still reload in the running Studio. From the Designkit checkout, run `pnpm test tests/studio.test.ts` after building to exercise the UI in Chromium.

The built CLI also supports `export --watch`. It regenerates matching images as you save design changes. Press Ctrl+C to stop.

## Add Designkit to an existing React project

From your React project's root, install Designkit and initialize it.

```sh
npm install @sashaangelm/designkit
npx designkit init
npx designkit setup
npx designkit check
```

`init` adds missing starter files and preserves your existing files, including `package.json` and its scripts. Use `npx designkit studio` to preview and `npx designkit export --frame field-notes/social/launch` to export the starter if it was added.

## Upgrade an existing Designkit project

After installing a Designkit release that includes `migrate`, run these commands from your design project's root.

```sh
npx designkit migrate
npx designkit migrate --apply
npx designkit check
```

The first command previews the changes. Use `--apply` when you’re ready to write them. The migration for the 0.2.0 starter switches new exports to `output/` and leaves existing images in `outputs/`. Run the command once per design repository. [Migration reference](docs/SDK.md#upgrade-an-existing-workspace)

## Troubleshooting and reference

- **Chromium reports missing libraries on Linux.** From the Designkit repository root, run `pnpm --filter @sashaangelm/designkit exec playwright install-deps chromium`. [Playwright system dependencies](https://playwright.dev/docs/browsers#install-system-dependencies)
- **A frame ID is hard to find.** Run `npm run list -- --json` in a generated project to see selectors and frame declarations with file, line, and column where available.
- **Working on Designkit itself?** CI runs `pnpm lint` and `pnpm test:unit`. For full local verification, run `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test`. Run `node scripts/benchmark.mjs` after building to measure 1, 10, and 100 frame exports on your machine. [Technical design](docs/TECHNICAL_DESIGN.md) · [Requirements](docs/PRD.md) · [Milestones and tasks in Linear](https://linear.app/plutform/project/designkit-687a18389d96) · [Implementation decisions](docs/DECISIONS.md)

Designkit executes project code, so run it in repositories you trust. Preview and export use the same rendering code. Browser and font rendering can vary by operating system.

[MIT license](LICENSE) · [Third-party notices](packages/designkit/THIRD_PARTY_NOTICES.md)
