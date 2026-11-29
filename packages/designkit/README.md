# @sashaangelm/designkit

Build visual assets with React, TypeScript and CSS. Use the local Studio to inspect designs or headless Chromium to export PNG, JPEG and WebP.

Use Node.js 22.17 or newer. To create a project with an example design and local assets, run:

```sh
npm create @sashaangelm/designkit@latest my-designs
```

Choose **Recommended** setup and include the sample projects to try the export below. Use `-- --yes --include-samples` to make those choices from a script. If you choose **Files only**, run `npm install` and `npm run setup` in the new project.

In an existing React project, run `npm install @sashaangelm/designkit`, `npx designkit init`, and `npx designkit setup`. Setup installs the Chromium version used for exports.

After upgrading Designkit in an existing design project, run `npx designkit migrate` to preview project changes and `npx designkit migrate --apply` to apply them.

```sh
cd my-designs
npx designkit list --json
npx designkit check
npx designkit export --frame field-notes/social/launch --scale 2
npx designkit studio
```

Design sources live in `src/` and exports go in `output/`. Repeat an export to reuse an unchanged image, or add `--force` to render it again.

The installed runtime works offline with local project assets. Run Designkit in repositories you trust. [Repository README](https://github.com/SASHAANGELM/designkit#readme) · [SDK reference](https://github.com/SASHAANGELM/designkit/blob/HEAD/docs/SDK.md)
