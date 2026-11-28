# My designs

Node 22.17 or newer is required. Install dependencies and run the browser setup once. The sample uses a bundled font and SVG and can render offline after setup.

For a local preview release, install the supplied framework tarball from this directory:

```sh
npm install /absolute/path/to/designkit-0.1.0.tgz
npm run setup
```

When the matching framework release is available through your package registry, use `npm install` in place of the tarball command.

```sh
npm run list -- --json
npm run check
npm run export -- --frame social/launch --scale 2
npm run studio
```

The export command creates `output/social/launch@2x.png` at 2160 × 2160 pixels. Pass `--overwrite` to replace an existing export. Press Ctrl+C to stop Studio.

Edit `designs/social.design.tsx` and `styles/social.css` to customize the sample. Add another default-exported page in a new `*.design.tsx` file. Use `npm run typecheck` to check TypeScript.

The starter files and font have separate license notices in [assets](assets/README.md).
