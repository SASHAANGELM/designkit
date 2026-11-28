# @sashaangelm/designkit

Build visual assets with React, TypeScript and CSS. Use the local Studio to inspect designs or headless Chromium to export PNG, JPEG and WebP.

Use Node.js 22.17 or newer. To create a project with an example design and local assets, run:

```sh
npm create @sashaangelm/designkit@latest my-designs
cd my-designs
npm install
npm run setup
```

In an existing React project, run `npm install @sashaangelm/designkit`, `npx designkit init`, and `npx designkit setup`. Setup installs the Chromium version used for exports.

```sh
npx designkit list --json
npx designkit check
npx designkit export --frame field-notes/social/launch --scale 2
npx designkit studio
```

The installed runtime works offline with local project assets. Run Designkit in repositories you trust. [Repository README](https://github.com/SASHAANGELM/designkit#readme) · [SDK reference](https://github.com/SASHAANGELM/designkit/blob/HEAD/docs/SDK.md)
