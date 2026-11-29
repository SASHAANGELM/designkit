import { copyFile } from "node:fs/promises";

await copyFile(
  new URL("./src/studio.css", import.meta.url),
  new URL("./dist/studio.css", import.meta.url),
);

for (const [folder, weight] of [
  ["./src/studio-assets/", 300],
  ["./template/samples/src/assets/", 700],
]) {
  const font = `space-grotesk-latin-${weight}-normal.woff2`;
  await copyFile(
    new URL(folder + font, import.meta.url),
    new URL("./dist/" + font, import.meta.url),
  );
}
