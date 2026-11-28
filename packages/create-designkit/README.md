# @sashaangelm/create-designkit

Create a Designkit project with a React and CSS starter, local assets, and scripts for Studio and image export. Use Node.js 22.17 or newer.

```sh
npm create @sashaangelm/designkit@latest my-designs
cd my-designs
npm run export -- --frame field-notes/social/launch --scale 2
```

Use a new or empty directory. The initializer installs project dependencies and Chromium. Add `-- --skip-setup` to create only the starter files.

The export writes `output/field-notes/social/launch@2x.png`. Run `npm run studio` to preview your design while you edit it in your code editor. [Designkit documentation](https://github.com/SASHAANGELM/designkit#readme)
