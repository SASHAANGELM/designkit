# My designs

Use Node 22.17 or newer. If you chose files only, run `npm install` and `npm run setup` once.

```sh
npm run studio
npm run list -- --json
npm run export -- --scale 2
```

Design files live under `src/`. Open `src/designkit.root.tsx` to add projects and pages. If you included the samples, open **Field Notes**, **Signal Room**, or **Switchback** in Studio. Each has two pages. Look in `src/designs/` for components shared across the frames, and in `src/styles/` for their CSS. Field Notes uses the same badge as a nested frame and as a standalone export. Change the issue headline in `src/designs/social.design.tsx` to update the campaign artwork in multiple sizes.

```sh
npm run export -- --frame field-notes/social/launch --frame field-notes/social/story --frame field-notes/editorial/newsletter
```

The samples use local assets with license notices in `src/assets/`. Select a frame in Studio and choose **Open in editor** to open the declaration in VS Code.

Images go in `output/`. Designkit records export metadata in `.designkit-cache/exports.json` and reuses matching images on later exports. Use `--force` to render again and allow replacing existing files at the selected output paths. The starter excludes `README.md` and `AGENTS.md` from its export fingerprint using `cacheIgnore`. Remove an exclusion if a design reads that file. The Studio inspector shows freshness for the selected frame. Use `npx designkit export-status --frame <selector> --json` to check from the terminal.
