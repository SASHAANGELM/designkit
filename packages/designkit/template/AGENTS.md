# Design project instructions

- Find artboards with `npm run list -- --json`. Declare them with `<Root>`, `<Project>`, `<Page>`, and `<Frame>` in the app rooted at `src/designkit.root.tsx`. Put reusable React components in `src/components/` and CSS or assets in the corresponding project directories.
- Keep project, page, and frame IDs stable. Root selectors use `project/page/frame` and identified nested frames use `project/page/frame/nested`. Use local assets and keep any font and asset notices.
- Run `npm run typecheck` and `npm run check -- --json` after editing. Export the selected design with `npm run export -- --frame field-notes/social/launch --json` and inspect the image. Export reuses matching images. Use `--force` to render regardless of freshness.
- The source files are authoritative. View the same artboards in Studio with `npm run studio`. Keep generated images in `output/`.
- For feedback from a Studio thread, read the conversation with `npx designkit threads list --json`. Post what changed and what you verified with `npx designkit threads reply <thread-id> --body-file <path>`. Leave resolution to the user.
