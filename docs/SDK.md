# Designkit reference

Run the CLI from the design project root using the executable installed by `@sashaangelm/designkit`. [Quickstart](../README.md)

## Author a design

Default-export an app component from `src/designkit.root.tsx` in a new starter. Inside its single `<Root>`, declare projects, pages, and artboards with JSX. Projects and pages take `id` and `name` props. An artboard also takes positive integer `width` and `height` in CSS pixels. Optional `background` accepts a CSS background value, and `x` and `y` set Studio canvas coordinates.

```tsx
import {
  Frame,
  Page,
  Project,
  Root,
  Stack,
  Text,
} from "@sashaangelm/designkit";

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

Use normal React components and hooks inside an artboard. Import CSS from the design file and local image URLs from assets. Author local fonts with a CSS `@font-face`. The example uses a bundled WOFF2 and SVG. [Example design](../examples/basic/src/designs/social.design.tsx)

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
  entry: "src/designkit.root.tsx",
  output: "output",
  globalCss: "src/styles/global.css",
  studio: { port: 4173 },
  export: { format: "png", scale: 1 },
  concurrency: 2,
} satisfies ProjectConfig;
```

| Key           | Default and behavior                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry`       | Path to the app component inside the workspace. New starters use `src/designkit.root.tsx`. Without an explicit setting, a root-level entry takes precedence if present. |
| `output`      | Export destination within the project. Defaults to `output` in new starters and when omitted. Symlinked output directories are rejected.                                |
| `globalCss`   | Omitted. If set, the file must exist inside the project and loads in each artboard document.                                                                            |
| `studio.port` | Available local port. A specified port must be an integer from 1 to 65535.                                                                                              |
| `export`      | `{ format: "png", scale: 1 }`. The project's default preset.                                                                                                            |
| `concurrency` | `2`. Maximum concurrent capture work, from 1 to 8.                                                                                                                      |

## CLI

```sh
create-designkit my-designs
designkit init
designkit setup
designkit doctor --json
designkit list --json
designkit threads list --json
designkit threads reply <thread-id> --body-file <path> --json
designkit check --json
designkit studio --no-open
designkit studio --port 4173
designkit export --all
designkit export --project field-notes
designkit export --page field-notes/social
designkit export --frame field-notes/social/launch --frame field-notes/social/launch/badge --json
designkit export --frame field-notes/social/launch --format webp --scale 2 --quality 90
```

- `create-designkit [directory] [--yes | --skip-setup] [--include-samples]` creates a starter project in an absent or empty directory. Interactive runs ask for any choices you leave open. Recommended setup installs npm dependencies and Chromium, initializes Git, and commits if an identity is configured. Pass initializer flags after `--` with `npm create`.
- `designkit init` adds missing starter files to the current directory and lists the files it kept. A project's existing package manifest and scripts are kept as-is. Install the Designkit tarball in that project if needed, then use its local executable for setup and export.
- `setup` downloads the Chromium headless shell pinned by the installed Playwright version. Installation can use a cached or mirrored download. Linux may require system libraries for Chromium. [Playwright browser setup](https://playwright.dev/docs/browsers)
- `doctor` reports the local Node version, platform, architecture, and whether pinned Chromium launches.
- `list` reports projects, pages, the entry file, artboards, and named nested frames. `check` additionally validates nested export bounds. Both launch headless Chromium to inspect rendered layouts and report definition and render errors.
- `threads list` reads saved threads, pin coordinates, and replies without launching Chromium. Both open and resolved threads are included. `threads reply` reads up to 1,000 characters from a UTF-8 file and appends a reply labeled **Agent**. It preserves the thread's status.
- `studio` starts a loopback server and opens the default browser. `--no-open` prints the URL for manual navigation.
- `export` supports a workspace-wide batch, a project, a page, or repeatable `--frame` selectors. With no selector, it runs the same batch as `--all`. Project, page, and batch exports include artboards and any nested frames with export presets.

To export just two frames, repeat `--frame` with each selector.

```sh
npx designkit export --frame field-notes/social/launch --frame studio/announcements/banner
```

In Studio, click a frame label, artwork, or Frames entry to select it and fit it on the canvas. Double-click the artwork or its Frames entry to open Frame view. Hold Shift, Ctrl, or Command while clicking to add or remove it. **Export selected** and **Copy CLI command** in the inspector use that selection. The Page opens with its frames centered at 100% if they fit in the available canvas. Larger layouts fit from the top-left. Use **Copy frame selector** in the inspector to copy the full selector for the selected frame. Click the zoom percentage to choose a preset such as **100%** or fit the selection.

One-shot JSON report commands write one object with `version: 2` to stdout. List/check reports contain `projects`, with `pages` and `frames` nested below them. JSX frames include a `declaration` with a project-relative `file`, `line`, and `column` when available. The page-level `source` still identifies the workspace entry. Export reports contain `files` with selector, path, dimensions, format, and scale. Diagnostics go in `errors`, with a code and message plus a selector and declaration or source path when available. The exit status is 0 for success, 1 for validation, render, or runtime failures, and 2 for invalid CLI usage. In a partial export, successful images remain on disk and the exit status is 1.

## Export presets and output

An artboard or named nested frame can define its own `exports` array. In the absence of frame presets, the project default applies. Any of `--format`, `--scale`, `--quality`, `--transparent`, and `--no-transparent` creates one ad hoc preset for each selected frame. Omitted settings inherit the compatible project defaults. `--force` renders every selected image and permits replacing existing regular output files. `--overwrite` remains a compatibility alias.

| Setting      | Accepted values                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Format       | `png`, `jpeg`, or `webp`.                                                                      |
| Scale        | Greater than 0 and at most 8, default 1. Chromium renders at the requested device pixel ratio. |
| Quality      | Whole number from 1 to 100 for JPEG and WebP, default 95.                                      |
| Transparency | PNG and WebP preserve alpha by default. JPEG and `--no-transparent` composite against white.   |

Example filenames in a new starter are `output/field-notes/social/launch.png`, `output/field-notes/social/launch@2x.png`, and `output/field-notes/social/launch/badge.png`. JPEG uses the `.jpeg` extension. Filename collisions are detected before capture. A batch can write one file per valid, unique planned output. Files are written atomically. The JSON report labels each successful output with `status: "rendered"` or `status: "cached"`. A cached output succeeds and keeps its existing bytes and modification time. When recorded inputs, preset, and image checksum match, Designkit reuses the image. Missing or stale tracked outputs are rendered. Use `--force` to replace an existing untracked image. Other output paths are left alone.

### Check export freshness

```sh
npx designkit export-status --frame field-notes/social/launch --json
```

The command reads the workspace manifest at `.designkit/cache/exports.json` without launching Chromium. If that file is absent, it reads the former `.designkit-cache/exports.json` location. Run `designkit migrate` to preview copying the old manifest and adding the cache ignore rule, then use `designkit migrate --apply` to apply the changes. Earlier image sidecars are migrated when their images are exported. Studio shows the same information for a selected frame. `stale` means the current render inputs differ from the recorded ones. `unknown` covers untracked files, modified images, and inputs that could not be verified. `unchanged` means the recorded fingerprint and image checksum match.

The fingerprint includes source, CSS, local assets, lockfiles, and the code and package manifest of the running Designkit CLI. It excludes the configured output directory, the cache directory, Git internals, and installed project dependencies. Changes unrelated to a particular frame can mark its image stale. Add exact project-relative files that your designs never read to `cacheIgnore` in `designkit.config.ts`. New starters set `cacheIgnore: ["README.md", "AGENTS.md"]`. By default, existing projects include all other workspace files. Keep every imported asset, stylesheet, and data file in the fingerprint. Time, environment variables, and external inputs are outside this check. Use `--force` when those inputs have changed. Repeating an unchanged export request with a complete cache skips Chromium startup. A new selection may still use Chromium for discovery.

### Export as you edit

```sh
npx designkit export --frame field-notes/social/launch --watch
```

Watch mode exports once at startup and again when workspace files change. It groups rapid changes, ignores the output and cache directories, and retries after the next change if an export fails. Press Ctrl+C to finish the current export and stop. The exit status reflects the last completed run. Restart the command after changing `designkit.config.ts`. With `--json`, stdout contains one JSON object per completed run, one per line.

## Upgrade an existing workspace

Update `@sashaangelm/designkit` with your project’s package manager. Run `npx designkit migrate` to preview changes, then `npx designkit migrate --apply` to write them. Package installation leaves project migration to this command. To target a different workspace with the running CLI, pass its directory as the positional argument. For scripts, use `--json` and read `dryRun` and `changes` in the report. `--dry-run` is an explicit alias for preview mode. A successful run with `changes: []` has no applicable changes.

`starter-output-directory` recognizes the config shipped with the 0.2.0 initializer and changes its output setting from `outputs` to `output`. It preserves both directories and leaves the project’s source, dependencies, and Git ignore rules intact. The 0.2.0 starter already ignores both output paths. After migration, the old `outputs/` directory can count toward export freshness checks. Archive it outside the workspace if you no longer need those images there. If your config has been customized, you can change `output` to `"output"` yourself and review any scripts and ignore rules that reference the old directory. You can also keep your current output setting.

### Move an existing workspace into src

Move your entry, design folders, CSS, and local assets together so their relative imports keep working. Set `entry: "src/designkit.root.tsx"` in `designkit.config.ts`. The `output` setting defaults to `output` when omitted. Update your TypeScript includes and any scripts that refer to the old paths. If `globalCss` is configured, update its path too. Existing workspaces can keep their current layout.

Nested exports crop the artboard screenshot in place. CSS, backgrounds, overlays, and compositing applied by ancestors or neighboring elements remain visible. Fractional crop edges round outward to physical pixels, limited to the artboard. Transformed bounds, empty bounds, and bounds outside the artboard or a rectangular clipping ancestor are rejected. Native encoders may impose format-specific dimensions below the capture limits. Designkit caps capture at 64 megapixels and 32,767 pixels per edge.

## Studio

Select a project and page, then an artboard or nested frame. Drag the canvas to pan. Use the zoom buttons, trackpad pinch, or the keyboard. With the canvas focused, arrow keys pan, plus and minus zoom, and zero fits the selection. The inspector shows the selected frame's dimensions, selector, and presets. For JSX frame declarations with source metadata, it also shows the project-relative file, line, and column. Choose **Open in editor** to jump to that location in an installed VS Code. Use **Copy source location** for other editors. Export the selected frame with its presets or use the format and scale controls. Saving imported components or changing the entry refreshes the preview and the list. Source edits happen in your editor.

The left sidebar lists the current page's frames and threads. Focused Frame view shows threads anchored to that frame, including pins inside the visible crop. Use the sidebar eye button to show or hide threads and pins. Collapsing **Open** or **Resolved** also hides that group's pins. **Resolved** starts collapsed. Choose **Create thread** or **Place pin** and click an artboard, an identified nested frame with supported bounds, or empty space in Page view. Frame pins use frame-relative CSS pixels. Page pins use unscaled canvas coordinates. Drag a pin to move it or choose **Move pin** under **Thread actions** to place it again. Threads whose original page or frame is unavailable can be reattached from the sidebar.

Select a sidebar thread or pin to open the conversation and fit its frame. Page pins pan into view at the current zoom. Click outside the popup or press Escape to close it. Click the page name in the header to restore the default page position and zoom. Choose **Reply** to add a **User** comment. CLI replies are labeled **Agent**. Open a comment's actions to edit or delete it. Deleting the last comment leaves an empty thread that can receive new replies. Use **Resolve thread** or **Reopen thread** under **Thread actions** to change the thread's status. The sidebar refreshes from disk every two seconds and preserves an in-progress reply.

Studio saves the opener and replies together in `.designkit/threads/<id>/thread.json`. Commit these files to share conversations through Git. Existing pins in `.designkit/comments/` and split replies under `.designkit/threads/<id>/replies/` are read as before. The first write saves the complete conversation in `thread.json`, which then becomes authoritative. Old files remain on disk. Use a current CLI and Studio together when editing consolidated threads. **Delete thread** replaces the current thread with a deletion marker after confirmation. The marker also hides any older copies in legacy storage.

### Run threads in a local agent

Create `~/.designkit/agent.json` in your user home directory and restart Studio. Set the absolute path to an executable that knows how to open your installed agent, or set the path to an interpreter and include your launcher script in `args`.

```json
{
  "name": "My coding agent",
  "executable": "/absolute/path/to/agent-launcher",
  "args": []
}
```

Designkit starts the executable in the design workspace with its configured arguments, followed by one argument containing the path to a temporary Markdown brief. The launcher must read the brief before it exits. Designkit removes the file after the launcher exits. The launcher inherits Studio's terminal, if available, and can open an interactive terminal or editor of its own.

For example, this executable shell script works with a local agent CLI that accepts the initial prompt as one positional argument. Replace the executable path with the CLI you use.

```sh
#!/bin/sh
set -eu
brief=$(cat "$1")
exec /absolute/path/to/interactive-agent "$brief"
```

Choose **Run in agent** under **Thread actions**, or use **Select threads** in the sidebar to check several and choose **Run selected in agent**. Review the selection in Studio and select **Start agent**. The installed agent handles its own permissions and approval prompts. **Copy thread prompt** and **Copy open threads** provide a clipboard handoff. Each brief includes the pin, the conversation so far, and the CLI command for posting a reply.

## Migrate from file discovery

Replace `designs` in the config with `entry` or use the default `designkit.root.tsx`. Convert each old page definition to a component returning `<Page>`, with each frame's render component inside `<Frame>`. Import the pages into one app component and group them inside `<Root>` and `<Project>`. Update scripts and report consumers to use project-qualified selectors, output paths, and the version 2 JSON report.

## Runtime and scope

Run only trusted design repositories. Node loads executable TypeScript configuration, and the browser executes design components. The Studio runs on loopback and its export endpoint requires a matching origin and a session token. The headless renderer blocks off-origin network requests inside its browser contexts. Keep source assets local for offline use. Installing the packages and pinned browser requires downloads unless all artifacts are cached or mirrored.

Preview and export use the same render document. Export waits for the React commit, active fonts and image decoding and uses a fixed viewport, locale and timezone. Export disables CSS animations and transitions. Keep time, randomness, asynchronous rendering and side effects out of the artwork for reproducible output. Pixel equality can vary across platforms and browser builds. Studio previews use the visitor's browser, so visual comparisons should use the same pinned Chromium environment.

Designkit supports PNG, JPEG and WebP and provides read-only Studio navigation. PDF, true SVG export, video, custom readiness hooks, arbitrary DOM layer inspection and editing in Studio are outside the MVP.
