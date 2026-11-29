import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { migrateProject } from "../packages/designkit/src/migrations.js";

// Starter config shipped in v0.2.0.
const legacy = `import type { ProjectConfig } from "@sashaangelm/designkit";

export default {
  entry: "src/designkit.root.tsx",
  output: "outputs",
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;
`;

let root: string;
let config: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "designkit-migrate-test-"));
  config = join(root, "designkit.config.ts");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

test("previews the starter migration, preserves CRLF and images, and is safe to repeat", async () => {
  const windowsConfig = legacy.replaceAll("\n", "\r\n");
  await writeFile(config, windowsConfig);
  for (const directory of ["outputs", "output"]) {
    await mkdir(join(root, directory));
    await writeFile(join(root, directory, "art.png"), directory);
  }
  const plan = await migrateProject(root, false);
  expect(plan).toMatchObject({
    dryRun: true,
    changes: [{ id: "starter-output-directory", file: "designkit.config.ts" }],
  });
  expect(await readFile(config, "utf8")).toBe(windowsConfig);
  expect(await migrateProject(root, true)).toEqual({ ...plan, dryRun: false });
  expect(await readFile(config, "utf8")).toBe(
    windowsConfig.replace('"outputs"', '"output"'),
  );
  expect((await migrateProject(root, true)).changes).toEqual([]);
  for (const directory of ["outputs", "output"]) {
    expect(await readFile(join(root, directory, "art.png"), "utf8")).toBe(
      directory,
    );
  }
  expect((await readdir(root)).sort()).toEqual([
    "designkit.config.ts",
    "output",
    "outputs",
  ]);
});

test("leaves missing or customized config alone without executing it", async () => {
  expect((await migrateProject(root, true)).changes).toEqual([]);
  const custom = `throw new Error("Do not evaluate this config");\n${legacy}`;
  await writeFile(config, custom);
  expect((await migrateProject(root, true)).changes).toEqual([]);
  expect(await readFile(config, "utf8")).toBe(custom);
});

test("rejects an output path occupied by a file", async () => {
  await writeFile(config, legacy);
  await writeFile(join(root, "output"), "keep this file");
  await expect(migrateProject(root, true)).rejects.toThrow("regular directory");
  expect(await readFile(config, "utf8")).toBe(legacy);
  expect(await readFile(join(root, "output"), "utf8")).toBe("keep this file");
});

test.skipIf(process.platform === "win32")(
  "rejects symlinked config and output paths",
  async () => {
    const target = join(root, "custom-config.ts");
    await writeFile(target, legacy);
    await symlink(target, config);
    await expect(migrateProject(root, true)).rejects.toThrow("regular file");
    expect(await readFile(target, "utf8")).toBe(legacy);
    await rm(config);
    await writeFile(config, legacy);
    await mkdir(join(root, "elsewhere"));
    await symlink(join(root, "elsewhere"), join(root, "output"));
    await expect(migrateProject(root, true)).rejects.toThrow(
      "regular directory",
    );
    expect(await readFile(config, "utf8")).toBe(legacy);
  },
);

test("previews and copies the former export cache without hiding tracked comments", async () => {
  const manifest = { version: 2, files: {}, plans: {} };
  const oldPath = join(root, ".designkit-cache/exports.json");
  const newPath = join(root, ".designkit/cache/exports.json");
  const ignore = join(root, ".gitignore");
  await mkdir(join(root, ".designkit-cache"));
  await writeFile(oldPath, JSON.stringify(manifest));
  await writeFile(ignore, "custom/\r\n.designkit-cache/");
  const plan = await migrateProject(root, false);
  expect(plan.changes.map(({ id }) => id)).toEqual([
    "ignore-export-cache",
    "copy-export-cache",
  ]);
  await expect(readFile(newPath)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await migrateProject(root, true)).toEqual({ ...plan, dryRun: false });
  expect(await readFile(ignore, "utf8")).toBe(
    "custom/\r\n.designkit-cache/\r\n/.designkit/cache/\r\n",
  );
  expect(JSON.parse(await readFile(newPath, "utf8"))).toEqual(manifest);
  expect(JSON.parse(await readFile(oldPath, "utf8"))).toEqual(manifest);
  expect((await migrateProject(root, true)).changes).toEqual([]);
});
