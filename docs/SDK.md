# Designkit reference

Run the CLI from the design project root using the executable installed from the Designkit package. The checkout uses `designkit` and `create-designkit` as working names. The public npm registry already has a package named `designkit`. Use the local installation steps in the project README. [Local quickstart](../README.md)

## Author a design

Default-export an app component from `designkit.root.tsx`. Inside its single `<Root>`, declare projects, pages, and artboards with JSX. Projects and pages take `id` and `name` props. An artboard also takes positive integer `width` and `height` in CSS pixels. Optional `background` accepts a CSS background value, and `x` and `y` set Studio canvas coordinates.

```tsx
import { Frame, Page, Project, Root, Stack, Text } from "@sashaangelm/designkit";

export default function App() {
  return (
    <Root>
      <Project id="field-notes" name="Field Notes">
        <Page id="social" name="Social Media">
          <Frame
            id="launch"
            name="Launch post"
            width={1080}
            height={1080}
            background="#172e29"
            exports={[{ format: "png" }, { format: "png", scale: 2 }]}
          >
            <Stack padding={72} gap={24} style={{ color: "white" }}>
              <Text style={{ fontSize: 72 }}>Make room for ideas.</Text>
              <Frame
                id="badge"
                name="Field notes badge"
                width={264}
                height={56}
              >
                Field notes
              </Frame>
            </Stack>
          </Frame>
        </Page>
      </Project>
    </Root>
  );
}
```

Projects, pages, and artboards can come from imported components and fragments. Keep those components synchronous and use layout wrappers inside each artboard. Discovery reads the initial React commit, so declare catalog entries during that render. Designkit loads the entry's imports, including shared CSS. Scope design styles to the relevant artwork.

Use normal React components and hooks inside an artboard. Import CSS from the design file and local image URLs from assets. Author local fonts with a CSS `@font-face`. The example uses a bundled WOFF2 and SVG. [Example design](../examples/basic/designs/social.design.tsx)

| Primitive                 | DOM and styling                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Root`, `Project`, `Page` | Organize the catalog. They render their children without adding layout wrappers to the artboard document.                                                                                               |
| `Frame`                   | A relatively positioned, border-box `div` with hidden overflow by default. Nested frames accept CSS dimensions and standard `style` and `className` props. Add `id` to select or export a nested frame. |
| `Stack`                   | A flex `div` with horizontal or vertical direction, gap, padding, alignment, and justification.                                                                                                         |
| `Group`                   | A neutral `div`.                                                                                                                                                                                        |
| `Text`                    | An inline `span` with normal CSS typography.                                                                                                                                                            |
| `Image`                   | A native `img` with required `src` and `alt`. Use empty alt text for decorative artwork.                                                                                                                |
| `Rectangle`               | A border-box `div` with width, height, and background props.                                                                                                                                            |
| `Ellipse`                 | A rectangle with a 50% border radius by default.                                                                                                                                                        |

Project IDs are unique in the root. Page IDs are unique in their project. Artboard IDs are unique in a page. Nested frame IDs are unique across the containing artboard, including across multiple levels of JSX nesting. IDs match `[a-zA-Z0-9][a-zA-Z0-9_-]*`. Display names can contain Unicode and change independently of IDs. Select an artboard with `project/page/frame` or an identified nested frame with `project/page/frame/nested`. An anonymous frame acts as a layout container.

## Configure a project

Optionally add `designkit.config.ts` with a default-exported object. All paths are relative to the project root. Restart Studio after changing this file.

```ts
import type { ProjectConfig } from "@sashaangelm/designkit";

export default {
  entry: "designkit.root.tsx",
  output: "output",
  globalCss: "styles/global.css",
  studio: { port: 4173 },
  export: { format: "png", scale: 1 },
  concurrency: 2,
} satisfies ProjectConfig;
```

| Key           | Default and behavior                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| `entry`       | `designkit.root.tsx`. Path to the app component inside the workspace.                                        |
| `output`      | `output`. Export destination within the project. Output paths containing symlinked directories are rejected. |
| `globalCss`   | Omitted. If set, the file must exist inside the project and loads in each artboard document.                 |
| `studio.port` | Available local port. A specified port must be an integer from 1 to 65535.                                   |
| `export`      | `{ format: "png", scale: 1 }`. The project's default preset.                                                 |
| `concurrency` | `2`. Maximum concurrent capture work, from 1 to 8.                                                           |

## CLI

```sh
create-designkit my-designs
designkit init
designkit setup
designkit doctor --json
designkit list --json
designkit check --json
designkit studio --no-open
designkit studio --port 4173
designkit export --all
designkit export --project field-notes
designkit export --page field-notes/social
designkit export --frame field-notes/social/launch --frame field-notes/social/launch/badge --json
designkit export --frame field-notes/social/launch --format webp --scale 2 --quality 90
```

- `create-designkit <directory>` creates a starter project in an absent or empty directory. Install its dependencies and run browser setup afterward.
- `designkit init` adds missing starter files to the current directory and lists the files it kept. A project's existing package manifest and scripts are kept as-is. Install the Designkit tarball in that project if needed, then use its local executable for setup and export.
- `setup` downloads the Chromium headless shell pinned by the installed Playwright version. Installation can use a cached or mirrored download. Linux may require system libraries for Chromium. [Playwright browser setup](https://playwright.dev/docs/browsers)
- `doctor` reports the local Node version, platform, architecture, and whether pinned Chromium launches.
- `list` reports projects, pages, the entry file, artboards, and named nested frames. `check` additionally validates nested export bounds. Both launch headless Chromium to inspect rendered layouts and report definition and render errors.
- `studio` starts a loopback server and opens the default browser. `--no-open` prints the URL for manual navigation.
- `export` supports a workspace-wide batch, a project, a page, or repeatable `--frame` selectors. With no selector, it runs the same batch as `--all`. Project, page, and batch exports include artboards and any nested frames with export presets.

The JSON report commands write one object with `version: 2` to stdout. List/check reports contain `projects`, with `pages` and `frames` nested below them. Export reports contain `files` with selector, path, dimensions, format, and scale. Diagnostics go in `errors`, with a code and message plus a selector or source path when available. The exit status is 0 for success, 1 for validation, render, or runtime failures, and 2 for invalid CLI usage. In a partial export, successful images remain on disk and the exit status is 1.

## Export presets and output

An artboard or named nested frame can define its own `exports` array. In the absence of frame presets, the project default applies. Any of `--format`, `--scale`, `--quality`, `--transparent`, and `--no-transparent` creates one ad hoc preset for each selected frame. Omitted settings inherit the compatible project defaults. `--overwrite` independently permits replacing an existing regular output file.

| Setting      | Accepted values                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Format       | `png`, `jpeg`, or `webp`.                                                                      |
| Scale        | Greater than 0 and at most 8, default 1. Chromium renders at the requested device pixel ratio. |
| Quality      | Whole number from 1 to 100 for JPEG and WebP, default 95.                                      |
| Transparency | PNG and WebP preserve alpha by default. JPEG and `--no-transparent` composite against white.   |

The default filenames are `output/field-notes/social/launch.png`, `output/field-notes/social/launch@2x.png`, and `output/field-notes/social/launch/badge.png`. JPEG uses the `.jpeg` extension. Filename collisions are detected before capture. A batch can write one file per valid, unique planned output. Files are written atomically and there is no automatic removal of older outputs.

Nested exports crop the artboard screenshot in place. CSS, backgrounds, overlays, and compositing applied by ancestors or neighboring elements remain visible. Fractional crop edges round outward to physical pixels, limited to the artboard. Transformed bounds, empty bounds, and bounds outside the artboard or a rectangular clipping ancestor are rejected. Native encoders may impose format-specific dimensions below the capture limits. Designkit caps capture at 64 megapixels and 32,767 pixels per edge.

## Studio

Select a project and page, then an artboard or nested frame. Drag the canvas to pan. Use the zoom buttons, trackpad pinch, or the keyboard. With the canvas focused, arrow keys pan, plus and minus zoom, and zero fits the selection. The inspector shows the selected frame's dimensions, entry file, selector and presets. Export the selected frame with its presets or use the format and scale controls. Saving imported components or changing the entry refreshes the preview and the list. Source edits happen in your editor.

## Migrate from file discovery

Replace `designs` in the config with `entry` or use the default `designkit.root.tsx`. Convert each old page definition to a component returning `<Page>`, with each frame's render component inside `<Frame>`. Import the pages into one app component and group them inside `<Root>` and `<Project>`. Update scripts and report consumers to use project-qualified selectors, output paths, and the version 2 JSON report.

## Runtime and scope

Run only trusted design repositories. Node loads executable TypeScript configuration, and the browser executes design components. The Studio runs on loopback and its export endpoint requires a matching origin and a session token. The headless renderer blocks off-origin network requests inside its browser contexts. Keep source assets local for offline use. Installing the packages and pinned browser requires downloads unless all artifacts are cached or mirrored.

Preview and export use the same render document. Export waits for the React commit, active fonts and image decoding and uses a fixed viewport, locale and timezone. Export disables CSS animations and transitions. Keep time, randomness, asynchronous rendering and side effects out of the artwork for reproducible output. Pixel equality can vary across platforms and browser builds. Studio previews use the visitor's browser, so visual comparisons should use the same pinned Chromium environment.

The MVP supports PNG, JPEG and WebP. It provides file-level source identification and read-only Studio navigation. PDF, true SVG export, video, watch export, custom readiness hooks, arbitrary DOM layer inspection and editing in Studio are outside the MVP.
