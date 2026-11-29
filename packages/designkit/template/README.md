# My designs

Use Node 22.17 or newer. If you chose files only, run `npm install` and `npm run setup` once.

```sh
npm run studio
npm run list -- --json
npm run export -- --scale 2
```

Design files live under `src/`. Open `src/designkit.root.tsx` to add projects and pages. If you included the samples, edit `src/designs/social.design.tsx` and `src/styles/social.css`. The samples include local assets and license notices in `src/assets/`.

Images go in `outputs/`. Designkit records export metadata in `.designkit-cache/exports.json` and reuses matching images on later exports. Use `--force` to render again regardless of freshness. The Studio inspector shows freshness for the selected frame. Use `npx designkit export-status --frame <selector> --json` to check from the terminal.
