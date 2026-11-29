# Create Designkit

```sh
npm create @sashaangelm/designkit@latest
```

Choose a new project folder, the recommended setup or files only, and whether to include sample designs. Recommended setup installs npm dependencies and Chromium, then initializes Git and makes the first commit if an identity is configured. Keep `@latest` in the command so npm uses the current initializer. Older cached versions can require a folder argument.

For a scripted run, pass the folder and options after the package name.

```sh
npm create @sashaangelm/designkit@latest my-designs -- --yes --include-samples
npm create @sashaangelm/designkit@latest another-project -- --skip-setup
```

Design sources live in `src/` and exports go to `outputs/`. Run `npm run studio` to preview as you edit. [Designkit documentation](https://github.com/SASHAANGELM/designkit#readme)
