# Design project instructions

- Find artboards with `npm run list -- --json`. Declare them with `<Root>`, `<Project>`, `<Page>`, and `<Frame>` in the app rooted at `designkit.root.tsx`. Put reusable React components in `components/` and CSS or assets in the corresponding project directories.
- Keep project, page, and frame IDs stable. Root selectors use `project/page/frame` and identified nested frames use `project/page/frame/nested`. Use local assets and keep any font and asset notices.
- Run `npm run typecheck` and `npm run check -- --json` after editing. Export the selected design with `npm run export -- --frame field-notes/social/launch --json` and inspect the image. Use `--overwrite` only when replacing that output is intended.
- The source files are authoritative. View the same artboards in Studio with `npm run studio`. Keep generated images in `output/`.
