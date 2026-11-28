# Designkit

Build visual assets with React, TypeScript and CSS. Use the local Studio to inspect designs or headless Chromium to export PNG, JPEG and WebP.

Use Node 22.17 or newer. This package is a local release candidate. Install from the matching Designkit tarball and run `npx designkit setup` to install Chromium. Run `npx designkit init` to add a sample to an existing project.

```sh
npx designkit list --json
npx designkit check
npx designkit export --frame field-notes/social/launch --scale 2
npx designkit studio
```

The installed runtime works offline with local project assets. Run Designkit in repositories you trust. See the repository README and SDK reference for authoring, configuration, platform verification and package-building instructions.
