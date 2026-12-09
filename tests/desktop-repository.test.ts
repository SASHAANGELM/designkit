import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { inspectFolder } from "../packages/studio-desktop/src/repository.js";

test.each([
  "designkit.config.ts",
  "designkit.root.tsx",
  "src/designkit.root.tsx",
])(
  "recognizes a prepared workspace by %s without loading its code",
  async (marker) => {
    const folder = await mkdtemp(join(tmpdir(), "studio repository-"));
    try {
      if (marker.includes("/")) await mkdir(join(folder, "src"));
      await writeFile(
        join(folder, marker),
        "throw new Error('must not execute')",
      );
      const info = await inspectFolder(folder);
      expect(info.root).toBe(await realpath(folder));
      expect((await inspectFolder(folder)).identity).toBe(info.identity);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
);

test("rejects folders without a Designkit config or entry file", async () => {
  const folder = await mkdtemp(join(tmpdir(), "studio repository-"));
  try {
    await mkdir(join(folder, "designkit.config.ts"));
    await expect(inspectFolder(folder)).rejects.toThrow("no Designkit config");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
