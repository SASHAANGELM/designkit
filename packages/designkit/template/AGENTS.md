# Design project instructions

- Find artboards with `npm run list -- --json`. Author them in `designs/**/*.design.tsx` using `definePage` and `defineFrame`. Put reusable React components in `components/` and CSS or assets in the corresponding project directories.
- Keep page and frame IDs stable. Root selectors use `page/root` and identified nested frames use `page/root/nested`. Use local assets and keep any font and asset notices.
- Run `npm run typecheck` and `npm run check -- --json` after editing. Export the selected design with `npm run export -- --frame social/launch --json` and inspect the image. Use `--overwrite` only when replacing that output is intended.
- The source files are authoritative. View the same artboards in Studio with `npm run studio`. Keep generated images in `output/`.
