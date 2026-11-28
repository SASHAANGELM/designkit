import { copyFile } from "node:fs/promises";

await copyFile(
  new URL("./src/studio.css", import.meta.url),
  new URL("./dist/studio.css", import.meta.url),
);
